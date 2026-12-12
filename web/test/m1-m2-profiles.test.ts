// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Tests for M1/M2 fleet & profile support: 720p resolution, 2-CPU & memory presets,
// device-scoped data disks, instant animation scale & timezone, ImageBitmap scanout painter,
// android.ts query param / visibility wiring, and local/fleet.html.
//
//   node --test web/test/m1-m2-profiles.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import type { BlockDevice, DiskSnapshotState } from "../../js/core/block.ts";
import type { KernelHandle } from "../../js/core/instance.ts";
import { snapshotDiskMismatch } from "../../js/core/snapshot.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import { scanoutPainter, type ScanoutGpu } from "../src/android-gpu.ts";
import { SCALE_INSTANT, SCALE_TO, setScales, setTimezone } from "../src/android-idle.ts";
import {
	CPU_COUNTS, GPU_DATA, GUEST_MEMORY_MIB, MEMORY_PRESETS_MIB,
	cpusChosen, cpusOffered, gpuDataFor, parseMemoryMiB,
} from "../src/android-manifest.ts";
import { DEFAULT_SET } from "../src/wasmdroid.ts";
import { RES, resOf, resOfDisplay } from "../src/wasmdroid-visit.ts";

function fakeVm(answer: (cmd: string) => Partial<ExecResult> | Error) {
	const calls: string[] = [];
	const vm = {
		exec(file: string, args: string[]) {
			const cmd = [file, ...args].join(" ");
			calls.push(cmd);
			const a = answer(cmd);
			return a instanceof Error ? Promise.reject(a) : Promise.resolve({ stdout: "", stderr: "", exitCode: 0, signal: null, ...a });
		},
	};
	return { vm: vm as unknown as KernelHandle, calls };
}

test("wasmdroid-visit: 720p resolution preset, resOf, resOfDisplay, and DEFAULT_SET", () => {
	assert.deepEqual(RES["720"], { width: 720, height: 1280, dpi: 320, set: "/lineage/v6/720/set.json" });
	assert.equal(resOf("720"), "720");
	assert.equal(resOf("1080"), "1080");
	assert.equal(resOf("1440"), "1440");
	assert.equal(resOf(null), "1080");
	assert.equal(resOf("480"), "1080");
	assert.equal(resOfDisplay({ width: 720, height: 1280 }), "720");
	assert.equal(DEFAULT_SET["720"], "/lineage/v6/720/set.json");
});

test("android-manifest: CPU_COUNTS [2, 4, 8] with default 4 and nearest-below fallback", () => {
	assert.deepEqual(CPU_COUNTS, [2, 4, 8]);
	assert.equal(cpusChosen(null, null, CPU_COUNTS, 8).cpus, 4);
	assert.deepEqual(cpusChosen("2", null, cpusOffered([2, 4, 8], 2), 2), { cpus: 2, why: null });
	assert.equal(cpusChosen("3", null, [2, 4, 8], 8).cpus, 2);
});

test("android-manifest: MEMORY_PRESETS_MIB and parseMemoryMiB", () => {
	assert.deepEqual(MEMORY_PRESETS_MIB, [1024, 1280, 1536, 2048]);
	assert.equal(GUEST_MEMORY_MIB, 2048);
	for (const m of MEMORY_PRESETS_MIB) assert.equal(parseMemoryMiB(String(m)), m);
	for (const bad of [null, undefined, "", "512", "4096", "1280.0", " 1280", "0x500", "abc"]) {
		assert.equal(parseMemoryMiB(bad), 2048, String(bad));
	}
});

test("android-manifest: gpuDataFor scopes valid deviceId and falls back to GPU_DATA", () => {
	assert.equal(gpuDataFor(undefined), GPU_DATA);
	assert.equal(gpuDataFor(null), GPU_DATA);
	assert.equal(gpuDataFor(""), GPU_DATA);
	for (const bad of ["Upper", "-leading", "../evil", "bad id", "a".repeat(33)]) {
		assert.equal(gpuDataFor(bad), GPU_DATA, bad);
	}
	assert.deepEqual(gpuDataFor("phone-01"), { name: "android", version: "gpu1-phone-01" });
	assert.deepEqual(gpuDataFor("a_b_c"), { name: "android", version: "gpu1-a_b_c" });
});

test("android-idle: SCALE_INSTANT, setScales explicit and KW_ANIM_SCALE fallback", async () => {
	assert.equal(SCALE_TO, "0.5");
	assert.equal(SCALE_INSTANT, "0");

	const g = globalThis as { KW_ANIM_SCALE?: string };
	const prev = g.KW_ANIM_SCALE;
	try {
		delete g.KW_ANIM_SCALE;
		const f1 = fakeVm(() => ({ stdout: "1.0\n" }));
		const l1 = await setScales(f1.vm, SCALE_INSTANT);
		assert.deepEqual(l1, [
			"window_animation_scale set to 0",
			"transition_animation_scale set to 0",
			"animator_duration_scale set to 0",
		]);

		g.KW_ANIM_SCALE = "0";
		const f2 = fakeVm(() => ({ stdout: "null\n" }));
		const l2 = await setScales(f2.vm);
		assert.ok(l2.every((x) => x.endsWith("set to 0")));

		const f3 = fakeVm(() => ({ stdout: "1\n" }));
		const l3 = await setScales(f3.vm, "0.5");
		assert.ok(l3.every((x) => x.endsWith("set to 0.5")));
	} finally {
		if (prev === undefined) delete g.KW_ANIM_SCALE;
		else g.KW_ANIM_SCALE = prev;
	}
});

test("android-idle: setTimezone runs setprop persist.sys.timezone and never rejects", async () => {
	const ok = fakeVm(() => ({ exitCode: 0 }));
	assert.equal(await setTimezone(ok.vm, "America/New_York"), "timezone set to America/New_York");
	assert.deepEqual(ok.calls, ["setprop persist.sys.timezone America/New_York"]);

	const fail = fakeVm(() => ({ exitCode: 1, stderr: "permission denied" }));
	assert.match(await setTimezone(fail.vm, "UTC"), /setprop persist\.sys\.timezone UTC failed/);

	const threw = fakeVm(() => new Error("timeout"));
	assert.match(await setTimezone(threw.vm, "Asia/Tokyo"), /failed: timeout/);

	assert.match(await setTimezone(ok.vm, "bad tz; rm -rf"), /invalid timezone/);
	assert.equal(ok.calls.length, 1);
});

test("android-gpu: scanoutPainter uses drawFrameBitmap for ImageBitmapRenderingContext when available, else drawFrame", () => {
	const bitmapCtx = { transferFromImageBitmap() {} } as unknown as ImageBitmapRenderingContext;
	const bitmapForced: boolean[] = [];
	const fallbackForced: boolean[] = [];

	const gpuWithBitmap: ScanoutGpu = {
		drawFrame() {
			throw new Error("drawFrame should not be called when drawFrameBitmap exists");
		},
		drawFrameBitmap(ctx, force = false) {
			assert.equal(ctx, bitmapCtx);
			bitmapForced.push(force);
			return bitmapForced.length === 2;
		},
	};
	const paintBitmap = scanoutPainter(bitmapCtx);
	assert.equal(paintBitmap(undefined), null);
	assert.equal(paintBitmap(gpuWithBitmap), false);
	assert.equal(paintBitmap(gpuWithBitmap), true);
	assert.equal(paintBitmap(gpuWithBitmap), false);
	assert.deepEqual(bitmapForced, [true, true, false]);

	const gpuNoBitmap: ScanoutGpu = {
		drawFrame(ctx, force = false) {
			assert.equal(ctx as unknown, bitmapCtx);
			fallbackForced.push(force);
			return fallbackForced.length === 1;
		},
	};
	const paintFallback = scanoutPainter(bitmapCtx);
	assert.equal(paintFallback(gpuNoBitmap), true);
	assert.equal(paintFallback(gpuNoBitmap), false);
	assert.deepEqual(fallbackForced, [true, false]);

	const ctx2d = {} as CanvasRenderingContext2D;
	const ctx2dCalls: string[] = [];
	const gpu2d: ScanoutGpu = {
		drawFrame(_ctx, force = false) {
			ctx2dCalls.push(`2d:${force}`);
			return true;
		},
		drawFrameBitmap() {
			ctx2dCalls.push("bitmap");
			return true;
		},
	};
	const paint2d = scanoutPainter(ctx2d);
	assert.equal(paint2d(gpu2d), true);
	assert.deepEqual(ctx2dCalls, ["2d:true"]);
});

test("android.ts wires query params, visibility/message present mode, and preserves tweak() scales call", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.ok(src.includes("scales: () => setScales(vm)"), "preserves android-idle.test.ts exact check");
	assert.ok(src.includes("gpuDataFor(deviceId)"));
	assert.ok(src.includes("/wisp/${deviceId}/"));
	assert.ok(src.includes('q.get("anim") === "0"'));
	assert.ok(src.includes('q.get("jitv2") === "1"'));
	assert.ok(src.includes('parseMemoryMiB(q.get("mem"))'));
	assert.ok(src.includes('q.get("res")'));
	assert.ok(src.includes('q.get("tz")'));
	assert.ok(src.includes('q.get("present")'));
	assert.ok(src.includes("wasmdroid:present"));
	assert.ok(src.includes("setPresentMode"));
	assert.ok(src.includes("setTimezone(vm, tzParam)"));
});

test("local/fleet.html exists and wires /api/devices, rotate-ip, 2.5s stagger, and focus-aware present", () => {
	const fleetUrl = new URL("../../../local/fleet.html", import.meta.url);
	assert.equal(existsSync(fleetUrl), true);
	const html = readFileSync(fleetUrl, "utf8");
	assert.ok(html.includes("/api/devices"));
	assert.ok(html.includes("/rotate-ip"));
	assert.ok(html.includes("2500"));
	assert.ok(html.includes("wasmdroid:present"));
	assert.ok(html.includes("strictProxy"));
	assert.ok(html.includes("snapshots"));
	assert.ok(html.includes("anim"));
});

test("snapshotDiskMismatch accepts device-scoped kwdisk:android-gpu1-<id> against base kwdisk:android-gpu1 snapshot", () => {
	const diskOf = (state: DiskSnapshotState): BlockDevice => ({
		size: 4096,
		read() {},
		write() {},
		snapshotState: () => state,
	});
	const saved: DiskSnapshotState[] = [
		{ name: "kwdisk:android-gpu1", identity: "store kwdisk:android-gpu1 android-gpu1 size=4294967296 bs=4096 uid=db058891ba5ebd52cffb406ce732a3c7", gen: 1 },
	];
	assert.equal(
		snapshotDiskMismatch(saved, [diskOf({ name: "kwdisk:android-gpu1-phone1", identity: "store kwdisk:android-gpu1-phone1 android-gpu1-phone1 size=4294967296 bs=4096 uid=db058891ba5ebd52cffb406ce732a3c7", gen: 1 })]),
		null,
	);
	assert.equal(
		snapshotDiskMismatch(saved, [diskOf({ name: "kwdisk:android-gpu1-phone-03", identity: "store kwdisk:android-gpu1-phone-03 android-gpu1-phone-03 size=4294967296 bs=4096 uid=db058891ba5ebd52cffb406ce732a3c7", gen: 1 })]),
		null,
	);
	assert.match(
		snapshotDiskMismatch(saved, [diskOf({ name: "kwdisk:android-gpu1-phone1", identity: "store kwdisk:android-gpu1-phone1 android-gpu1-phone2 size=4294967296 bs=4096 uid=db058891ba5ebd52cffb406ce732a3c7", gen: 1 })]) ?? "",
		/is not the disk of the snapshot/,
	);
	assert.match(
		snapshotDiskMismatch(saved, [diskOf({ name: "kwdisk:android-gpu1-phone1", identity: "store kwdisk:android-gpu1-phone1 android-gpu1-phone1 size=4294967296 bs=4096 uid=other", gen: 1 })]) ?? "",
		/is not the disk of the snapshot/,
	);
	assert.match(
		snapshotDiskMismatch(saved, [diskOf({ name: "kwdisk:android-gpu1-phone1", identity: "store kwdisk:android-gpu1-phone1 android-gpu1-phone1 size=8589934592 bs=4096 uid=db058891ba5ebd52cffb406ce732a3c7", gen: 1 })]) ?? "",
		/is not the disk of the snapshot/,
	);
	assert.match(
		snapshotDiskMismatch(saved, [diskOf({ name: "kwdisk:android-gpu1-phone1", identity: "store kwdisk:android-gpu1-phone1 android-gpu1-phone1 size=4294967296 bs=4096 uid=db058891ba5ebd52cffb406ce732a3c7", gen: 2 })]) ?? "",
		/was written after the snapshot/,
	);
	assert.match(
		snapshotDiskMismatch(saved, [diskOf({ name: "kwdisk:other-phone1", identity: "store kwdisk:other-phone1 other-phone1 size=4294967296 bs=4096 uid=db058891ba5ebd52cffb406ce732a3c7", gen: 1 })]) ?? "",
		/is not the disk of the snapshot/,
	);
});
