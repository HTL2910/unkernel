// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Unit tests for GpuRenderer present modes (active, background, headless) and
// zero-copy drawFrameBitmap ownership handling (js/core/gl-gpu.ts).
//
//   node --test test/gl-gpu-opt.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { GpuRenderer, VIRGL_CAPSETS, type GpuRendererCore, type PresentMode } from "../js/core/gl-gpu.ts";
import { GPU_CMD } from "../js/core/virtio-gpu.ts";

function cmd(type: number, ctxId: number, words: number[] = [], fenced = false): Uint8Array {
	const b = new Uint8Array(24 + 4 * Math.max(words.length, 18));
	const dv = new DataView(b.buffer);
	dv.setUint32(0, type, true);
	dv.setUint32(4, fenced ? 1 : 0, true);
	dv.setUint32(16, ctxId, true);
	words.forEach((w, i) => dv.setUint32(24 + 4 * i, w, true));
	return b;
}

interface FakeBitmap {
	id: number;
	closed: boolean;
	close(): void;
}

function makeCore() {
	let presentCalls = 0;
	let transferCalls = 0;
	let fenceSeq = 0;
	let nextBitmapId = 1;
	const bitmaps: FakeBitmap[] = [];
	const canvas = Object.assign(new EventTarget(), {
		width: 1,
		height: 1,
		transferToImageBitmap(): ImageBitmap {
			transferCalls++;
			const bmp: FakeBitmap = {
				id: nextBitmapId++,
				closed: false,
				close() {
					bmp.closed = true;
				},
			};
			bitmaps.push(bmp);
			return bmp as unknown as ImageBitmap;
		},
	});
	const gpu = {
		buffer: (n: number) => new Uint8Array(n),
		command: () => 0,
		capset: (id: number) => {
			const c = VIRGL_CAPSETS.find((x) => x.id === id)!;
			return { version: c.version, data: new Uint8Array(c.size) };
		},
		format: () => 0x40101,
		fence: () => ++fenceSeq,
		fencesDone: () => fenceSeq,
		info: () => null,
		present: () => {
			presentCalls++;
			return 0;
		},
		read: () => null,
	};
	const core = { gpu, gl: { canvas, isContextLost: () => false } } as unknown as GpuRendererCore;
	return {
		core,
		bitmaps,
		counts: () => ({ presentCalls, transferCalls, fenceSeq }),
	};
}

async function setupScanout(r: GpuRenderer) {
	r.start();
	await r.init;
	await r.call({ cmd: cmd(GPU_CMD.CTX_CREATE, 1, [], true) });
	await r.call({ cmd: cmd(GPU_CMD.RESOURCE_CREATE_3D, 0, [5, 2, 2, 10, 64, 64, 1, 1, 0, 0, 0], true) });
	await r.call({ cmd: cmd(GPU_CMD.SET_SCANOUT, 0, [0, 0, 64, 64, 0, 5], true) });
}

test("presentMode defaults to active and transitions cleanly", async () => {
	const c = makeCore();
	const r = new GpuRenderer(async () => c.core);
	const initial: PresentMode = r.presentMode;
	assert.equal(initial, "active");

	r.setPresentMode("background", 250);
	assert.equal(r.presentMode, "background");

	r.setPresentMode("headless");
	assert.equal(r.presentMode, "headless");

	r.setPresentMode("active");
	assert.equal(r.presentMode, "active");
});

test("background presentMode throttles flushes within throttleMs while keeping fences and command stats intact", async (t) => {
	let now = 1000;
	t.mock.method(performance, "now", () => now);
	const c = makeCore();
	const r = new GpuRenderer(async () => c.core);
	await setupScanout(r);
	r.setPresentMode("background", 500);

	// First flush presents immediately.
	const r1 = await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
	assert.equal(r1.code, 0);
	assert.equal(c.counts().presentCalls, 1);
	assert.equal(c.counts().transferCalls, 1);
	assert.equal(r.stats.presents, 1);
	assert.equal(r.scanout?.seq, 1);

	// Subsequent flushes before 500ms skip GPU present/ImageBitmap but still advance commands & fences.
	now = 1100;
	const cmdsBefore = r.stats.commands;
	const fencedBefore = r.stats.fenced;
	const r2 = await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
	assert.equal(r2.code, 0);
	assert.equal(c.counts().presentCalls, 1);
	assert.equal(c.counts().transferCalls, 1);
	assert.equal(r.stats.presents, 1);
	assert.equal(r.scanout?.seq, 1);
	assert.equal(r.stats.commands, cmdsBefore + 1);
	assert.equal(r.stats.fenced, fencedBefore + 1);

	now = 1499;
	r.post({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], false) });
	assert.equal(c.counts().presentCalls, 1);
	assert.equal(r.stats.presents, 1);

	// At >= 500ms elapsed, the next flush presents normally.
	now = 1500;
	const r3 = await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
	assert.equal(r3.code, 0);
	assert.equal(c.counts().presentCalls, 2);
	assert.equal(c.counts().transferCalls, 2);
	assert.equal(r.stats.presents, 2);
	assert.equal(r.scanout?.seq, 2);
});

test("headless presentMode skips GPU blit and ImageBitmap work while keeping fences signaled", async () => {
	const c = makeCore();
	const r = new GpuRenderer(async () => c.core);
	await setupScanout(r);
	r.setPresentMode("headless");

	let frameEvents = 0;
	r.onFrame = () => frameEvents++;

	for (let i = 0; i < 5; i++) {
		const reply = await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
		assert.equal(reply.code, 0);
	}
	assert.equal(c.counts().presentCalls, 0);
	assert.equal(c.counts().transferCalls, 0);
	assert.equal(r.stats.presents, 0);
	assert.equal(r.stats.fenced, 8);
	assert.equal(r.scanout?.seq, 0);
	assert.equal(frameEvents, 0);

	// Switching back to active resumes presenting on flush.
	r.setPresentMode("active");
	const reply = await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
	assert.equal(reply.code, 0);
	assert.equal(c.counts().presentCalls, 1);
	assert.equal(c.counts().transferCalls, 1);
	assert.equal(r.stats.presents, 1);
	assert.equal(r.scanout?.seq, 1);
	assert.equal(frameEvents, 1);
});

test("drawFrameBitmap transfers ImageBitmap ownership safely and keeps drawFrame backward compatible", async () => {
	const c = makeCore();
	const r = new GpuRenderer(async () => c.core);
	r.start();
	await r.init;

	const transferred: FakeBitmap[] = [];
	const ibCtx = {
		transferFromImageBitmap(bmp: ImageBitmap | null) {
			if (bmp) transferred.push(bmp as unknown as FakeBitmap);
		},
	} as unknown as ImageBitmapRenderingContext;

	const drawn2d: FakeBitmap[] = [];
	const ctx2d = {
		drawImage(bmp: CanvasImageSource) {
			drawn2d.push(bmp as unknown as FakeBitmap);
		},
	} as unknown as CanvasRenderingContext2D;

	// Before scanout: null.
	assert.equal(r.drawFrameBitmap(ibCtx), null);
	assert.equal(r.drawFrame(ctx2d), null);

	await r.call({ cmd: cmd(GPU_CMD.CTX_CREATE, 1, [], true) });
	await r.call({ cmd: cmd(GPU_CMD.RESOURCE_CREATE_3D, 0, [5, 2, 2, 10, 64, 64, 1, 1, 0, 0, 0], true) });
	await r.call({ cmd: cmd(GPU_CMD.SET_SCANOUT, 0, [0, 0, 64, 64, 0, 5], true) });

	// Scanout set, no present yet: false.
	assert.equal(r.drawFrameBitmap(ibCtx, true), false);

	// Present frame 1: drawFrameBitmap transfers ownership of bmp1.
	await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
	assert.equal(r.drawFrameBitmap(ibCtx), true);
	assert.equal(transferred.length, 1);
	assert.equal(transferred[0]!.id, 1);
	assert.equal(transferred[0]!.closed, false);

	// Subsequent calls (even with force=true) must not reuse the transferred/detached ImageBitmap.
	assert.equal(r.drawFrameBitmap(ibCtx, false), false);
	assert.equal(r.drawFrameBitmap(ibCtx, true), false);
	assert.equal(r.drawFrame(ctx2d, true), false);
	assert.equal(transferred.length, 1);

	// Present frame 2 (bmp2): GpuRenderer must NOT close bmp1 since ibCtx took ownership.
	await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
	assert.equal(transferred[0]!.closed, false);
	assert.equal(c.bitmaps.length, 2);

	// Present frame 3 (bmp3) without drawing bmp2: GpuRenderer closes un-transferred bmp2.
	await r.call({ cmd: cmd(GPU_CMD.RESOURCE_FLUSH, 0, [0, 0, 64, 64, 5], true) });
	assert.equal(c.bitmaps[1]!.closed, true);

	// Backward compatibility: drawFrame(ctx2d) keeps ownership so force=true can redraw.
	assert.equal(r.drawFrame(ctx2d, false), true);
	assert.equal(r.drawFrame(ctx2d, false), false);
	assert.equal(r.drawFrame(ctx2d, true), true);
	assert.equal(drawn2d.length, 2);
	assert.equal(drawn2d[0]!.id, 3);
	assert.equal(drawn2d[1]!.id, 3);
});
