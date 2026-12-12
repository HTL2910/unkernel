// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the wasmdroid visit plan (src/wasmdroid-visit.ts): the resolutions, the image's front, what a visit
// downloads, the daily-limit time and how a server answer reads.
//
//   node --test web/test/wasmdroid-visit.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import type { Manifest, Served } from "../src/android-manifest.ts";
import { RES, answerKind, frontBytesOf, pieceItems, resOf, restingUntil, totalBytes, visitItems } from "../src/wasmdroid-visit.ts";

const sha = (c: string) => c.repeat(64);

/** A distro header of `len` bytes (128 or 136): magic, version 1, length, size, prefetch, name, id, background. */
function header(len: 128 | 136, size: number, prefetch: number, background = 0): Uint8Array {
	const h = new Uint8Array(len), dv = new DataView(h.buffer);
	h.set(new TextEncoder().encode("KWDISTRO"));
	dv.setUint32(8, 1, true);
	dv.setUint32(12, len, true);
	dv.setBigUint64(16, BigInt(size), true);
	dv.setBigUint64(24, BigInt(prefetch), true);
	h.set(new TextEncoder().encode("lineage"), 32);
	h.set(new TextEncoder().encode("android-24"), 64);
	if (len === 136) dv.setBigUint64(128, BigInt(background), true);
	return h;
}

function served(front: { bytes: number; sha256: string } | null): Served {
	return {
		kernel: { url: "/_android/unkernel.wasm", size: 1000, sha256: sha("a"), buildId: "abc" },
		distro: { url: "/distros/android.erofs", size: 5000000, sha256: sha("b"), imageSha256: sha("b"), imageId: "android-24", front, pieces: [], remap: null, trace: false },
		gl: { virgl: { file: "virgl.wasm", size: 1, sha256: sha("1") }, glue: { file: "virgl.mjs", sha256: sha("2") } },
	};
}
const manifest = {
	snapshot: { file: "home.kwsnap.gz", encoding: "gzip", size: 300, rawSize: 900, sha256: sha("c") },
	data: { file: "data.kwsparse.gz", size: 20, sha256: sha("d") },
} as unknown as Manifest;
const PAGE = new URL("https://wasmdroid.dev/");
const MANIFEST = new URL("https://wasmdroid.dev/lineage/1080/4-dark/manifest.json");

test("resOf: \"720\" and \"1440\" pick themselves, else \"1080\"", () => {
	assert.equal(resOf(null), "1080");
	assert.equal(resOf("720"), "720");
	assert.equal(resOf("1440"), "1440");
	assert.equal(resOf("1080"), "1080");
	assert.equal(resOf("4k"), "1080");
});
test("RES values", () => {
	assert.deepEqual(RES, {
		"720": { width: 720, height: 1280, dpi: 320, set: "/lineage/v6/720/set.json" },
		"1080": { width: 1080, height: 1920, dpi: 480, set: "/lineage/v6/1080/set.json" },
		"1440": { width: 1440, height: 2560, dpi: 640, set: "/lineage/v6/1440/set.json" },
	});
});
test("frontBytesOf: the prefetch, else 0", () => {
	assert.equal(frontBytesOf(header(136, 5000000, 1000, 4000), 5000000), 1000);
	assert.equal(frontBytesOf(header(136, 5000000, 1000, 0), 5000000), 1000);
	assert.equal(frontBytesOf(header(128, 5000000, 2000), 5000000), 2000);
	assert.equal(frontBytesOf(header(128, 5000000, 0), 5000000), 0);
	assert.equal(frontBytesOf(new Uint8Array(136), 5000000), 0);
	assert.equal(frontBytesOf(header(136, 5000000, 1000, 4000), 1), 0);
});
test("pieceItems: one item per piece, in image order", () => {
	const s = served({ bytes: 1000, sha256: sha("e") });
	s.distro.pieces = [{ offset: 1000, bytes: 3000, sha256: sha("f") }, { offset: 4000, bytes: 1000, sha256: sha("9") }];
	const items = pieceItems(s, PAGE);
	assert.deepEqual(items, [
		{ key: "piece-1000", url: "https://wasmdroid.dev/distros/android.erofs", bytes: 3000, sha256: sha("f"), range: { start: 1000, end: 4000 } },
		{ key: "piece-4000", url: "https://wasmdroid.dev/distros/android.erofs", bytes: 1000, sha256: sha("9"), range: { start: 4000, end: 5000 } },
	]);
	assert.ok(!visitItems(s, manifest, MANIFEST, PAGE).some((i) => i.key.startsWith("piece")));
});
test("pieceItems: none without pieces", () => {
	assert.deepEqual(pieceItems(served(null), PAGE), []);
});
test("visitItems: the four items with the manifest's sizes and SHA-256s", () => {
	const items = visitItems(served({ bytes: 4000, sha256: sha("e") }), manifest, MANIFEST, PAGE);
	assert.deepEqual(items, [
		{ key: "kernel", url: "https://wasmdroid.dev/_android/unkernel.wasm", bytes: 1000, sha256: sha("a") },
		{ key: "snapshot", url: "https://wasmdroid.dev/lineage/1080/4-dark/home.kwsnap.gz", bytes: 300, sha256: sha("c") },
		{ key: "data", url: "https://wasmdroid.dev/lineage/1080/4-dark/data.kwsparse.gz", bytes: 20, sha256: sha("d") },
		{ key: "front", url: "https://wasmdroid.dev/distros/android.erofs", bytes: 4000, sha256: sha("e"), range: { start: 0, end: 4000 } },
	]);
	assert.equal(totalBytes(items), 1000 + 300 + 20 + 4000);
});
test("visitItems: no front item without a front", () => {
	const items = visitItems(served(null), manifest, MANIFEST, PAGE);
	assert.deepEqual(items.map((i) => i.key), ["kernel", "snapshot", "data"]);
	assert.equal(totalBytes(items), 1320);
});
test("restingUntil: 23:59:30 UTC gives the next day's 00:00 UTC", () => {
	assert.equal(restingUntil(new Date("2026-12-05T23:59:30Z")).toISOString(), "2026-12-06T00:00:00.000Z");
	assert.equal(restingUntil(new Date("2026-12-31T00:00:00Z")).toISOString(), "2027-01-01T00:00:00.000Z");
});
test("answerKind: a thrown error, a missing marker, and the statuses", () => {
	const mark = { "x-wasmdroid": "1" };
	assert.equal(answerKind(new TypeError("Failed to fetch")), "network");
	assert.equal(answerKind(new Response("", { status: 429 })), "resting");
	assert.equal(answerKind(new Response("", { status: 403 })), "failed");
	assert.equal(answerKind(new Response("", { status: 502 })), "failed");
	assert.equal(answerKind(new Response("", { status: 200 })), "failed");
	assert.equal(answerKind(new Response("", { status: 200, headers: mark })), "ok");
	assert.equal(answerKind(new Response("", { status: 206, headers: mark })), "ok");
	assert.equal(answerKind(new Response(null, { status: 304, headers: mark })), "ok");
	assert.equal(answerKind(new Response("", { status: 403, headers: mark })), "forbidden");
	assert.equal(answerKind(new Response("", { status: 500, headers: mark })), "failed");
});
test("answerKind: without the marker, 429 or Cloudflare's 1027 page is resting; any other status is a failure", () => {
	assert.equal(answerKind(new Response("", { status: 503 }), "error code: 1027"), "resting");
	assert.equal(answerKind(new Response("", { status: 503 }), "bad gateway"), "failed");
	assert.equal(answerKind(new Response("", { status: 429 }), "anything"), "resting");
	assert.equal(answerKind(new Response("", { status: 503, headers: { "x-wasmdroid": "1" } }), "error code: 1027"), "failed");
});

