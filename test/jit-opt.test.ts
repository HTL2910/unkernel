// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Unit tests for JitHost browser CAP_V2 global flag, nudgeBytes/retainedNudge
// options, and triggerNudge() (js/core/jit.ts).
//
//   node --test test/jit-opt.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { JIT_MIRROR_WORDS, JitHost, jitStatsFromMirror } from "../js/core/jit.ts";

const CAP_V2 = 256;

// Minimal valid wasm module exporting `f: () => void`.
const TINY_FN_WASM = new Uint8Array([
	0, 97, 115, 109, 1, 0, 0, 0,
	1, 4, 1, 96, 0, 0,
	3, 2, 1, 0,
	7, 5, 1, 1, 102, 0, 0,
	10, 4, 1, 2, 0, 11,
]);

function makeHost(opts: { nudgeBytes?: number; retainedNudge?: number; mirror?: Float64Array } = {}) {
	const mem = new WebAssembly.Memory({ initial: 1 });
	const table = new WebAssembly.Table({ element: "anyfunc", initial: 8 });
	const stub = new WebAssembly.Instance(new WebAssembly.Module(TINY_FN_WASM)).exports.f;
	for (let i = 0; i < table.length; i++) table.set(i, stub);
	const jit = new JitHost({
		memory: () => mem,
		memory64: () => false,
		...opts,
	});
	jit.attach({ __indirect_function_table: table });
	return { jit, mem, table };
}

test("caps: CAP_V2 is controlled by globalThis.KW_JIT_V2 and process.env.KW_JIT_V2", () => {
	const g = globalThis as { KW_JIT_V2?: string };
	const prevGlobal = g.KW_JIT_V2;
	const prevEnv = process.env.KW_JIT_V2;
	delete g.KW_JIT_V2;
	delete process.env.KW_JIT_V2;
	try {
		assert.equal(makeHost().jit.caps() & CAP_V2, 0);

		g.KW_JIT_V2 = "1";
		assert.equal(makeHost().jit.caps() & CAP_V2, CAP_V2);

		delete g.KW_JIT_V2;
		process.env.KW_JIT_V2 = "1";
		assert.equal(makeHost().jit.caps() & CAP_V2, CAP_V2);

		// globalThis override takes precedence over hostEnv, matching KW_JIT_TAIL.
		g.KW_JIT_V2 = "0";
		assert.equal(makeHost().jit.caps() & CAP_V2, 0);
	} finally {
		if (prevGlobal === undefined) delete g.KW_JIT_V2;
		else g.KW_JIT_V2 = prevGlobal;
		if (prevEnv === undefined) delete process.env.KW_JIT_V2;
		else process.env.KW_JIT_V2 = prevEnv;
	}
});

test("triggerNudge increments gcNudges, mirrors counters, and respects nudgeBytes", () => {
	const mirror = new Float64Array(JIT_MIRROR_WORDS);
	const { jit } = makeHost({ nudgeBytes: 4096, mirror });
	assert.equal(jit.stats.gcNudges, 0);
	assert.equal(jitStatsFromMirror(mirror).gcNudges, 0);

	jit.triggerNudge();
	assert.equal(jit.stats.gcNudges, 1);
	assert.equal(jitStatsFromMirror(mirror).gcNudges, 1);

	jit.triggerNudge();
	assert.equal(jit.stats.gcNudges, 2);
	assert.equal(jitStatsFromMirror(mirror).gcNudges, 2);
});

test("retainedNudge triggers automatic nudge on compile using configured nudgeBytes", () => {
	const { jit, mem } = makeHost({ retainedNudge: 1, nudgeBytes: 4096 });
	new Uint8Array(mem.buffer, 1024, TINY_FN_WASM.length).set(TINY_FN_WASM);

	assert.notEqual(jit.compile(1024, TINY_FN_WASM.length, 1, 0), -1);
	assert.equal(jit.stats.gcNudges, 0);

	jit.free(1);
	assert.equal(jit.stats.freed, 1);

	// With retained >= 1 (FinalizationRegistry hasn't collected yet synchronously), next compile nudges.
	assert.notEqual(jit.compile(1024, TINY_FN_WASM.length, 2, 0), -1);
	assert.equal(jit.stats.gcNudges, 1);
});
