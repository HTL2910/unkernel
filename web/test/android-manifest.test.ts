// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Unit tests for the android page's rules (src/android-manifest.ts) without a DOM or a kernel: how a visit starts
// (no WebGL2, nothing served, a restore link, a fresh boot), the files and the data disk a snapshot's manifest may
// name, the visit's CPU count and a snapshot set's entry for it and the visitor's look (set versions 1 and 2), the
// refusals a manifest of another build, network or CPU count gets before anything is downloaded, why a restore
// failed and whether it is tried again, Android's night mode for the visitor
// (the look a save reads from the guest and waits for, the page's commands one after another, and whether a restore
// needs it switched), and the guest commands around a snapshot against a fake machine. Also the page's GPU pieces
// (src/android-gpu.ts: the command line, the renderer option, the scanout's painter, a snapshot manifest's gpu part,
// a save's check of the look).
//
//   node --test web/test/android-manifest.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { GpuRenderer } from "../../js/core/gl-gpu.ts";
import type { KernelHandle } from "../../js/core/instance.ts";
import { BootError } from "../../js/core/load.ts";
import { GpuRestoreError } from "../../js/core/snapshot.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import { LINEAGE_CMDLINE, gpuGl, gpuManifestPart, lineageCmdline, saveGpuSnapshot, scanoutPainter } from "../src/android-gpu.ts";
import {
	SAVE_FORMAT, checkSaveManifest, memoryRefusal, saveBuildMismatch,
	CPU_COUNTS, CPUS_KEY, GPU_DATA, NETWORK_RENEW, NightMode, NotRestored, SCANOUT_WAKE, SCREEN_CHECK_MS, SET_FORMAT, SET_FORMAT_2, SNAPSHOT_FORMAT, alongside, buildIdOf, cpusChosen,
	cpusMismatch, cpusOffered, fetchManifest, fetchOk, lookLine, manifestUrlOf,
	networkMismatch, nightOf, nightToSet, notRestored, pickSnapshot, planOf, quietForSnapshot, readScheme, restoreManifest, restoreTwice, retriesOf, SAVE_NOT_QUIET, saveRefusalText, savedCpus,
	savedSnapshotMismatch, schemeRefusal, screenCheck,
	screenFailStatus, screenSample, setCounts, setNight, sha256Hex,
	shaMismatch, sizeMismatch, snapshotMismatch, snapshotSetOf, soundOf, startOf, storedCpus, visibleFor, wakeAfterRestore, wakeAfterSnapshot, type CpuWish, type Manifest,
	type Served,
} from "../src/android-manifest.ts";

import { saveManifest } from "./save-manifest.ts";

const PAGE = new URL("http://127.0.0.1:8080/android.html?restore=/s/manifest.json");
const sha = (c: string) => c.repeat(64);
const FINGERPRINT = "Linux version 7.3.4+ (unkernel@unkernel) (Ubuntu clang version 22.1.8 (++20260714015917+ca7933e47d3a-1~exp1~20260714135927.17), " +
	"LLD 22.1.8 (https://github.com/llvm/llvm-project.git 478a559576a9e10fc46ee279727a31d7068f89f5)) #6d76af28e3c0 SMP Tue Dec  1 05:18:16 UTC 2026";

/** What the page serves (virtual:unkernel-android), as the dev server gives it. */
function served(): Served {
	return {
		kernel: { url: "/_android/unkernel.wasm", size: 14557262, sha256: "73b7b4685ec1dac32dbe091f082f9ad69faf421aa084033074de11f5cb21c21b", buildId: "6d76af28e3c0" },
		distro: { url: "/distros/android.erofs", size: 891351040, sha256: "611eb3a3af5d5ddb50e46e191851aec3075277c13069e1c01c66a2b792fbf1ff",
			imageSha256: "611eb3a3af5d5ddb50e46e191851aec3075277c13069e1c01c66a2b792fbf1ff", imageId: "android-24.0-20261129-1d4e585095aa5722", front: null, pieces: [], remap: null, trace: false },
		gl: { virgl: { file: "virgl.wasm", size: 530655, sha256: sha("1") }, glue: { file: "virgl.mjs", sha256: sha("2") } },
	};
}

/** A snapshot's manifest (the Save button's, android-gpu.ts GpuManifest) of what served() serves, as a page serves it. */
function snapshot(): Manifest {
	const s = served();
	return {
		format: "unkernel-android-snapshot 1",
		fingerprint: FINGERPRINT,
		cpus: 4, memoryMiB: 2048,
		devices: ["display", "input", "vsock", "network", "sound", "gpu"],
		kernel: { file: "unkernel.wasm", size: s.kernel.size, sha256: s.kernel.sha256 },
		snapshot: { file: "home.kwsnap.gz", encoding: "gzip", size: 301821740, rawSize: 1635871423, sha256: sha("3") },
		data: { file: "data.kwsparse.gz", size: 25597176, sha256: "6f09f97fbf7ab3f070c251d63e4fbafd2cc82ead3c34c1beeee3220c6b398165",
			name: "android", version: "gpu1", uid: "a7eb9604aaa9f605af6f20a95358537a", gen: 1, diskSize: 4294967296, blocks: 20560 },
		distro: { file: "android.erofs", size: s.distro.size, sha256: s.distro.imageSha256 },
		gpu: {
			profile: 1, renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)",
			guestGles: "GLES: Mesa, virgl (WebGL2), OpenGL ES 3.0 Mesa 26.2.3",
			virgl: s.gl.virgl, glue: s.gl.glue, timings: { homeMs: 57120, saveMs: 13614 }, display: "scanout",
		},
	};
}

const AT = new URL("http://127.0.0.1:8080/s/manifest.json");
const KINDS = ["manifest", "mismatch", "gpu-restore", "allocation", "failed"] as const;

/** A manifest refused by planOf as `kind`, with its message. */
function refused(m: Manifest, url: URL, message: RegExp, kind: NotRestored["kind"] = "manifest", net = true) {
	assert.throws(() => planOf(m, url, PAGE, served(), net), (e: unknown) => e instanceof NotRestored && e.kind === kind && message.test(e.message));
}

test("android page without WebGL2 shows the message", () => {
	for (const restore of [null, "/s/manifest.json"]) {
		const s = startOf(restore, "no WebGL2 context", served(), "", PAGE);
		assert.equal(s.kind, "no-webgl2");
		assert.ok(s.kind === "no-webgl2" && /WebGL2/.test(s.text) && /no WebGL2 context/.test(s.text), JSON.stringify(s));
	}
	// Nothing is booted or restored without it, even when the page serves nothing either: the visitor's browser comes first.
	assert.equal(startOf(null, "WebGL2 is disabled", null, "no kernel", PAGE).kind, "no-webgl2");
});

test("startOf: a page that serves no Android says why; ?restore= restores; else a fresh boot; a bad restore link boots fresh with the reason", () => {
	const none = startOf(null, "", null, "no vendor/build-android/bundle/unkernel.wasm", PAGE);
	assert.deepEqual(none, { kind: "unserved", text: "this page serves no Android to boot: no vendor/build-android/bundle/unkernel.wasm" });
	assert.deepEqual(startOf(null, "", served(), "", PAGE), { kind: "boot" });
	const r = startOf("/s/manifest.json", "", served(), "", PAGE);
	assert.equal(r.kind, "restore");
	assert.equal(r.kind === "restore" && r.manifest.href, "http://127.0.0.1:8080/s/manifest.json");
	const bad = startOf("https://evil.example/manifest.json", "", served(), "", PAGE);
	assert.equal(bad.kind, "boot");
	assert.ok(bad.kind === "boot" && bad.instead instanceof NotRestored && bad.instead.kind === "manifest" && /is not an http\(s\) URL on this site/.test(bad.instead.message));
	assert.equal(retriesOf((bad as { instead: NotRestored }).instead), false);
});

test("refuses a manifest of another build before downloading", async () => {
	// planOf is all the page runs before the downloads: any fetch() here would be one too early.
	const fetches: string[] = [];
	const real = globalThis.fetch;
	globalThis.fetch = ((u: string | URL | Request) => {
		fetches.push(String(u));
		return Promise.reject(new Error("no download before the plan"));
	}) as typeof fetch;
	try {
		const m = snapshot();
		const ok = planOf(m, AT, PAGE, served(), true);
		assert.equal(ok.snapshotUrl.href, "http://127.0.0.1:8080/s/home.kwsnap.gz");
		assert.equal(ok.dataUrl.href, "http://127.0.0.1:8080/s/data.kwsparse.gz");
		const cases: Array<[string, Manifest, boolean, RegExp]> = [
			["another kernel build", { ...m, fingerprint: FINGERPRINT.replace("#6d76af28e3c0", "#f47319a5fd1d") }, true,
				/^the snapshot is of kernel build #f47319a5fd1d, this page serves #6d76af28e3c0$/],
			["another renderer", { ...m, gpu: { ...m.gpu, virgl: { ...m.gpu.virgl, sha256: sha("9") } } }, true,
				/^the snapshot was saved with the GL renderer virgl\.wasm 999999999999…, this page serves 111111111111…$/],
			["another renderer glue", { ...m, gpu: { ...m.gpu, glue: { ...m.gpu.glue, sha256: sha("8") } } }, true,
				/^the snapshot was saved with the GL renderer's glue virgl\.mjs 888888888888…, this page serves 222222222222…$/],
			["another image", { ...m, distro: { ...m.distro, sha256: sha("7") } }, true,
				/^the snapshot was taken on the image 777777777777…, this page serves 611eb3a3af5d…$/],
			["a network the page has not got", m, false,
				/^the snapshot has a network device: restore it with \?wisp=URL \(a Wisp server\), not without a network$/],
			["no network, and the page has one", { ...m, devices: m.devices!.filter((d) => d !== "network") }, true,
				/^the snapshot has no network device: restore it with \?wisp=0$/],
		];
		for (const [what, bad, net, message] of cases) {
			let plan: unknown;
			assert.throws(() => { plan = planOf(bad, AT, PAGE, served(), net); }, (e: unknown) => {
				assert.ok(e instanceof NotRestored, what);
				assert.equal(e.kind, "mismatch", what);
				assert.match(e.message, message, what);
				assert.equal(retriesOf(e), false, `${what}: a second try meets the same build`);
				return true;
			});
			assert.equal(plan, undefined, `${what}: no download URL returned`);
		}
		assert.deepEqual(fetches, [], "nothing fetched");
	} finally {
		globalThis.fetch = real;
	}
});

test("planOf matches a snapshot to the image the guest sees (imageSha256), not to the served file: a remapped page restores its image's snapshots and refuses another image's", () => {
	const s = served(), image = s.distro.imageSha256;
	const remapped: Served = { ...s, distro: { ...s.distro, sha256: sha("4"), remap: { chunkSize: 262144, served: [1, 0] } } };
	const m = snapshot();
	assert.equal(m.distro.sha256, image);
	assert.equal(planOf(m, AT, PAGE, remapped, true).snapshotUrl.href, "http://127.0.0.1:8080/s/home.kwsnap.gz", "the served file's own sha256 differs");
	for (const [what, other] of [["another image", sha("7")], ["the served file, not the image", sha("4")]] as const)
		assert.throws(() => planOf({ ...m, distro: { ...m.distro, sha256: other } }, AT, PAGE, remapped, true), (e: unknown) =>
			e instanceof NotRestored && e.kind === "mismatch" && e.message === `the snapshot was taken on the image ${other.slice(0, 12)}…, this page serves ${image.slice(0, 12)}…`, what);
});

test("buildIdOf: the build id of a kernel banner (a snapshot's fingerprint), UP or SMP; none without one", () => {
	assert.equal(buildIdOf(FINGERPRINT), "6d76af28e3c0");
	assert.equal(buildIdOf(FINGERPRINT.replace(" SMP", "")), "6d76af28e3c0");
	assert.equal(buildIdOf("Linux version 7.3.4+ (unkernel@unkernel) #862fd5c1b12e SMP Tue Nov 24 13:05:41 UTC 2026"), "862fd5c1b12e");
	for (const f of ["", "Linux version 7.3.4+", "#6d76af28e3c0", 7, undefined]) assert.equal(buildIdOf(f as string), "", String(f));
});

test("planOf: the snapshot and the data disk beside the manifest, on GPU mode's data disk; the kernel and the image are the page's own", () => {
	const p = planOf(snapshot(), AT, PAGE, served(), true);
	assert.equal(p.disk, GPU_DATA);
	assert.deepEqual(Object.keys(p).sort(), ["dataUrl", "disk", "m", "snapshotUrl"]);
	const sub = { ...snapshot(), snapshot: { ...snapshot().snapshot, file: "a/home.kwsnap.gz" } };
	assert.equal(planOf(sub, AT, PAGE, served(), true).snapshotUrl.href, "http://127.0.0.1:8080/s/a/home.kwsnap.gz", "a name in a folder beside it");
	// The manifest's kernel and image entries say what it was saved on; neither is fetched, so their names are free.
	const elsewhere = { ...snapshot(), kernel: { ...snapshot().kernel!, file: "https://evil.example/k.wasm" }, distro: { ...snapshot().distro, file: "../x.erofs" } };
	assert.equal(planOf(elsewhere, AT, PAGE, served(), true).snapshotUrl.href, "http://127.0.0.1:8080/s/home.kwsnap.gz");
});

test("planOf refuses the files a manifest may not name", () => {
	refused({ ...snapshot(), snapshot: { ...snapshot().snapshot, file: "http://127.0.0.1:8080/x/home.kwsnap.gz" } }, AT,
		/snapshot file "http:\/\/127\.0\.0\.1:8080\/x\/home\.kwsnap\.gz" is not a name beside it on this site \(http:\/\/127\.0\.0\.1:8080\/s\/\)/);
	refused({ ...snapshot(), data: { ...snapshot().data, file: "../other/data.kwsparse.gz" } }, AT, /data disk file "\.\.\/other\/data\.kwsparse\.gz" is not a name beside it/);
	for (const f of ["/s/home.kwsnap.gz", ".hidden", "a/../b", "a/./b", "//evil.example/x", "a\\b", "a b", "a%2fb", "a:b", "https://evil.example/x", "", 3, null, undefined])
		refused({ ...snapshot(), snapshot: { ...snapshot().snapshot, file: f as string } }, AT, /snapshot file .* is not a name beside it/);
	// The manifest on another origin than the page: nothing it names is this site's.
	refused(snapshot(), new URL("http://localhost:8080/s/manifest.json"), /snapshot file "home\.kwsnap\.gz" is not a name beside it on this site/);
});

test("planOf refuses a manifest without the SHA-256s and build id it is checked by", () => {
	refused({ ...snapshot(), data: { ...snapshot().data, sha256: sha("A") } }, AT, /no SHA-256 for its data disk/);
	refused({ ...snapshot(), distro: { ...snapshot().distro, sha256: "" } }, AT, /no SHA-256 for its image/);
	refused({ ...snapshot(), gpu: { ...snapshot().gpu, virgl: { ...snapshot().gpu.virgl, sha256: "x" } } }, AT, /no SHA-256 for its GL renderer/);
	refused({ ...snapshot(), gpu: { ...snapshot().gpu, glue: { file: "virgl.mjs", sha256: undefined as unknown as string } } }, AT, /no SHA-256 for its GL renderer's glue/);
	refused({ ...snapshot(), fingerprint: "Linux version 7.3.4+" }, AT, /^the manifest's fingerprint names no kernel build id \("Linux version 7\.3\.4\+"\)$/);
});

test("planOf: every manifest names data disk kwdisk:android-gpu1, so none picks another store (the user's persistent disk)", () => {
	for (const [name, version] of [["kwdata", "v1"], ["android", "v1/../x"], ["android", ""], ["android", "v1next"], ["Android", "gpu1"], ["android", 7], [undefined, undefined]])
		refused({ ...snapshot(), data: { ...snapshot().data, name: name as string, version: version as string } }, AT, /^the manifest names data disk kwdisk:.*: a snapshot of this page's is on kwdisk:android-gpu1$/);
});

test("planOf: only a LineageOS GPU snapshot (capset profile 1, the scanout display) is this page's", () => {
	const { display: _, ...frames } = snapshot().gpu;
	refused({ ...snapshot(), gpu: frames as Manifest["gpu"] }, AT, /^the manifest's gpu part is not a LineageOS snapshot's \(display undefined, capset profile 1\): this page restores only its own Save's$/);
	refused({ ...snapshot(), gpu: { ...snapshot().gpu, profile: 2 as 1 } }, AT, /\(display "scanout", capset profile 2\)/);
	refused({ ...snapshot(), gpu: undefined as unknown as Manifest["gpu"] }, AT, /^the manifest's gpu part is not a LineageOS snapshot's/);
});

test("planOf: a manifest of another format, or whose machine is no machine, is refused before any download", () => {
	assert.equal(SNAPSHOT_FORMAT, "unkernel-android-snapshot 1");
	for (const format of ["unkernel-android-snapshot 2", "unkernel-android-snapshot", undefined])
		refused({ ...snapshot(), format }, AT, /^the manifest's format is .*, not "unkernel-android-snapshot 1": this page restores only its own Save's$/);
	for (const [cpus, memoryMiB] of [[0, 2048], [-4, 2048], [2.5, 2048], ["4", 2048], [4, 0], [4, "2048"], [4, 1e300], [4, undefined]])
		refused({ ...snapshot(), cpus: cpus as number, memoryMiB: memoryMiB as number }, AT, /^the manifest's machine is no machine \(cpus .*, memoryMiB .*\)$/);
	assert.ok(planOf({ ...snapshot(), cpus: 1, memoryMiB: 512 }, AT, PAGE, served(), true), "any whole numbers: the page's counts are restoreManifest's rule");
});

test("planOf: what is not a manifest at all is refused as the manifest, not a TypeError", () => {
	for (const m of [null, "a string", 7, [], {}, { snapshot: { file: "home.kwsnap.gz" } }])
		refused(m as unknown as Manifest, AT, /^the manifest('s| gives| names| is not one of this page's)/);
});

test("manifestUrlOf: a restore link names an http(s) manifest on this page's origin, nothing else", () => {
	assert.equal(manifestUrlOf("/s/manifest.json", PAGE).href, "http://127.0.0.1:8080/s/manifest.json");
	assert.equal(manifestUrlOf("s/manifest.json", new URL("http://127.0.0.1:8080/x/")).href, "http://127.0.0.1:8080/x/s/manifest.json");
	assert.equal(manifestUrlOf("http://127.0.0.1:8080/s/manifest.json?x#y", PAGE).href, "http://127.0.0.1:8080/s/manifest.json?x#y");
	for (const raw of ["data:application/json,{}", "javascript:alert(1)", "blob:http://127.0.0.1:8080/1", "file:///etc/passwd", "ftp://127.0.0.1:8080/m.json",
		"http://evil.example/manifest.json", "//evil.example/manifest.json", "http://localhost:8080/s/manifest.json", "https://127.0.0.1:8080/s/manifest.json",
		"http://127.0.0.1:8081/manifest.json", "http://user:pw@127.0.0.1:8080/s/manifest.json", "http://[::1"])
		assert.throws(() => manifestUrlOf(raw, PAGE), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && /is not an http\(s\) URL on this site \(http:\/\/127\.0\.0\.1:8080\)$/.test(e.message), raw);
});

test("fetchManifest: the manifest and the URL it was served from; a redirect, a failure or no JSON is refused", async (t) => {
	const base = await serve(t, { "/s/manifest.json": JSON.stringify(snapshot()), "/bad.json": "{", "/null.json": "null", "/list.json": "[]", "/moved.json": 302 });
	const got = await fetchManifest(new URL("/s/manifest.json#x", base));
	assert.deepEqual(got.m, snapshot());
	assert.equal(got.url.href, new URL("/s/manifest.json", base).href, "the response's URL, the base of its files");
	await assert.rejects(fetchManifest(new URL("/moved.json", base)), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && /^the manifest \/moved\.json redirects elsewhere/.test(e.message));
	await assert.rejects(fetchManifest(new URL("/bad.json", base)), (e: unknown) => e instanceof NotRestored && /^the manifest \/bad\.json is not JSON/.test(e.message));
	for (const f of ["/null.json", "/list.json"])
		await assert.rejects(fetchManifest(new URL(f, base)), (e: unknown) => e instanceof NotRestored && e.message === `the manifest ${f} is not a JSON object`);
	await assert.rejects(fetchManifest(new URL("/none.json", base)), /^Error: \/none\.json: HTTP 404$/);
});

test("fetchManifest gives up on a manifest that does not come: no answer, or a body that stops", { timeout: 10000 }, async (t) => {
	const server: Server = createServer((req, res) => {
		if (req.url === "/half.json") {
			res.writeHead(200, { "content-length": "1000" });
			res.write("{\"format\":");
		}
		// /mute.json: never answered.
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	t.after(() => {
		server.closeAllConnections();
		server.close();
	});
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	for (const f of ["/mute.json", "/half.json"]) {
		const t0 = performance.now();
		await assert.rejects(fetchManifest(new URL(f, base), 200), (e: unknown) => !(e instanceof NotRestored) && (e as Error).message === `${f}: no answer within 0.2 s`, f);
		assert.ok(performance.now() - t0 < 2000, `${f}: given up after ${Math.round(performance.now() - t0)} ms`);
	}
});

/** A snapshot set's manifest (SET_FORMAT) with these entries. */
const setOf = (entries: object) => JSON.stringify({ format: SET_FORMAT, ...entries });
/** A snapshot's manifest as a page serves it, saved in the look `scheme` (a save's field), or without one (older saves). */
const saved = (scheme?: string) => JSON.stringify(scheme === undefined ? snapshot() : { ...snapshot(), scheme });
const DARK = nightOf(null, true), LIGHT = nightOf(null, false);

test("a set picks dark for a dark visitor and light for a light one", async (t) => {
	const both = snapshotSetOf({ format: SET_FORMAT, dark: "dark/manifest.json", light: "light/manifest.json" }, new URL("http://127.0.0.1:8080/s/set.json"), PAGE);
	assert.equal(pickSnapshot(both, 4, true).href, "http://127.0.0.1:8080/s/dark/manifest.json");
	assert.equal(pickSnapshot(both, 4, false).href, "http://127.0.0.1:8080/s/light/manifest.json");
	// What the page does with ?restore= of a set: the set, then the manifest of the visitor's look, planned as any other.
	const seen: string[] = [];
	const base = await serve(t, {
		"/s/set.json": setOf({ dark: "dark/manifest.json", light: "light/manifest.json" }),
		"/s/dark/manifest.json": saved("dark"), "/s/light/manifest.json": saved("light"),
	}, seen);
	const page = new URL("/android.html", base);
	const visitors: Array<[string, ReturnType<typeof nightOf>, "dark" | "light"]> = [
		["a dark visitor", DARK, "dark"], ["a light visitor", LIGHT, "light"],
		["?dark=1 on a light computer", nightOf("1", false), "dark"], ["?dark=0 on a dark computer", nightOf("0", true), "light"],
		["a browser that names no scheme (the look of a fresh data disk)", null, "dark"],
	];
	for (const [who, want, look] of visitors) {
		seen.length = 0;
		const r = await restoreManifest(new URL("/s/set.json", base), page, want);
		assert.equal(r.url.href, new URL(`/s/${look}/manifest.json`, base).href, who);
		assert.equal(r.night, look === "dark" ? "yes" : "no", `${who}: the look its manifest says it was saved in`);
		assert.equal(r.set?.url.href, new URL("/s/set.json", base).href, who);
		assert.equal(r.set?.look, look, who);
		assert.equal(r.set?.fallback, false, who);
		assert.equal(nightToSet(want, r.night), null, `${who}: Android has the visitor's look already, so no switch after the restore`);
		assert.equal(planOf(r.m, r.url, page, served(), true).snapshotUrl.href, new URL(`/s/${look}/home.kwsnap.gz`, base).href, `${who}: the files beside the entry`);
		assert.deepEqual(seen, ["/s/set.json", `/s/${look}/manifest.json`], `${who}: the set and one entry`);
	}
});

test("a plain manifest is restored as before", async (t) => {
	const seen: string[] = [];
	const base = await serve(t, { "/s/manifest.json": JSON.stringify(snapshot()), "/moved.json": 302 }, seen);
	const page = new URL("/android.html", base);
	for (const want of [DARK, LIGHT, null]) {
		seen.length = 0;
		const r = await restoreManifest(new URL("/s/manifest.json", base), page, want);
		assert.deepEqual(r.m, snapshot());
		assert.equal(r.url.href, new URL("/s/manifest.json", base).href);
		assert.equal(r.night, null, "a plain manifest does not say which look it was saved in");
		assert.equal(r.set, undefined);
		assert.deepEqual(seen, ["/s/manifest.json"], "the manifest alone");
		assert.equal(planOf(r.m, r.url, page, served(), true).snapshotUrl.href, new URL("/s/home.kwsnap.gz", base).href);
		assert.deepEqual(nightToSet(want, r.night), want, "Android's night mode is set for the visitor after the restore, as before");
	}
	await assert.rejects(restoreManifest(new URL("/moved.json", base), page, DARK), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && /redirects elsewhere/.test(e.message));
	// A fresh boot does not know Android's mode either: the page sets it once the boot completes, as before.
	assert.deepEqual(nightToSet(LIGHT, null), LIGHT);
});

test("a set with one entry missing falls back to the other and sets the night mode after the restore", async (t) => {
	const seen: string[] = [];
	const base = await serve(t, {
		"/s/dark-only.json": setOf({ dark: "dark/manifest.json" }), "/s/light-only.json": setOf({ dark: null, light: "light/manifest.json" }),
		"/s/neither.json": setOf({ dark: null }), "/s/dark/manifest.json": saved("dark"), "/s/light/manifest.json": saved("light"),
	}, seen);
	const page = new URL("/android.html", base);
	const cases: Array<[string, ReturnType<typeof nightOf>, "dark" | "light"]> = [["dark-only", LIGHT, "dark"], ["light-only", DARK, "light"]];
	for (const [file, want, look] of cases) {
		const r = await restoreManifest(new URL(`/s/${file}.json`, base), page, want);
		assert.equal(r.url.href, new URL(`/s/${look}/manifest.json`, base).href, file);
		assert.equal(r.night, look === "dark" ? "yes" : "no", `${file}: the look its manifest says it was saved in`);
		assert.equal(r.set?.look, look, file);
		assert.equal(r.set?.fallback, true, `${file}: not the visitor's look`);
		const n = nightToSet(want, r.night);
		assert.deepEqual(n, want, `${file}: the visitor's night mode, set after the restore`);
		const { vm, calls } = fakeVm(() => ({ stdout: `Night mode: ${n!.mode}\n` }));
		assert.equal(await setNight(vm, n!.mode, 200), "");
		assert.deepEqual(calls.map((c) => [c.file, ...c.args]), [["cmd", "uimode", "night", want!.mode]]);
	}
	// Once set, Android has the visitor's look; a visitor who changes their scheme later gets the switch again.
	assert.equal(nightToSet(LIGHT, "no"), null);
	assert.deepEqual(nightToSet(DARK, "no"), DARK);
	// A visitor whose browser names no scheme keeps the snapshot's look: the page sets nothing.
	assert.equal(nightToSet(null, "no"), null);
	seen.length = 0;
	await assert.rejects(restoreManifest(new URL("/s/neither.json", base), page, DARK),
		(e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === "the snapshot set names no 4-CPU snapshot (neither dark nor light)");
	assert.deepEqual(seen, ["/s/neither.json"]);
});

test("a set whose entries are of another build is refused before any download", async (t) => {
	const seen: string[] = [];
	const otherKernel = { ...snapshot(), fingerprint: FINGERPRINT.replace("#6d76af28e3c0", "#f47319a5fd1d") };
	const otherImage = { ...snapshot(), distro: { ...snapshot().distro, sha256: sha("7") } };
	const base = await serve(t, {
		"/s/set.json": setOf({ dark: "dark/manifest.json", light: "light/manifest.json" }),
		"/s/dark/manifest.json": JSON.stringify(otherKernel), "/s/light/manifest.json": JSON.stringify(otherImage),
	}, seen);
	const page = new URL("/android.html", base);
	const cases: Array<[ReturnType<typeof nightOf>, "dark" | "light", RegExp]> = [
		[DARK, "dark", /^the snapshot is of kernel build #f47319a5fd1d, this page serves #6d76af28e3c0$/],
		[LIGHT, "light", /^the snapshot was taken on the image 777777777777…, this page serves 611eb3a3af5d…$/],
	];
	for (const [want, look, message] of cases) {
		seen.length = 0;
		const r = await restoreManifest(new URL("/s/set.json", base), page, want);
		let plan: unknown;
		assert.throws(() => { plan = planOf(r.m, r.url, page, served(), true); }, (e: unknown) => {
			assert.ok(e instanceof NotRestored, look);
			assert.equal(e.kind, "mismatch", look);
			assert.match(e.message, message, look);
			assert.equal(retriesOf(e), false, `${look}: not tried again`);
			return true;
		});
		assert.equal(plan, undefined, `${look}: no download URL returned`);
		assert.deepEqual(seen, ["/s/set.json", `/s/${look}/manifest.json`], `${look}: two manifests, no snapshot and no data disk`);
	}
});

test("snapshotSetOf: a set's entries are two manifests on this site, relative to the set; an entry that is a set itself is refused", async (t) => {
	const at = new URL("http://127.0.0.1:8080/s/set.json");
	const ok = snapshotSetOf({ format: SET_FORMAT, dark: "/elsewhere/manifest.json", light: "http://127.0.0.1:8080/s/l/manifest.json" }, at, PAGE);
	assert.equal(ok.byCpus.get(4)?.dark?.href, "http://127.0.0.1:8080/elsewhere/manifest.json", "a path on this site, as a restore link may name");
	assert.equal(ok.byCpus.get(4)?.light?.href, "http://127.0.0.1:8080/s/l/manifest.json");
	for (const [look, v] of [["dark", "https://evil.example/manifest.json"], ["light", "//evil.example/m.json"], ["dark", "data:application/json,{}"], ["light", ""], ["dark", 7], ["light", ["m.json"]]] as const)
		assert.throws(() => snapshotSetOf({ format: SET_FORMAT, [look]: v }, at, PAGE), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" &&
			e.message === `the snapshot set's ${look} entry ${JSON.stringify(v)} is not a manifest's http(s) URL on this site (http://127.0.0.1:8080)`, JSON.stringify(v));
	assert.throws(() => snapshotSetOf({ format: SET_FORMAT, dark: "m.json", light: "./m.json#light" }, at, PAGE),
		(e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === "the snapshot set names one manifest for both looks (/s/m.json): a snapshot is saved in one of them");
	const base = await serve(t, { "/s/set.json": setOf({ dark: "inner.json" }), "/s/inner.json": setOf({ dark: "dark/manifest.json" }) });
	await assert.rejects(restoreManifest(new URL("/s/set.json", base), new URL("/android.html", base), DARK),
		(e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === "the snapshot set's 4-CPU dark entry /s/inner.json is a snapshot set itself: a set names snapshot manifests");
});

test("a snapshot saved dark restores for a light visitor with a switch", async (t) => {
	// A save reads the look from the guest: the night mode, which the image's look service follows (yes: dark).
	const yes = fakeVm(() => ({ stdout: "Night mode: yes\n" }));
	assert.deepEqual(await readScheme(yes.vm, 200), { scheme: "dark", why: "" });
	assert.deepEqual(yes.calls.map((c) => [c.file, ...c.args]), [["cmd", "uimode", "night"]]);
	assert.deepEqual(await readScheme(fakeVm(() => ({ stdout: "Night mode: no\n" })).vm, 200), { scheme: "light", why: "" });
	const unread: Array<[Partial<ExecResult> | undefined, string]> = [
		[{ stdout: "Night mode: auto\n" }, "Android's night mode is neither yes nor no (Night mode: auto)"],
		[{ exitCode: 255, stderr: "cmd: Can't find service: uimode\n" }, "Android's night mode is neither yes nor no (cmd: Can't find service: uimode)"],
		[undefined, "Android's night mode was not read: no answer within 0.05 s"],
	];
	for (const [answer, why] of unread) assert.deepEqual(await readScheme(fakeVm(() => answer).vm, 50), { scheme: null, why }, why);
	// Its manifest says "dark": a light visitor gets night mode no after the restore, a dark one nothing.
	const base = await serve(t, { "/s/manifest.json": saved("dark") });
	const page = new URL("/android.html", base);
	const r = await restoreManifest(new URL("/s/manifest.json", base), page, LIGHT);
	assert.equal(r.night, "yes");
	assert.equal(planOf(r.m, r.url, page, served(), true).m.scheme, "dark", "the look is no build fact: the plan takes it");
	const n = nightToSet(LIGHT, r.night);
	assert.deepEqual(n, LIGHT);
	const { vm, calls } = fakeVm(() => ({ stdout: "Night mode: no\n" }));
	assert.equal(await setNight(vm, n!.mode, 200), "");
	assert.deepEqual(calls.map((c) => [c.file, ...c.args]), [["cmd", "uimode", "night", "no"]]);
	assert.equal(nightToSet(DARK, (await restoreManifest(new URL("/s/manifest.json", base), page, DARK)).night), null, "a dark visitor: no switch");
});

test("a set with swapped keys still ends in the visitor's look", async (t) => {
	const base = await serve(t, {
		"/s/set.json": setOf({ dark: "b/manifest.json", light: "a/manifest.json" }), "/s/a/manifest.json": saved("dark"), "/s/b/manifest.json": saved("light"),
	});
	const page = new URL("/android.html", base);
	const cases: Array<[ReturnType<typeof nightOf>, string, "dark" | "light", "yes" | "no"]> = [[DARK, "b", "dark", "no"], [LIGHT, "a", "light", "yes"]];
	for (const [want, file, look, night] of cases) {
		const r = await restoreManifest(new URL("/s/set.json", base), page, want);
		assert.equal(r.url.href, new URL(`/s/${file}/manifest.json`, base).href, `${look}: the entry the set names for that look`);
		assert.equal(r.set?.look, look);
		assert.equal(r.night, night, `${look}: the look its manifest says, not the set's key`);
		assert.deepEqual(nightToSet(want, r.night), want, `${look}: the night mode switched to the visitor's after the restore`);
	}
});

test("a manifest without scheme behaves as before", async (t) => {
	const base = await serve(t, {
		"/s/manifest.json": saved(), "/s/odd.json": saved("dusk"), "/s/set.json": setOf({ dark: "manifest.json", light: "odd.json" }),
	});
	const page = new URL("/android.html", base);
	for (const want of [DARK, LIGHT]) {
		// A plain manifest of an older save, or one whose scheme is neither dark nor light: the look is not known, and the
		// night mode is set after the restore.
		for (const f of ["manifest.json", "odd.json"]) {
			const r = await restoreManifest(new URL(`/s/${f}`, base), page, want);
			assert.equal(r.night, null, f);
			assert.deepEqual(nightToSet(want, r.night), want, f);
		}
		// In a set too: its key picks the entry, but only the manifest says which look the snapshot holds.
		const r = await restoreManifest(new URL("/s/set.json", base), page, want);
		assert.equal(r.set?.look, want === DARK ? "dark" : "light");
		assert.equal(r.night, null);
		assert.deepEqual(nightToSet(want, r.night), want, "the night mode is set after the restore");
	}
	// A browser that names no scheme: nothing is set, as before.
	assert.equal(nightToSet(null, null), null);
});

test("a set whose entry cannot be fetched restores its other entry, then switches the look", async (t) => {
	const seen: string[] = [];
	const base = await serve(t, {
		"/s/gone.json": setOf({ dark: "dark/manifest.json", light: "light/manifest.json" }),
		"/s/cut.json": setOf({ dark: "cut/manifest.json", light: "light/manifest.json" }), "/s/cut/manifest.json": 0,
		"/s/both.json": setOf({ dark: "dark/manifest.json", light: "none/manifest.json" }),
		"/s/refused.json": setOf({ dark: "moved.json", light: "light/manifest.json" }), "/s/moved.json": 302,
		"/s/alone.json": setOf({ dark: "dark/manifest.json" }),
		"/s/light/manifest.json": saved("light"),
	}, seen);
	const page = new URL("/android.html", base);
	const cases: Array<[string, string, RegExp]> = [["gone", "/s/dark/manifest.json", /^\/s\/dark\/manifest\.json: HTTP 404$/], ["cut", "/s/cut/manifest.json", /^fetch failed$/]];
	for (const [file, first, why] of cases) {
		seen.length = 0;
		const r = await restoreManifest(new URL(`/s/${file}.json`, base), page, DARK);
		assert.equal(r.url.href, new URL("/s/light/manifest.json", base).href, file);
		assert.equal(r.set?.look, "light", file);
		assert.equal(r.set?.fallback, true, file);
		assert.match(r.set?.why ?? "", why, file);
		assert.equal(r.night, "no", file);
		assert.deepEqual(nightToSet(DARK, r.night), DARK, `${file}: then the switch to the visitor's look`);
		assert.deepEqual(seen, [`/s/${file}.json`, first, "/s/light/manifest.json"], `${file}: the other entry, once`);
	}
	// Neither can be fetched: the restore fails with both reasons (the page boots fresh).
	await assert.rejects(restoreManifest(new URL("/s/both.json", base), page, DARK), (e: unknown) => !(e instanceof NotRestored) &&
		(e as Error).message === "the snapshot set's 4-CPU dark entry could not be fetched (/s/dark/manifest.json: HTTP 404), nor its light one (/s/none/manifest.json: HTTP 404)");
	// A refused entry (here a redirect) is no failed fetch: the other is not tried.
	seen.length = 0;
	await assert.rejects(restoreManifest(new URL("/s/refused.json", base), page, DARK), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && /redirects elsewhere/.test(e.message));
	assert.deepEqual(seen, ["/s/refused.json", "/s/moved.json"]);
	// A set with one entry has no other to try.
	await assert.rejects(restoreManifest(new URL("/s/alone.json", base), page, LIGHT), /^Error: \/s\/dark\/manifest\.json: HTTP 404$/);
});

test("a set entry that does not answer gives its other entry within the time limit; each manifest is named before it is fetched", { timeout: 10000 }, async (t) => {
	const server: Server = createServer((req, res) => {
		const body = req.url === "/s/set.json" ? setOf({ dark: "mute/manifest.json", light: "light/manifest.json" }) : req.url === "/s/light/manifest.json" ? saved("light") : null;
		if (body !== null) res.end(body);
		// /s/mute/manifest.json: never answered.
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	t.after(() => {
		server.closeAllConnections();
		server.close();
	});
	const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	const told: string[] = [];
	const t0 = performance.now();
	const r = await restoreManifest(new URL("/s/set.json", base), new URL("/android.html", base), DARK, { ms: 300, fetching: (u) => told.push(u.pathname) });
	assert.ok(performance.now() - t0 < 2000, `given up on the dark entry after ${Math.round(performance.now() - t0)} ms`);
	assert.deepEqual(told, ["/s/set.json", "/s/mute/manifest.json", "/s/light/manifest.json"]);
	assert.equal(r.set?.look, "light");
	assert.equal(r.set?.why, "/s/mute/manifest.json: no answer within 0.3 s");
	assert.equal(r.night, "no");
});

test("cpusOffered: 2, 4 and 8 CPUs as the snapshots and this machine's cores allow, smallest first; 4 always, also where the browser names no core count", () => {
	assert.deepEqual(CPU_COUNTS, [2, 4, 8]);
	assert.deepEqual(cpusOffered([4, 8], 18), [4, 8]);
	assert.deepEqual(cpusOffered([2, 4, 8], 18), [2, 4, 8]);
	assert.deepEqual(cpusOffered([4, 8], 8), [4, 8], "a count equal to the cores is offered");
	assert.deepEqual(cpusOffered([4, 8], 6), [4]);
	assert.deepEqual(cpusOffered([4, 8], 2), [4], "4 also on a machine with fewer cores");
	assert.deepEqual(cpusOffered([2, 4, 8], 2), [2, 4]);
	assert.deepEqual(cpusOffered([4], 18), [4], "only the counts that have a snapshot");
	assert.deepEqual(cpusOffered([4, 8], undefined), [4], "no core count from the browser: 4 only");
	assert.deepEqual(cpusOffered([16, 8], 18), [4, 8], "sorted, 4 without a snapshot of it, and 16 is no count");
	assert.deepEqual(cpusOffered([], 18), [4]);
	assert.deepEqual(cpusOffered([6, 12, 16, 32], 64), [4], "no count but 2, 4 and 8");
	for (const cores of [0, -8, Number.NaN, 7.5, Infinity]) assert.deepEqual(cpusOffered([4, 8], cores), [4], `${cores} cores: not a core count`);
});

test("cpusChosen: ?cpus= wins, else the stored choice, else 4; a wish not offered gets the nearest offered count below it, and why", () => {
	assert.deepEqual(cpusChosen(null, null, [4, 8], 18), { cpus: 4, why: null });
	// Above the page's counts: its top count, or the nearest offered below it with why that one is not.
	assert.deepEqual(cpusChosen("16", "4", [4, 8], 10), { cpus: 8, why: "?cpus=16: this page offers at most 8 CPUs, so 8 CPUs" });
	assert.deepEqual(cpusChosen("16", null, [4], 6), { cpus: 4, why: "?cpus=16: this page offers at most 8 CPUs; 8 CPUs are more than this machine's 6 cores, so 4 CPUs" });
	assert.deepEqual(cpusChosen(null, "8", [4, 8], 10), { cpus: 8, why: null });
	assert.deepEqual(cpusChosen("7", null, [4, 8], 18), { cpus: 4, why: "?cpus=7: this page runs 2, 4 or 8 CPUs, so 4 CPUs" });
	assert.deepEqual(cpusChosen("abc", null, [4], 18), { cpus: 4, why: "?cpus=abc: this page runs 2, 4 or 8 CPUs, so 4 CPUs" });
	// ?cpus= wins over the stored choice, and a count offered is taken as it is.
	assert.deepEqual(cpusChosen("4", "8", [4, 8], 18), { cpus: 4, why: null });
	assert.deepEqual(cpusChosen("8", "4", [4, 8], 18), { cpus: 8, why: null });
	assert.deepEqual(cpusChosen("2", "4", [2, 4, 8], 18), { cpus: 2, why: null });
	// The stored choice is lowered as ?cpus= is, and its line names it.
	assert.deepEqual(cpusChosen(null, "16", [4, 8], 10), { cpus: 8, why: "the stored choice \"16\": this page offers at most 8 CPUs, so 8 CPUs" });
	assert.deepEqual(cpusChosen(null, "8", [4], 6), { cpus: 4, why: "the stored choice \"8\": 8 CPUs are more than this machine's 6 cores, so 4 CPUs" });
	assert.deepEqual(cpusChosen(null, "abc", [4, 8], 18), { cpus: 4, why: "the stored choice \"abc\": this page runs 2, 4 or 8 CPUs, so 4 CPUs" });
	// No core count from the browser: 4 only, and the line says why.
	assert.deepEqual(cpusChosen("8", null, cpusOffered([4, 8], undefined), undefined),
		{ cpus: 4, why: "?cpus=8: this browser does not say how many cores this machine has, so 4 CPUs" });
	// Within the cores, but no snapshot at that count.
	assert.deepEqual(cpusChosen("8", null, cpusOffered([4], 18), 18), { cpus: 4, why: "?cpus=8: no 8-CPU snapshot to restore, so 4 CPUs" });
	assert.deepEqual(cpusChosen("16", null, cpusOffered([4], 18), 18), { cpus: 4, why: "?cpus=16: this page offers at most 8 CPUs; no 8-CPU snapshot to restore, so 4 CPUs" });
	// Nearest below: a number above the counts, between or below them, or no whole number.
	assert.equal(cpusChosen("12", null, [4, 8], 18).cpus, 8);
	assert.deepEqual(cpusChosen("32", null, [4, 8], 64), { cpus: 8, why: "?cpus=32: this page offers at most 8 CPUs, so 8 CPUs" });
	for (const p of ["1", "0", "6", "", "-8", "8.0", " 8", "0x8"]) {
		const c = cpusChosen(p, "8", [4, 8], 18);
		assert.equal(c.cpus, 4, `?cpus=${p}`);
		assert.equal(c.why, `?cpus=${p}: this page runs 2, 4 or 8 CPUs, so 4 CPUs`, `?cpus=${p} wins over the stored choice and is named`);
	}
});

test("a visitor with 6 cores asks ?cpus=8: 4 CPUs, and the line says 8 is more than this machine's 6 cores", () => {
	assert.deepEqual(cpusChosen("8", null, cpusOffered([4, 8], 6), 6), { cpus: 4, why: "?cpus=8: 8 CPUs are more than this machine's 6 cores, so 4 CPUs" });
	// ?cpus=16 on that machine: the page's top count first, then why not 8 either.
	assert.deepEqual(cpusChosen("16", null, cpusOffered([4, 8], 6), 6),
		{ cpus: 4, why: "?cpus=16: this page offers at most 8 CPUs; 8 CPUs are more than this machine's 6 cores, so 4 CPUs" });
});

test("storedCpus: the stored choice, else none where the browser refuses the read (a private window): the page then boots at 4 with no status line", () => {
	assert.equal(CPUS_KEY, "kw.android-cpus");
	assert.equal(storedCpus(() => "8"), "8");
	assert.equal(storedCpus(() => null), null);
	const refused = storedCpus(() => {
		throw new DOMException("The operation is insecure.", "SecurityError");
	});
	assert.equal(refused, null);
	assert.deepEqual(cpusChosen(null, refused, cpusOffered(CPU_COUNTS, 18), 18), { cpus: 4, why: null });
});

/** A version 2 snapshot set's manifest (SET_FORMAT_2) with these counts. */
const set2Of = (cpus: object) => JSON.stringify({ format: SET_FORMAT_2, cpus });
/** A snapshot's manifest as a page serves it, of `cpus` CPUs, saved in the look `scheme`. */
const savedAt = (cpus: number, scheme: string) => JSON.stringify({ ...snapshot(), cpus, scheme });
const wish = (param: string | null, stored: string | null, cores: number | undefined): CpuWish => ({ param, stored, cores });
const SET_AT = new URL("http://127.0.0.1:8080/s/set.json");
const BOTH_COUNTS = { 4: { dark: "dark/manifest.json", light: "light/manifest.json" }, 8: { dark: "dark-8/manifest.json", light: "light-8/manifest.json" } };

test("snapshotSetOf: a version 2 set names a dark and a light snapshot per CPU count; a version 1 set is count 4 only", () => {
	assert.equal(SET_FORMAT_2, "unkernel-android-snapshot-set 2");
	const two = snapshotSetOf({ format: SET_FORMAT_2, cpus: BOTH_COUNTS }, SET_AT, PAGE);
	assert.deepEqual(setCounts(two), [4, 8]);
	assert.equal(two.byCpus.get(8)?.dark?.href, "http://127.0.0.1:8080/s/dark-8/manifest.json");
	assert.equal(two.byCpus.get(8)?.light?.href, "http://127.0.0.1:8080/s/light-8/manifest.json");
	assert.equal(two.byCpus.get(4)?.dark?.href, "http://127.0.0.1:8080/s/dark/manifest.json");
	const one = snapshotSetOf({ format: SET_FORMAT, dark: "dark/manifest.json", light: "light/manifest.json" }, SET_AT, PAGE);
	assert.deepEqual([...one.byCpus.keys()], [4]);
	assert.deepEqual(setCounts(one), [4]);
	// A count with one look has a snapshot; one with neither has none.
	assert.deepEqual(setCounts(snapshotSetOf({ format: SET_FORMAT_2, cpus: { 4: { dark: "dark/manifest.json" }, 8: { dark: null, light: null } } }, SET_AT, PAGE)), [4]);
	assert.deepEqual(setCounts(snapshotSetOf({ format: SET_FORMAT_2, cpus: { 8: { light: "light-8/manifest.json" } } }, SET_AT, PAGE)), [8]);
	assert.deepEqual(setCounts(snapshotSetOf({ format: SET_FORMAT_2, cpus: {} }, SET_AT, PAGE)), []);
	assert.deepEqual(setCounts(snapshotSetOf({ format: SET_FORMAT, dark: null }, SET_AT, PAGE)), []);
});

test("snapshotSetOf: a version 2 set's counts are 2, 4 and 8, each an object of looks on this site; anything else is refused as the manifest", () => {
	const refusedSet = (m: object, message: string) =>
		assert.throws(() => snapshotSetOf(m, SET_AT, PAGE), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === message, JSON.stringify(m));
	for (const k of ["16", "6", "1", "3", "04", " 4", "4.0", "", "eight"])
		refusedSet({ format: SET_FORMAT_2, cpus: { 4: { dark: "dark/manifest.json" }, [k]: { dark: "x/manifest.json" } } }, `the snapshot set names ${JSON.stringify(k)} CPUs: this page runs 2, 4 or 8 CPUs`);
	for (const cpus of [undefined, null, "4", 4, [{ dark: "dark/manifest.json" }]])
		refusedSet({ format: SET_FORMAT_2, cpus }, `the snapshot set's cpus is ${JSON.stringify(cpus)}, not an object of CPU counts ({"4": {"dark": URL, "light": URL}, "8": ...})`);
	for (const v of ["dark-8/manifest.json", null, 8, ["dark-8/manifest.json"]])
		refusedSet({ format: SET_FORMAT_2, cpus: { 8: v } }, `the snapshot set's 8-CPU entry is ${JSON.stringify(v)}, not {"dark": URL, "light": URL}`);
	refusedSet({ format: SET_FORMAT_2, cpus: { 8: { dark: "https://evil.example/manifest.json" } } },
		"the snapshot set's 8-CPU dark entry \"https://evil.example/manifest.json\" is not a manifest's http(s) URL on this site (http://127.0.0.1:8080)");
	refusedSet({ format: SET_FORMAT_2, cpus: { 8: { dark: "m.json", light: "./m.json#light" } } },
		"the snapshot set names one manifest for both 8-CPU looks (/s/m.json): a snapshot is saved in one of them");
});

test("pickSnapshot: the chosen count's snapshot in the visitor's look, else that count's other look, never another count's", () => {
	const set = snapshotSetOf({ format: SET_FORMAT_2, cpus: BOTH_COUNTS }, SET_AT, PAGE);
	assert.equal(pickSnapshot(set, 8, true).href, "http://127.0.0.1:8080/s/dark-8/manifest.json");
	assert.equal(pickSnapshot(set, 8, false).href, "http://127.0.0.1:8080/s/light-8/manifest.json");
	assert.equal(pickSnapshot(set, 4, true).href, "http://127.0.0.1:8080/s/dark/manifest.json");
	const lightOnly = snapshotSetOf({ format: SET_FORMAT_2, cpus: { 4: { dark: "dark/manifest.json" }, 8: { dark: null, light: "light-8/manifest.json" } } }, SET_AT, PAGE);
	assert.equal(pickSnapshot(lightOnly, 8, true).href, "http://127.0.0.1:8080/s/light-8/manifest.json", "8's light one, not 4's dark one");
	const noFour = snapshotSetOf({ format: SET_FORMAT_2, cpus: { 8: { dark: "dark-8/manifest.json" } } }, SET_AT, PAGE);
	assert.throws(() => pickSnapshot(noFour, 4, true),
		(e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === "the snapshot set names no 4-CPU snapshot (neither dark nor light)");
});

test("cpusMismatch: a snapshot's manifest of another CPU count than the one chosen is refused, naming both; not tried again", () => {
	const bad = cpusMismatch({ ...snapshot(), cpus: 4 }, 8);
	assert.ok(bad instanceof NotRestored);
	assert.equal(bad.kind, "manifest");
	assert.match(bad.message, /4/);
	assert.match(bad.message, /8/);
	assert.equal(bad.message, "the snapshot's manifest says 4 CPUs, not the 8 chosen");
	assert.equal(retriesOf(bad), false);
	assert.equal(cpusMismatch({ ...snapshot(), cpus: 8 }, 8), null);
	assert.equal(cpusMismatch(snapshot(), 4), null);
	assert.equal(cpusMismatch({ ...snapshot(), cpus: "8" as unknown as number }, 8)?.message, "the snapshot's manifest says \"8\" CPUs, not the 8 chosen");
});

test("a version 2 set restores the chosen count's snapshot in the visitor's look; only that manifest is fetched", async (t) => {
	const seen: string[] = [];
	const base = await serve(t, {
		"/s/set.json": set2Of(BOTH_COUNTS),
		"/s/dark/manifest.json": savedAt(4, "dark"), "/s/light/manifest.json": savedAt(4, "light"),
		"/s/dark-8/manifest.json": savedAt(8, "dark"), "/s/light-8/manifest.json": savedAt(8, "light"),
	}, seen);
	const page = new URL("/android.html", base);
	const cases: Array<[string, CpuWish, ReturnType<typeof nightOf>, string, number, string | null, number[]]> = [
		["no wish", wish(null, null, 18), DARK, "dark", 4, null, [4, 8]],
		["?cpus=8", wish("8", null, 18), DARK, "dark-8", 8, null, [4, 8]],
		["the stored choice 8, a light visitor", wish(null, "8", 18), LIGHT, "light-8", 8, null, [4, 8]],
		["?cpus=4 over the stored 8", wish("4", "8", 18), LIGHT, "light", 4, null, [4, 8]],
		["?cpus=16", wish("16", null, 18), DARK, "dark-8", 8, "?cpus=16: this page offers at most 8 CPUs, so 8 CPUs", [4, 8]],
		// A visitor with 6 cores asks ?cpus=8: the 4-CPU snapshot.
		["6 cores and ?cpus=8", wish("8", null, 6), DARK, "dark", 4, "?cpus=8: 8 CPUs are more than this machine's 6 cores, so 4 CPUs", [4]],
		["no core count", wish("8", null, undefined), LIGHT, "light", 4, "?cpus=8: this browser does not say how many cores this machine has, so 4 CPUs", [4]],
	];
	for (const [who, w, want, folder, cpus, why, offered] of cases) {
		seen.length = 0;
		const r = await restoreManifest(new URL("/s/set.json", base), page, want, { cpus: w });
		assert.equal(r.url.href, new URL(`/s/${folder}/manifest.json`, base).href, who);
		assert.deepEqual(r.cpus, { cpus, why, offered }, who);
		assert.equal(r.m.cpus, cpus, `${who}: a snapshot of that count`);
		assert.equal(r.set?.fallback, false, who);
		assert.deepEqual(seen, ["/s/set.json", `/s/${folder}/manifest.json`], `${who}: the set and one entry`);
		assert.equal(planOf(r.m, r.url, page, served(), true).snapshotUrl.href, new URL(`/s/${folder}/home.kwsnap.gz`, base).href, `${who}: the files beside the entry`);
	}
	// No wish passed (no ?cpus=, no stored choice, no core count): 4.
	assert.deepEqual((await restoreManifest(new URL("/s/set.json", base), page, DARK)).cpus, { cpus: 4, why: null, offered: [4] });
});

test("a version 1 set with ?cpus=8 restores at 4 and says there is no 8-CPU snapshot", async (t) => {
	const base = await serve(t, { "/s/set.json": setOf({ dark: "dark/manifest.json", light: "light/manifest.json" }), "/s/dark/manifest.json": saved("dark"), "/s/light/manifest.json": saved("light") });
	const page = new URL("/android.html", base);
	const cases: Array<[CpuWish, string]> = [
		[wish("8", null, 18), "?cpus=8: no 8-CPU snapshot to restore, so 4 CPUs"],
		[wish(null, "8", 18), "the stored choice \"8\": no 8-CPU snapshot to restore, so 4 CPUs"],
		[wish("16", null, 18), "?cpus=16: this page offers at most 8 CPUs; no 8-CPU snapshot to restore, so 4 CPUs"],
	];
	for (const [w, why] of cases) {
		const r = await restoreManifest(new URL("/s/set.json", base), page, DARK, { cpus: w });
		assert.equal(r.url.href, new URL("/s/dark/manifest.json", base).href, why);
		assert.deepEqual(r.cpus, { cpus: 4, why, offered: [4] });
		assert.equal(cpusMismatch(r.m, 4), null);
	}
});

test("a set whose 8-CPU entry is a 4-CPU snapshot is refused before any download, naming both counts; its other look is not tried", async (t) => {
	const seen: string[] = [];
	const base = await serve(t, {
		"/s/set.json": set2Of({ 4: { dark: "dark/manifest.json" }, 8: { dark: "dark-8/manifest.json", light: "light-8/manifest.json" } }),
		"/s/dark/manifest.json": savedAt(4, "dark"), "/s/dark-8/manifest.json": savedAt(4, "dark"), "/s/light-8/manifest.json": savedAt(8, "light"),
	}, seen);
	await assert.rejects(restoreManifest(new URL("/s/set.json", base), new URL("/android.html", base), DARK, { cpus: wish("8", null, 18) }), (e: unknown) => {
		assert.ok(e instanceof NotRestored);
		assert.equal(e.kind, "manifest");
		assert.equal(e.message, "the snapshot set's 8-CPU dark entry /s/dark-8/manifest.json: the snapshot's manifest says 4 CPUs, not the 8 chosen");
		assert.equal(retriesOf(e), false, "not tried again");
		return true;
	});
	assert.deepEqual(seen, ["/s/set.json", "/s/dark-8/manifest.json"], "no snapshot, no data disk, and not the light entry");
});

test("a version 2 set whose chosen entry cannot be fetched restores the same count's other look, never another count", async (t) => {
	const seen: string[] = [];
	const base = await serve(t, {
		"/s/set.json": set2Of({ 4: BOTH_COUNTS[4], 8: { dark: "gone-8/manifest.json", light: "light-8/manifest.json" } }),
		"/s/one.json": set2Of({ 4: BOTH_COUNTS[4], 8: { dark: "gone-8/manifest.json" } }),
		"/s/dark/manifest.json": savedAt(4, "dark"), "/s/light/manifest.json": savedAt(4, "light"), "/s/light-8/manifest.json": savedAt(8, "light"),
	}, seen);
	const page = new URL("/android.html", base);
	const r = await restoreManifest(new URL("/s/set.json", base), page, DARK, { cpus: wish("8", null, 18) });
	assert.equal(r.url.href, new URL("/s/light-8/manifest.json", base).href);
	assert.equal(r.cpus.cpus, 8);
	assert.deepEqual(r.set && { look: r.set.look, fallback: r.set.fallback, why: r.set.why }, { look: "light", fallback: true, why: "/s/gone-8/manifest.json: HTTP 404" });
	assert.deepEqual(seen, ["/s/set.json", "/s/gone-8/manifest.json", "/s/light-8/manifest.json"]);
	// No other 8-CPU look: the restore fails (the page boots fresh), never a 4-CPU restore.
	await assert.rejects(restoreManifest(new URL("/s/one.json", base), page, DARK, { cpus: wish("8", null, 18) }), /^Error: \/s\/gone-8\/manifest\.json: HTTP 404$/);
});

test("a plain manifest restores on its own count, 2, 4 or 8, as the link names one snapshot; a wish for another gets a line; another count is refused", async (t) => {
	const base = await serve(t, { "/s/two.json": savedAt(2, "dark"), "/s/four.json": savedAt(4, "dark"), "/s/eight.json": savedAt(8, "dark"), "/s/sixteen.json": savedAt(16, "dark"), "/s/six.json": savedAt(6, "dark") });
	const page = new URL("/android.html", base);
	const cases: Array<[string, CpuWish, number, string | null]> = [
		["two", wish(null, null, 18), 2, null],
		["four", wish(null, null, 18), 4, null],
		["four", wish("4", "8", 18), 4, null],
		["four", wish("8", null, 18), 4, "?cpus=8: no 8-CPU snapshot to restore, so 4 CPUs"],
		["four", wish("8", null, 2), 4, "?cpus=8: no 8-CPU snapshot to restore, so 4 CPUs"],
		["four", wish("16", null, 18), 4, "?cpus=16: this page offers at most 8 CPUs; no 8-CPU snapshot to restore, so 4 CPUs"],
		["four", wish("abc", null, 18), 4, "?cpus=abc: this page runs 2, 4 or 8 CPUs, so 4 CPUs"],
		["eight", wish(null, null, 18), 8, null],
		["eight", wish(null, null, 6), 8, null],
		["eight", wish(null, "4", 18), 8, "the stored choice \"4\": no 4-CPU snapshot to restore, so 8 CPUs"],
		["eight", wish("16", null, 18), 8, "?cpus=16: this page offers at most 8 CPUs, so 8 CPUs"],
	];
	for (const [file, w, cpus, why] of cases) {
		const r = await restoreManifest(new URL(`/s/${file}.json`, base), page, DARK, { cpus: w });
		assert.deepEqual(r.cpus, { cpus, why, offered: [cpus] }, `${file}: ${JSON.stringify(w)}`);
		assert.equal(r.set, undefined);
	}
	for (const [file, n] of [["sixteen", 16], ["six", 6]] as const)
		await assert.rejects(restoreManifest(new URL(`/s/${file}.json`, base), page, DARK),
			(e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === `the snapshot's manifest says ${n} CPUs: this page runs 2, 4 or 8 CPUs`, file);
});

test("a manifest of another format is refused for its format before its CPU count, plain or a set's entry", async (t) => {
	const base = await serve(t, {
		"/s/other.json": JSON.stringify({ hello: "world" }), "/s/set.json": set2Of({ 4: { dark: "other.json" } }),
	});
	const page = new URL("/android.html", base);
	const format = "the manifest's format is undefined, not \"unkernel-android-snapshot 1\": this page restores only its own Save's";
	await assert.rejects(restoreManifest(new URL("/s/other.json", base), page, DARK), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === format);
	await assert.rejects(restoreManifest(new URL("/s/set.json", base), page, DARK),
		(e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === `the snapshot set's 4-CPU dark entry /s/other.json: ${format}`);
});

test("shaMismatch: a download whose SHA-256 is not the one it was checked against", async () => {
	const bytes = new TextEncoder().encode("a data disk");
	const got = await sha256Hex(bytes);
	assert.equal(got, createHash("sha256").update(bytes).digest("hex"));
	const url = new URL("http://127.0.0.1:8080/s/data.kwsparse.gz");
	assert.equal(shaMismatch("data disk", url, got, got), null);
	const e = shaMismatch("data disk", url, got, "0".repeat(64));
	assert.ok(e instanceof NotRestored && e.kind === "manifest");
	assert.equal(e.message, `the data disk (/s/data.kwsparse.gz) has sha256 ${got.slice(0, 12)}…, the manifest says 000000000000…`);
});

test("notRestored: a renderer's refusal and a failed allocation boot fresh; the page's own refusals pass through", () => {
	const flip = notRestored(new GpuRestoreError("a malformed KWGPU1 blob: a content whose bytes do not match its hash (-22 EINVAL)"));
	assert.equal(flip.kind, "gpu-restore");
	assert.equal(flip.message, "the renderer here refused the snapshot's GPU state (a malformed KWGPU1 blob: a content whose bytes do not match its hash (-22 EINVAL))");
	assert.equal(notRestored(new RangeError("Array buffer allocation failed")).kind, "allocation");
	assert.equal(notRestored(new BootError("memory", "could not allocate 2048 MiB")).kind, "allocation");
	const other = new NotRestored("mismatch", "the snapshot is of kernel build #1, this page serves #2");
	assert.equal(notRestored(other), other, "the page's own refusal");
});

test("restoreTwice: a failure that may pass is tried once more, after a pause when a kernel worker started", async () => {
	const waits: number[] = [], agains: string[] = [], said: Array<[string, number]> = [];
	let started = 0;
	const o = (pauseMs = 500) => ({
		started: () => started, pauseMs, wait: async (ms: number) => void waits.push(ms),
		again: (why: NotRestored, pause: number) => (said.push([why.kind, pause]), `again: ${why.message}`),
	});
	// The first try fails in the kernel worker (allocation), the second restores.
	let n = 0;
	const twice = await restoreTwice(async (again) => {
		agains.push(again);
		if (n++ === 0) {
			started++;
			throw new RangeError("Array buffer allocation failed");
		}
		return "vm";
	}, o());
	assert.deepEqual(twice, { tries: 2, vm: "vm" });
	assert.deepEqual(agains, ["", "again: this browser could not allocate the machine's memory (Array buffer allocation failed)"]);
	assert.deepEqual(said, [["allocation", 500]]);
	assert.deepEqual(waits, [500]);
	// A failure before any worker started: tried again at once; the second failure is the answer.
	said.length = waits.length = 0;
	const failed = await restoreTwice(async () => { throw new Error("HTTP 503"); }, o());
	assert.equal(failed.tries, 2);
	assert.ok("why" in failed && failed.why.kind === "failed" && failed.why.message === "the restore failed (HTTP 503)");
	assert.deepEqual(said, [["failed", 0]]);
	assert.deepEqual(waits, [], "no pause");
	// A refusal answers the same again: one try.
	said.length = 0;
	const refused = await restoreTwice(async () => { throw new NotRestored("mismatch", "another build"); }, o());
	assert.equal(refused.tries, 1);
	assert.ok("why" in refused && refused.why.kind === "mismatch");
	assert.deepEqual(said, []);
	assert.deepEqual(await restoreTwice(async () => 7, o()), { tries: 1, vm: 7 });
});

test("savedSnapshotMismatch: a saved phone's snapshot of another kernel build, CPU count or network than its manifest and this page", () => {
	const m = saveManifest({ cpus: 4 });
	const fp = (id: string) => `Linux version 6.12.0-kw (kw@build) (clang) #${id} SMP PREEMPT Tue Dec  9 10:00:00 UTC 2026`;
	const snap = (o: { id?: string; cpus?: number; net?: boolean } = {}) => ({ fingerprint: fp(o.id ?? "6d76af28e3c0"), cpus: o.cpus ?? 4, devices: o.net === false ? {} : { network: {} } });
	assert.equal(savedSnapshotMismatch(m, snap(), true), null);
	const kinds = [savedSnapshotMismatch(m, snap({ id: "0123abcd" }), true), savedSnapshotMismatch(m, snap({ cpus: 8 }), true), savedSnapshotMismatch(m, snap(), false), savedSnapshotMismatch(m, snap({ net: false }), true)];
	for (const e of kinds) assert.ok(e instanceof NotRestored && e.kind === "mismatch", String(e));
	assert.equal(kinds[0]!.message, "the saved phone's snapshot is of kernel build #0123abcd, its manifest says #6d76af28e3c0");
	assert.equal(kinds[1]!.message, "the saved phone's snapshot has 8 CPUs, its manifest says 4");
});

test("savedCpus: a saved phone runs on its own count, and the selector offers a fresh boot's counts beside it", () => {
	assert.deepEqual(savedCpus(saveManifest({ cpus: 8 }), [4], 4), { cpus: 8, why: "This phone was saved with 8 CPUs. This computer has 4 cores, so it runs slower.", offered: [4, 8] });
	assert.deepEqual(savedCpus(saveManifest({ cpus: 4 }), [4, 8], 18), { cpus: 4, why: null, offered: [4, 8] });
	assert.deepEqual(savedCpus(saveManifest({ cpus: 8 }), [4, 8], undefined), { cpus: 8, why: null, offered: [4, 8] });
	assert.deepEqual(savedCpus(saveManifest({ cpus: 2 }), [4], 8), { cpus: 2, why: null, offered: [2, 4] });
	assert.throws(() => savedCpus(saveManifest({ cpus: 6 }), [4], 8), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && e.message === "the saved phone has 6 CPUs: this page runs 2, 4 or 8 CPUs");
});

test("notRestored: every other failure of a restore boots fresh too, with its first line as the reason", () => {
	const cases: Array<[unknown, string]> = [
		[new Error("/s/home.kwsnap.gz: HTTP 404"), "/s/home.kwsnap.gz: HTTP 404"],
		[new TypeError("Failed to fetch"), "Failed to fetch"],
		[new TypeError("The compressed data was not valid: incorrect header check"), "The compressed data was not valid: incorrect header check"],
		[new Error("snapshot: the stream ended inside a chunk"), "snapshot: the stream ended inside a chunk"],
		[new Error("snapshot: the snapshot has 4 CPUs, this machine has 2"), "snapshot: the snapshot has 4 CPUs, this machine has 2"],
		[new DOMException("The quota has been exceeded.", "QuotaExceededError"), "The quota has been exceeded."],
		[new Error("snapshot: the snapshot has no network device, but this machine is given one\n    at Kernel.boot (kernel.ts:1:1)"), "snapshot: the snapshot has no network device, but this machine is given one"],
		["a thrown string", "a thrown string"],
	];
	for (const [e, why] of cases) {
		const r = notRestored(e);
		assert.ok(r instanceof NotRestored, String(e));
		assert.equal(r.kind, "failed");
		assert.equal(r.message, `the restore failed (${why})`);
		assert.equal(r.cause, e);
	}
});

test("retriesOf: a restore that failed for memory the browser could not allocate, or any other failure, is tried once more; the other kinds boot fresh at once", () => {
	assert.deepEqual(KINDS.filter((kind) => retriesOf(new NotRestored(kind, "why"))), ["allocation", "failed"]);
	assert.equal(retriesOf(notRestored(new RangeError("Array buffer allocation failed"))), true, "the snapshot's memory, refused while it decodes");
	assert.equal(retriesOf(notRestored(new BootError("memory", "could not allocate 2048 MiB"))), true, "the kernel worker's memory");
	assert.equal(retriesOf(notRestored(new TypeError("Failed to fetch"))), true, "the snapshot's or the data disk's download cut short");
	assert.equal(retriesOf(notRestored(new GpuRestoreError("the snapshot's build id is not this renderer's (-116 ESTALE)"))), false,
		"a renderer that refused the snapshot's GPU state refuses it again");
});

test("a restore's file that is not there (HTTP 4xx) is not tried again, and a failed data disk stops the snapshot's download", async (t) => {
	// The snapshot: 20 MiB in 64 KiB pieces, 20 ms apart (about 6 s), unless its connection closes first.
	const piece = new Uint8Array(64 << 10), total = 320;
	let sent = 0, closed = false;
	const server: Server = createServer((req, res) => {
		if (req.url === "/s/home.kwsnap.gz") {
			res.writeHead(200, { "content-length": String(piece.length * total) });
			const timer = setInterval(() => {
				if (sent >= total) return void (clearInterval(timer), res.end());
				sent++;
				res.write(piece);
			}, 20);
			res.on("close", () => {
				closed = true;
				clearInterval(timer);
			});
			return;
		}
		const status = ({ "/s/data.kwsparse.gz": 404, "/s/gone": 410, "/s/busy": 503, "/s/slow": 429 } as Record<string, number>)[req.url ?? ""] ?? 404;
		setTimeout(() => res.writeHead(status).end(), 30);
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	t.after(() => server.close());
	const at = (p: string) => new URL(p, `http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
	const kindOf = (p: string, what = "data disk") => fetchOk(at(p), what).then(() => "ok", (e: unknown) => notRestored(e).kind);
	assert.equal(await kindOf("/s/data.kwsparse.gz"), "manifest", "404: the file is not there");
	assert.equal(await kindOf("/s/gone"), "manifest");
	assert.equal(retriesOf(notRestored(await fetchOk(at("/s/data.kwsparse.gz"), "data disk").catch((e: unknown) => e))), false, "not tried again");
	assert.equal(await kindOf("/s/busy"), "failed", "a 5xx may pass on the second try");
	assert.equal(await kindOf("/s/slow"), "failed", "429 too");
	assert.equal(await kindOf("/s/data.kwsparse.gz", ""), "failed", "a file no manifest names (the page's own kernel) stays an Error");
	await assert.rejects(fetchOk(at("/s/data.kwsparse.gz"), "data disk"), /^NotRestored: the manifest's data disk \/s\/data\.kwsparse\.gz: HTTP 404$/);

	// The data disk 404s 30 ms in: the snapshot's download stops, everything settles, and the data disk's refusal is the reason.
	const t0 = performance.now();
	let snapshotEnd: unknown;
	const data = fetchOk(at("/s/data.kwsparse.gz"), "data disk");
	const restore = alongside([Promise.resolve(new Uint8Array(1)), data], async (signal) => {
		const r = await fetchOk(at("/s/home.kwsnap.gz"), "snapshot", signal);
		try {
			return await r.arrayBuffer();
		} catch (e) {
			snapshotEnd = e;
			throw e;
		}
	});
	let why: unknown;
	await assert.rejects(restore, (e: unknown) => {
		why = e;
		return e instanceof NotRestored && e.kind === "manifest" && /data disk .* HTTP 404/.test(e.message);
	});
	assert.equal(snapshotEnd, why, "the snapshot's body read was aborted, with the data disk's refusal as its reason");
	assert.ok(performance.now() - t0 < 2000, `settled in ${Math.round(performance.now() - t0)} ms, not after the whole snapshot`);
	await new Promise((r) => setTimeout(r, 100));
	assert.ok(closed && sent < total / 4, `the server sent ${sent} of ${total} pieces before the connection closed`);

	// Nothing fails: main's value, once the others have settled.
	let othersDone = false;
	const other = new Promise((r) => setTimeout(r, 50)).then(() => { othersDone = true; });
	assert.equal(await alongside([other], async () => "snapshot"), "snapshot");
	assert.equal(othersDone, true);
});

test("saveRefusalText: a save refused because Android did not go quiet says what to close, in plain words", () => {
	const quiet = "android did not quieten for a snapshot: the renderer and the scanout did not go idle for 500 ms within 8000 ms";
	assert.equal(SAVE_NOT_QUIET, "Android is still drawing (a blinking cursor or a playing video). Close the keyboard or pause the video, then press Save my phone again.");
	assert.equal(saveRefusalText(quiet), SAVE_NOT_QUIET);
	assert.equal(saveRefusalText(`${quiet}; and the undo failed: no answer`), `${SAVE_NOT_QUIET}; and the undo failed: no answer`);
});

test("saveRefusalText: a save refused for a YV12 resource (format 163: a video open) says so in plain words; any other refusal as it is", () => {
	const video = "a video is open: close it, then save";
	const yv12 = "gpu save: resource 257 is in PIPE_FORMAT_Y8_V8_U8_420_UNORM (163), which the profile does not read back: not saved approximately (-95 ENOTSUP)";
	assert.equal(saveRefusalText(yv12), video);
	assert.equal(saveRefusalText(`${yv12}; and its wake failed: no answer`), `${video}; and its wake failed: no answer`, "what the page adds stays");
	assert.equal(saveRefusalText(`gpu save: GL error 0x502 before the host's work, from vrend's query checks or earlier work (cleared, not charged to a client); ${yv12.slice("gpu save: ".length)}`),
		video, "an earlier module line of the same save");
	for (const other of [
		"gpu save: resource 21 is in PIPE_FORMAT_ETC2_RGB8 (269), which the profile does not read back: not saved approximately (-95 ENOTSUP)",
		"gpu save: a query result pending: context 3, query 6 (-16 EBUSY)",
		"the snapshot's SHA-256 could not be made (crypto.subtle.digest)",
	]) assert.equal(saveRefusalText(other), other);
});

test("nightOf: ?dark=1 or 0 picks Android's night mode, else this computer's colour scheme; with neither, Android keeps its own", () => {
	assert.deepEqual(nightOf(null, true), { mode: "yes", why: "this computer's dark mode" });
	assert.deepEqual(nightOf(null, false), { mode: "no", why: "this computer's light mode" });
	assert.deepEqual(nightOf("1", false), { mode: "yes", why: "?dark=1" });
	assert.deepEqual(nightOf("0", true), { mode: "no", why: "?dark=0" });
	assert.equal(nightOf(null, undefined), null, "no matchMedia: the image's own look (dark on a fresh data disk)");
	for (const p of ["", "yes", "2"]) assert.deepEqual(nightOf(p, true), { mode: "yes", why: "this computer's dark mode" }, `?dark=${p} is no choice`);
});

test("nightOf: a look the visitor chose for the page (Dark or Light, not Auto) is the reason, not this computer's mode; ?dark= still wins", () => {
	assert.deepEqual(nightOf(null, true, true), { mode: "yes", why: "the page's Theme" });
	assert.deepEqual(nightOf(null, false, true), { mode: "no", why: "the page's Theme" });
	assert.deepEqual(nightOf("1", false, true), { mode: "yes", why: "?dark=1" });
	assert.deepEqual(nightOf("0", true, true), { mode: "no", why: "?dark=0" });
	assert.deepEqual(nightOf(null, true, false), { mode: "yes", why: "this computer's dark mode" }, "Auto");
});

test("setNight: cmd uimode night yes|no through the exec path; a refusal or a mute guest says why", async () => {
	const ok = fakeVm(() => ({ stdout: "Night mode: yes\n" }));
	assert.equal(await setNight(ok.vm, "yes", 200), "");
	assert.deepEqual(ok.calls.map((c) => [c.file, ...c.args]), [["cmd", "uimode", "night", "yes"]]);
	assert.equal(await setNight(fakeVm(() => ({ exitCode: 255, stderr: "cmd: Can't find service: uimode\n" })).vm, "no", 200), "Android's night mode was not set (cmd: Can't find service: uimode)");
	assert.equal(await setNight(fakeVm(() => ({ stdout: "Night mode: auto\n" })).vm, "no", 200), "Android's night mode was not set (Night mode: auto)");
	const mute = fakeVm(() => undefined);
	assert.equal(await setNight(mute.vm, "no", 50), "Android's night mode was not set: no answer within 0.05 s");
	assert.equal(mute.calls[0]!.signal?.aborted, true);
});

/** A night mode command that ends when the test says: `cmds` in the order sent, each with its end. */
function nightSends() {
	const cmds: Array<{ mode: string; end: (why: string) => void; ended: boolean }> = [];
	let running = 0, most = 0;
	const send = (mode: string) => new Promise<string>((resolve) => {
		most = Math.max(most, ++running);
		const c = { mode, ended: false, end: (why: string) => { c.ended = true; running--; resolve(why); } };
		cmds.push(c);
	});
	return { send, cmds, most: () => most };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

test("NightMode: quick changes of the colour scheme run one command after another, in the order asked, and Android ends in the last", async () => {
	const { send, cmds, most } = nightSends();
	const night = new NightMode(send);
	const asked = [night.ask(DARK), night.ask(LIGHT), night.ask(DARK)];
	assert.deepEqual(asked.map((a) => a.kind), ["sent", "sent", "sent"]);
	assert.equal(night.android, "yes", "the page's view: the mode asked for last");
	await tick();
	assert.deepEqual(cmds.map((c) => c.mode), ["yes"], "the second waits for the first");
	for (let i = 0; i < 3; i++) {
		cmds[i]!.end("");
		await tick();
		await tick();
	}
	assert.deepEqual(cmds.map((c) => c.mode), ["yes", "no", "yes"]);
	assert.equal(most(), 1, "never two at once");
	assert.deepEqual(asked.map((a) => a.kind === "sent" && a.latest()), [false, false, true], "only the last one's line is the page's");
	assert.equal(night.android, "yes");
});

test("NightMode: a kept wish does not hide an older command's failure, and a failed last command leaves the mode not known", async () => {
	const { send, cmds } = nightSends();
	const night = new NightMode(send);
	const first = night.ask(LIGHT);
	assert.equal(night.ask(LIGHT).kind, "kept", "Android is asked for no already");
	await tick();
	cmds[0]!.end("Android's night mode was not set (Night mode: auto)");
	assert.equal(first.kind === "sent" && await first.done, "Android's night mode was not set (Night mode: auto)");
	assert.equal(first.kind === "sent" && first.latest(), true, "the failure is still the latest command's: its line is shown");
	assert.equal(night.android, null);
	const thrown = new NightMode(() => Promise.reject(new Error("the machine has ended")));
	const a = thrown.ask(DARK);
	assert.equal(a.kind === "sent" && await a.done, "Android's night mode was not set: the machine has ended");
	assert.equal(thrown.android, null);
	assert.equal(night.ask(null).kind, "none", "no colour scheme: Android keeps its own");
});

test("NightMode: a Save waits for every command asked for, and a change during it waits for its end", async () => {
	const { send, cmds } = nightSends();
	const night = new NightMode(send);
	night.ask(DARK);
	night.ask(LIGHT);
	let held = false;
	const hold = night.hold().then(() => { held = true; });
	assert.equal(night.ask(DARK).kind, "held", "the save reads the look: no change now");
	await tick();
	cmds[0]!.end("");
	await tick();
	await tick();
	assert.equal(held, false, "the second command still runs");
	cmds[1]!.end("");
	await hold;
	assert.equal(held, true);
	assert.equal(night.android, "no", "the held change was not sent");
	assert.equal(night.release(), true, "a refused save: the change that waited is asked for now");
	assert.equal(night.ask(DARK).kind, "sent");
	const again = night.hold();
	await tick();
	cmds[2]!.end("");
	await again;
	assert.equal(night.release(), false, "nothing waited");
});

test("NightMode.saveWaits: a Save waits until the look service has a look in place, and the look of the night mode the page asked for", () => {
	const night = new NightMode(() => Promise.resolve(""));
	assert.equal(night.saveWaits(), "the image's look service has reported no look yet");
	night.look = { look: "dark", applied: true };
	assert.equal(night.saveWaits(), "", "no night mode asked for: the look in place");
	night.ask(LIGHT);
	assert.equal(night.saveWaits(), "Android's night mode is no, and the image's look service has not applied the light look yet");
	night.look = { look: "light", applied: false };
	assert.equal(night.saveWaits(), "the image's look service is applying the light look");
	night.look = { look: "light", applied: true };
	assert.equal(night.saveWaits(), "");
	assert.equal(new NightMode(() => Promise.resolve(""), "yes").saveWaits(), "the image's look service has reported no look yet", "after a restore: no line yet");
});

test("NightMode: a dark theme switched inside Android: once the look service has it in place, a Save no longer waits, and the page's light theme is sent again", async () => {
	const { send, cmds } = nightSends();
	// A light phone restored (its manifest's scheme), the light look in place.
	const night = new NightMode(send, "no");
	night.seen({ look: "light", applied: true });
	assert.equal(night.saveWaits(), "");
	// Quick settings' dark theme: the look service's next check begins the dark look, then has it in place.
	night.seen({ look: "dark", applied: false, begin: true });
	assert.equal(night.saveWaits(), "the image's look service is applying the dark look", "never a half-applied look");
	night.seen({ look: "dark", applied: true });
	assert.equal(night.saveWaits(), "", "the dark look is Android's own mode now");
	assert.equal(night.android, "yes");
	// The page's light theme asked again: Android is dark now, so the command goes.
	assert.equal(night.ask(LIGHT).kind, "sent");
	await tick();
	assert.deepEqual(cmds.map((c) => c.mode), ["no"]);
});

test("NightMode: a look switch that began before the page's last ask, or while it ran, does not stand for Android's mode", async () => {
	const { send, cmds } = nightSends();
	// The page asked dark; the look service begins it; the page asks light before the dark look is in place.
	const night = new NightMode(send, "no");
	night.seen({ look: "light", applied: true });
	night.ask(DARK);
	await tick();
	cmds[0]!.end("");
	await tick();
	night.seen({ look: "dark", applied: false, begin: true });
	night.ask(LIGHT);
	await tick();
	cmds[1]!.end("");
	await tick();
	night.seen({ look: "dark", applied: true });
	assert.equal(night.android, "no", "the dark switch was the page's older ask");
	assert.equal(night.saveWaits(), "Android's night mode is no, and the image's look service has not applied the light look yet");
	night.seen({ look: "light", applied: false, begin: true });
	night.seen({ look: "light", applied: true });
	assert.equal(night.saveWaits(), "");
	// A switch that begins while the page's command runs: it may have read the mode before the command.
	night.ask(DARK);
	await tick();
	night.seen({ look: "light", applied: false, begin: true });
	cmds[2]!.end("");
	await tick();
	night.seen({ look: "light", applied: true });
	assert.equal(night.android, "yes", "the page's ask stands");
});

test("NightMode: after a switch taken from a late line (a quick dark, light), the page's next ask is sent even if it seems Android's", async () => {
	const { send, cmds } = nightSends();
	const night = new NightMode(send, "no");
	night.seen({ look: "light", applied: true });
	night.ask(DARK);
	night.ask(LIGHT);
	await tick();
	cmds[0]!.end("");
	await tick();
	cmds[1]!.end("");
	await tick();
	// The look service read "yes" between the two commands; its begin line reaches the page only after the second ended.
	night.seen({ look: "dark", applied: false, begin: true });
	night.seen({ look: "dark", applied: true });
	assert.equal(night.android, "yes", "taken as Android's own, though Android is light again");
	const third = night.ask(DARK);
	assert.equal(third.kind, "sent", "a third press to dark is not dropped");
	await tick();
	assert.deepEqual(cmds.map((c) => c.mode), ["yes", "no", "yes"]);
	assert.equal(night.ask(DARK).kind, "kept", "the page's own ask stands again");
});

test("NightMode: an ask while Android switches itself is sent, and the page's wish stands over that switch", async () => {
	const { send, cmds } = nightSends();
	const night = new NightMode(send, "no");
	night.seen({ look: "light", applied: true });
	// Quick settings' dark theme begins; the page's Theme goes from Auto to Light, the look shown now.
	night.seen({ look: "dark", applied: false, begin: true });
	assert.equal(night.ask(LIGHT).kind, "sent", "not compared with the mode Android is leaving");
	night.seen({ look: "dark", applied: true });
	assert.equal(night.android, "no", "the page's newer wish, not Android's switch");
	await tick();
	assert.deepEqual(cmds.map((c) => c.mode), ["no"]);
	assert.equal(night.saveWaits(), "Android's night mode is no, and the image's look service has not applied the light look yet");
});

test("NightMode: a fresh boot's first-look lines are not a switch of Android's own: the page's ask stands", async () => {
	const { send, cmds } = nightSends();
	// A fresh boot: the mode not known; the first look (light) begins; the page's Theme is Dark at boot completed.
	const night = new NightMode(send, null);
	night.seen(lookLine("[   17.6] kwlook: light, the first look")!);
	assert.equal(night.ask(DARK).kind, "sent");
	await tick();
	cmds[0]!.end("");
	await tick();
	// The first look's settings and set-in lines come after the command ended.
	night.seen(lookLine("[   56.19] kwlook: light: its settings at 2.1 s, its icons at 4.0 s")!);
	night.seen(lookLine("[   56.23] kwlook: light set in 38 s")!);
	assert.equal(night.android, "yes", "the page's ask, not the first look");
	assert.equal(night.saveWaits(), "Android's night mode is yes, and the image's look service has not applied the dark look yet");
	// kwlook's loop then begins the dark look: the page's own switch, in place at its set-in line.
	night.seen(lookLine("[   58.0] kwlook: dark")!);
	night.seen(lookLine("[   69.0] kwlook: dark set in 11 s")!);
	assert.equal(night.android, "yes");
	assert.equal(night.saveWaits(), "");
});

test("the android page hands every look-service line to NightMode.seen", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.match(src, /const seen = lookLine\(l\);\n\tif \(seen\) \{\n\t\tnight\.seen\(seen\);/);
	assert.doesNotMatch(src, /night\.look = seen/);
});

test("lookLine: the look service's console lines, a look in place or not yet (begin: a switch's bare first line); any other line is none", () => {
	const cases: Array<[string, ReturnType<typeof lookLine>]> = [
		["[   61.310374] unkwatch: look dark", { look: "dark", applied: true }],
		["[   61.570012] kwlook: light", { look: "light", applied: false, begin: true }],
		["kwlook: dark", { look: "dark", applied: false, begin: true }],
		["[   74.802201] kwlook: light set in 13 s\r", { look: "light", applied: true }],
		["kwlook: dark set in 9 s", { look: "dark", applied: true }],
		["kwlook: light, the first look", { look: "light", applied: false }],
		["kwlook: light: the wallpaper was not set (failed), again in 30 s", { look: "light", applied: false }],
		["[   82.9] kwlook: SystemUI restarted for the lock screen's date", null],
		["kwlook: settings put secure x: Error: no provider", null],
		["unkwatch: home screen", null],
		["kwlook: lightish", null],
	];
	for (const [line, want] of cases) assert.deepEqual(lookLine(line), want, line);
});

test("schemeRefusal: a Save names the look of the night mode only once the look service has it in place", () => {
	assert.equal(schemeRefusal({ scheme: "light" }, { look: "light", applied: true }), "");
	assert.equal(schemeRefusal({ scheme: "dark" }, { look: "dark", applied: true }), "");
	assert.equal(schemeRefusal({ scheme: "light" }, { look: "dark", applied: true }),
		"Android's night mode is no, but the image's look service reported the dark look in place: save once it reports the light look in place (the status line look applied)");
	assert.equal(schemeRefusal({ scheme: "light" }, { look: "light", applied: false }),
		"Android's night mode is no, but the image's look service is applying the light look: save once it reports the light look in place (the status line look applied)");
	assert.equal(schemeRefusal({ scheme: "dark" }, null),
		"Android's night mode is yes, but the image's look service has reported no look yet: save once it reports the dark look in place (the status line look applied)");
	assert.equal(schemeRefusal({ scheme: null }, null), "", "a night mode that names no look: the manifest names none");
});

test("saveGpuSnapshot: a Save before the look service has put the night mode's look in place is refused before the quiet; after it, the save goes on", async () => {
	/** A GPU snapshot session whose night mode is no; vm.snapshot (after the quiet) refuses, so the test ends there. */
	const session = () => {
		const f = fakeVm((cmd) => (cmd === "cmd uimode night" ? { stdout: "Night mode: no\n" } : {}), { commands: () => 0, seq: () => 1 });
		const vm = f.vm as unknown as WorkerKernel & { snapshot: () => Promise<never> };
		(vm.gl!.gpu as unknown as { snapshots: boolean }).snapshots = true;
		let snapshots = 0;
		vm.snapshot = () => { snapshots++; return Promise.reject(new Error("snapshot: no snapshot in this test")); };
		return { vm, calls: f.calls, snapshots: () => snapshots };
	};
	/** The save's context; `woke` counts its look service wakes (wakeLook). */
	let woke = 0;
	const ctx = (look: ReturnType<typeof lookLine>) => {
		const s = served();
		return { kernel: { file: "unkernel.wasm", ...s.kernel }, distro: { file: "android.erofs", ...s.distro }, gl: s.gl, screen: { width: 720, height: 1280, dpi: 320 }, homeMs: 52000, look: () => look, stage: () => {},
			wakeLook: async () => void woke++ };
	};
	const gpu = { renderer: "", guestGles: "", profile: 1 as const };
	// The light visitor's fresh boot between the night mode no and the look service's light look: the dark look in place.
	const early = session();
	await assert.rejects(saveGpuSnapshot(early.vm, gpu, ctx({ look: "dark", applied: true })),
		/^Error: Android's night mode is no, but the image's look service reported the dark look in place: save once it reports the light look in place/);
	assert.deepEqual(early.calls.map((c) => c.cmd), ["cmd uimode night"], "no quiet, no wake: the guest goes on");
	assert.equal(early.snapshots(), 0);
	assert.equal(woke, 1, "the read disagrees with the look reported: the look service is woken before the refusal");
	const applying = session();
	await assert.rejects(saveGpuSnapshot(applying.vm, gpu, ctx({ look: "light", applied: false })), /is applying the light look/);
	assert.equal(applying.snapshots(), 0);
	assert.equal(woke, 1, "the look service applies the look read already: no wake");
	// Once `kwlook: light set in N s` has come.
	const late = session();
	await assert.rejects(saveGpuSnapshot(late.vm, gpu, ctx({ look: "light", applied: true })), /^Error: no snapshot in this test$/);
	assert.equal(woke, 1, "no refusal, no wake");
	assert.equal(late.snapshots(), 1, "past the look's check and the quiet");
	assert.deepEqual(late.calls.map((c) => c.cmd), ["cmd uimode night", SCANOUT_WAKE], "the refused snapshot's undo: the scanout wake");
});

test("gpuGl: the module, a snapshot session unless snapshots is false, and no vtest forwarder (Android draws through virtio-gpu)", () => {
	const module = new URL("http://127.0.0.1/virgl.mjs");
	assert.deepEqual(gpuGl(module, true), { module, snapshots: true, forwarder: false });
	assert.deepEqual(gpuGl(module, false), { module, forwarder: false });
});

test("LINEAGE_CMDLINE: the virtio device words, the touchscreen, no screen copier and nothing of another image's", () => {
	assert.equal(LINEAGE_CMDLINE, "console=hvc0 rdinit=/init printk.devkmsg=on kwinput.touch=1 -- androidboot.hardware=virtio androidboot.selinux=permissive " +
		"androidboot.verifiedbootstate=orange androidboot.lcd_density=320 androidboot.hwui_renderer=skiagl androidboot.nobootanim=1");
	assert.doesNotMatch(LINEAGE_CMDLINE, /unk_fb_mode|redroid/);
	assert.ok(LINEAGE_CMDLINE.indexOf("kwinput.touch=1") < LINEAGE_CMDLINE.indexOf(" -- "), "a kernel parameter: before init's arguments");
});

test("lineageCmdline: the visitor's look as an init argument after LINEAGE_CMDLINE, none for a restore or no scheme", () => {
	const light = lineageCmdline(nightOf(null, false));
	assert.equal(light, `${LINEAGE_CMDLINE} androidboot.kw_look=light`);
	assert.equal(lineageCmdline(nightOf("1", false)), `${LINEAGE_CMDLINE} androidboot.kw_look=dark`);
	assert.equal(lineageCmdline(nightOf(null, undefined)), LINEAGE_CMDLINE);
	assert.equal(lineageCmdline(null), LINEAGE_CMDLINE);
	assert.ok(light.indexOf("androidboot.kw_look") > light.indexOf(" -- "), "after init's separator");
});

test("lineageCmdline: the screen's density replaces LINEAGE_CMDLINE's", () => {
	assert.match(lineageCmdline(null, 480), /androidboot\.lcd_density=480 /);
	assert.doesNotMatch(lineageCmdline(null, 640), /lcd_density=320/);
	assert.match(lineageCmdline(nightOf(null, false), 640), /lcd_density=640 .*kw_look=light$/);
});

test("paint(): drawFrame first each animation frame, forced until a present is drawn; true once per present drawn", () => {
	const ctx = {} as CanvasRenderingContext2D;
	const answers = [null, false, true, false, true, true, null];
	const forced: boolean[] = [];
	const gpu = {
		drawFrame(c: CanvasRenderingContext2D, force = false) {
			assert.equal(c, ctx);
			forced.push(force);
			return answers[forced.length - 1]!;
		},
	} as Pick<GpuRenderer, "drawFrame">;
	const draw = scanoutPainter(ctx);
	assert.deepEqual(answers.map(() => draw(gpu)), answers, "null while no 3D resource is on the scanout (kwfb's frames then)");
	assert.deepEqual(forced, [true, true, true, false, false, false, false]);
	assert.equal(draw(undefined), null, "no renderer: kwfb's frames");
});

test("gpuManifestPart: a snapshot's gpu part names the scanout display and the renderer this page serves", () => {
	const facts = { renderer: "ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Unspecified Version)", guestGles: "GLES: Mesa, virgl (WebGL2), OpenGL ES 3.0 Mesa 26.2.3", profile: 1 as const };
	const timings = { homeMs: 57200, saveMs: 14000 };
	const part = gpuManifestPart(facts, served().gl, timings);
	assert.deepEqual(part, { profile: 1, renderer: facts.renderer, guestGles: facts.guestGles, virgl: served().gl.virgl, glue: served().gl.glue, timings, display: "scanout" });
	assert.deepEqual(planOf({ ...snapshot(), gpu: part }, AT, PAGE, served(), true).m.gpu, part, "this page's own Save restores here");
});

test("screenCheck: a restored machine passes with no renderer errors and a new picture after the scanout wake; errors or no picture fail it", () => {
	assert.equal(SCREEN_CHECK_MS, 5000);
	const start = { errors: 0, pictures: 3 };
	assert.equal(screenCheck(start, { errors: 0, pictures: 4 }), "");
	assert.equal(screenCheck(start, { errors: 0, pictures: 30 }), "");
	assert.equal(screenCheck(start, { errors: 2, pictures: 12 }), "the renderer refused 2 of Android's GPU commands");
	assert.equal(screenCheck(start, { errors: 0, pictures: 3 }), "no new picture reached the page within 5 s of the scanout wake");
	assert.equal(screenCheck(start, { errors: 1, pictures: 3 }), "the renderer refused 1 of Android's GPU commands; no new picture reached the page within 5 s of the scanout wake");
	assert.equal(screenCheck({ errors: undefined, pictures: 0 }, { errors: undefined, pictures: 3 }), "the renderer has no counters");
});

test("screenSample: the renderer's refused commands and its presents", () => {
	const vm = { gl: { stats: { gpu: { errors: 2, presents: 40 } } } } as unknown as WorkerKernel;
	assert.deepEqual(screenSample(vm), { errors: 2, pictures: 40 });
	assert.deepEqual(screenSample({ gl: undefined } as unknown as WorkerKernel), { errors: undefined, pictures: 0 });
});

test("visibleFor: the screen check's window is `ms` of a visible page, and it waits while the page is hidden", async () => {
	let t0 = performance.now();
	await visibleFor(80, () => false, 10);
	const plain = performance.now() - t0;
	assert.ok(plain >= 80 && plain < 400, `visible: ${plain} ms`);
	let looks = 0;
	t0 = performance.now();
	await visibleFor(80, () => ++looks <= 10, 10);
	const hidden = performance.now() - t0;
	assert.ok(hidden >= 175, `hidden at the first 10 looks: ${hidden} ms`);
});

test("screenFailStatus keeps what the status line said and adds the failed check", () => {
	const woke = "restored at 4.1 s (saved on ANGLE); the page draws the GPU's scanout, woken at 4.3 s; network renewed at 5.9 s";
	assert.equal(screenFailStatus(woke, "the renderer refused 1 of Android's GPU commands (10.2 s)"),
		`${woke}; and its screen failed the check after the resume: the renderer refused 1 of Android's GPU commands (10.2 s); the link below boots LineageOS fresh`);
});

test("sizeMismatch: an image served at another size than the page was built with is refused before a boot; no size to compare refuses nothing", () => {
	const url = new URL("http://127.0.0.1:8080/distros/android.erofs");
	assert.equal(sizeMismatch("image", url, 891351040, 891351040), null);
	assert.equal(sizeMismatch("image", url, null, 891351040), null);
	const e = sizeMismatch("image", url, 1048576, 891351040);
	assert.ok(e instanceof NotRestored && e.kind === "manifest");
	assert.equal(e.message, "the image (/distros/android.erofs) is 1048576 bytes, this page expects 891351040");
});

test("networkMismatch: a manifest without its device list is left to the check after the download", () => {
	const { devices: _, ...m } = snapshot();
	assert.equal(networkMismatch(m as Manifest, false), null);
	assert.equal(networkMismatch({ ...snapshot(), devices: "network" as unknown as string[] }, false), null);
	assert.equal(networkMismatch(snapshot(), true), null);
});

test("snapshotMismatch (after the download): a snapshot of another kernel or CPU count than its manifest says, or a network device against the page's, is refused and not tried again", () => {
	const m = snapshot();
	const snap = (fingerprint: string, network?: object, cpus = 4) => ({ fingerprint, cpus, devices: network ? { network } : {} });
	assert.equal(snapshotMismatch(m, snap(m.fingerprint, {}), true), null);
	assert.equal(snapshotMismatch(m, snap(m.fingerprint), false), null);
	const other = snapshotMismatch(m, snap("Linux version 7.3.4+ (unkernel@unkernel) #1", {}), true);
	assert.equal(other?.kind, "mismatch");
	assert.equal(other?.message, `the snapshot is of kernel Linux version 7.3.4+ (unkernel@unkernel) #1, the manifest says ${m.fingerprint}`);
	assert.equal(retriesOf(other!), false);
	// The machine restores on the snapshot's own CPUs: one of another count than its manifest is refused.
	const more = snapshotMismatch(m, snap(m.fingerprint, {}, 8), true);
	assert.equal(more?.kind, "mismatch");
	assert.equal(more?.message, "the snapshot has 8 CPUs, the manifest says 4");
	assert.equal(snapshotMismatch(m, { fingerprint: m.fingerprint, devices: { network: {} } }, true)?.message, "the snapshot has 1 CPU, the manifest says 4",
		"a snapshot from before SMP ones (no cpus) has one");
	assert.equal(snapshotMismatch({ ...m, cpus: 8 }, snap(m.fingerprint, {}, 8), true), null);
	assert.equal(snapshotMismatch(m, snap(m.fingerprint, {}), false)?.message, "the snapshot has a network device: restore it with ?wisp=URL (a Wisp server), not without a network");
	assert.equal(snapshotMismatch(m, snap(m.fingerprint), true)?.message, "the snapshot has no network device: restore it with ?wisp=0");
});

test("soundOf: a boot gets the page's sound card; a restore gets one only when its snapshot has one", () => {
	const out = { rate: 48000 };
	const withSound = { devices: { display: {}, sound: { state: { open: false, playing: false, format: null } } } };
	const without = { devices: { display: {}, network: {} } };
	assert.equal(soundOf(undefined, out), out, "a boot");
	assert.equal(soundOf(undefined, null), false, "a boot with ?sound=0");
	assert.equal(soundOf(withSound, out), out, "a snapshot saved with sound");
	assert.equal(soundOf(without, out), false, "a snapshot saved without sound: the SDK refuses a card it did not have");
	assert.equal(soundOf(withSound, null), true, "?sound=0 on a snapshot with a card: the card, its output dropped, so the restore is not refused");
	assert.equal(soundOf({ devices: { sound: undefined } }, out), false, "a kind saved as undefined is no device (snapshotDeviceMismatch)");
});

/**
 * A local server: path -> body, or a status for a path that fails (a 3xx redirects to /s/manifest.json; 0 drops the
 * connection, a network failure). Each request's path is added to `seen`.
 */
async function serve(t: { after(fn: () => void): void }, files: Record<string, string | number>, seen: string[] = []): Promise<URL> {
	const server: Server = createServer((req, res) => {
		seen.push(req.url ?? "");
		const f = files[req.url ?? ""];
		if (f === 0) req.socket.destroy();
		else if (typeof f === "string") res.writeHead(200).end(f);
		else if (f && f >= 300 && f < 400) res.writeHead(f, { location: "/s/manifest.json" }).end();
		else res.writeHead(f ?? 404).end();
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	t.after(() => server.close());
	return new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
}

/**
 * A fake machine: each exec() is answered by `answer` (or never, when it returns undefined); its calls are recorded
 * (a `sh -c` call by its script). With `gl`, a renderer whose command count is `commands()` and, with `seq`, a scanout
 * whose seq is `seq()` at each look.
 */
function fakeVm(answer: (cmd: string, n: number) => Partial<ExecResult> | undefined, gl?: { commands: () => number; seq?: () => number }) {
	const calls: Array<{ file: string; args: string[]; cmd: string; signal?: AbortSignal }> = [];
	const vm = {
		exec(file: string, args: string[], opts?: { signal?: AbortSignal }) {
			const cmd = file === "sh" ? args[1]! : [file, ...args].join(" ");
			calls.push({ file, args, cmd, signal: opts?.signal });
			const a = answer(cmd, calls.length);
			if (!a) return new Promise<never>((_, reject) => opts?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
			return Promise.resolve({ stdout: "", stderr: "", exitCode: 0, signal: null, ...a });
		},
		gl: gl ? {
			gpu: {
				stats: { get commands() { return gl.commands(); } },
				get scanout() { return gl.seq ? { resource: 9, x: 0, y: 0, width: 720, height: 1280, seq: gl.seq() } : null; },
			},
		} : undefined,
	};
	return { vm: vm as unknown as KernelHandle, calls };
}
const FAST = { idleMs: 60, waitMs: 400, wakeMs: 200 };

test("wakeAfterSnapshot (the undo of the quiet, and wakeAfterRestore's first part): SurfaceFlinger composites once; a failed or mute wake rejects", async () => {
	assert.equal(SCANOUT_WAKE, "service call SurfaceFlinger 1004");
	const { vm, calls } = fakeVm(() => ({ stdout: "Result: Parcel(NULL)\n" }));
	await wakeAfterSnapshot(vm, 200);
	assert.deepEqual(calls.map((c) => c.cmd), [SCANOUT_WAKE], "one guest command, the wake");
	await assert.rejects(wakeAfterSnapshot(fakeVm(() => ({ exitCode: 255, stderr: "service: Service SurfaceFlinger does not exist\n" })).vm, 200),
		/^Error: the scanout wake failed \(service: Service SurfaceFlinger does not exist\)$/);
	await assert.rejects(wakeAfterSnapshot(fakeVm(() => ({ exitCode: 1 })).vm, 200), /^Error: the scanout wake failed \(exit 1\)$/);
	const mute = fakeVm(() => undefined);
	await assert.rejects(wakeAfterSnapshot(mute.vm, 50), /^Error: the scanout wake did not run: no answer within 0\.05 s$/);
	assert.equal(mute.calls[0]!.signal?.aborted, true, "the guest command is killed at its limit");
});

/** wakeAfterRestore's limits, short: a wake's and the renewal's time, the wake's tries and the pause between them. */
const WAKE_FAST = { wakeMs: 200, renewMs: 200, tries: 3, pauseMs: 10 };

test("wakeAfterRestore: the wake is SurfaceFlinger's composite, then Android's network renewed (eth0 down and up); without a network, the wake only", async () => {
	assert.equal(NETWORK_RENEW, "(trap '' HUP; ip link set eth0 down; sleep 1; ip link set eth0 up) </dev/null & wait $!");
	const order: string[] = [];
	const on = fakeVm((cmd) => { order.push(cmd); return {}; });
	assert.deepEqual(await wakeAfterRestore(on.vm, true, (why) => order.push(`woke "${why}"`), WAKE_FAST), { wake: "", network: "" });
	assert.deepEqual(order, [SCANOUT_WAKE, 'woke ""', NETWORK_RENEW], "the wake, then the link bounce");
	const bare = fakeVm(() => ({}));
	assert.deepEqual(await wakeAfterRestore(bare.vm, false, () => {}, WAKE_FAST), { wake: "", network: "" });
	assert.deepEqual(bare.calls.map((c) => c.cmd), [SCANOUT_WAKE]);
});

test("wakeAfterRestore: the wake is tried up to three times, and the network is renewed once whether the wake ran or not; a failed or mute renewal says why", async () => {
	const whys: string[] = [];
	const once = fakeVm((cmd, n) => (cmd === SCANOUT_WAKE && n === 1 ? { exitCode: 1 } : {}));
	assert.deepEqual(await wakeAfterRestore(once.vm, true, (why) => whys.push(why), WAKE_FAST), { wake: "", network: "" });
	assert.deepEqual(once.calls.map((c) => c.cmd), [SCANOUT_WAKE, SCANOUT_WAKE, NETWORK_RENEW], "a wake that failed once, then ran");
	assert.deepEqual(whys, [""]);
	const failed = fakeVm((cmd) => (cmd === SCANOUT_WAKE ? { exitCode: 1 } : {}));
	assert.deepEqual(await wakeAfterRestore(failed.vm, true, (why) => whys.push(why), WAKE_FAST), { wake: "the scanout wake failed (exit 1)", network: "" });
	assert.deepEqual(failed.calls.map((c) => c.cmd), [SCANOUT_WAKE, SCANOUT_WAKE, SCANOUT_WAKE, NETWORK_RENEW], "three failed wakes, then the renewal");
	assert.equal(whys.at(-1), "the scanout wake failed (exit 1)", "woke hears why before the renewal");
	const muteWake = fakeVm((cmd) => (cmd === SCANOUT_WAKE ? undefined : {}));
	assert.deepEqual(await wakeAfterRestore(muteWake.vm, true, () => {}, { ...WAKE_FAST, wakeMs: 30 }),
		{ wake: "the scanout wake did not run: no answer within 0.03 s", network: "" });
	assert.equal(muteWake.calls.at(-1)!.cmd, NETWORK_RENEW);
	const refusedRenew = fakeVm((cmd) => (cmd === NETWORK_RENEW ? { exitCode: 2, stderr: "ip: SIOCSIFFLAGS: Operation not permitted\n" } : {}));
	assert.deepEqual(await wakeAfterRestore(refusedRenew.vm, true, () => {}, WAKE_FAST),
		{ wake: "", network: "Android's network was not renewed (ip: SIOCSIFFLAGS: Operation not permitted)" });
	const mute = fakeVm((cmd) => (cmd === NETWORK_RENEW ? undefined : {}));
	assert.deepEqual(await wakeAfterRestore(mute.vm, true, () => {}, { ...WAKE_FAST, renewMs: 50 }),
		{ wake: "", network: "Android's network renewal gave no answer: no answer within 0.05 s" });
	assert.equal(mute.calls[1]!.signal?.aborted, true, "the renewal's shell is killed at its limit (the bounce goes on: NETWORK_RENEW)");
});

test("NETWORK_RENEW in a shell: killed in its sleep as at execWithin's limit (SIGKILL to the shell, then a hangup of its process group), it still brings eth0 up", { skip: process.platform === "win32" }, async (t) => {
	const dir = mkdtempSync(path.join(tmpdir(), "renew-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const calls = path.join(dir, "ip.log");
	// A fake ip that notes its arguments; the shell is a session of its own, as kwtty starts a program.
	writeFileSync(path.join(dir, "ip"), `#!/bin/sh\necho "$*" >> '${calls}'\n`, { mode: 0o755 });
	const sh = spawn("/bin/sh", ["-c", NETWORK_RENEW], { detached: true, stdio: "ignore", env: { ...process.env, PATH: `${dir}:${process.env.PATH}` } });
	const seen = async (want: string) => {
		for (let t = 0; t < 5000; t += 20) {
			const got = (() => { try { return readFileSync(calls, "utf8"); } catch { return ""; } })();
			if (got === want) return got;
			await new Promise((r) => setTimeout(r, 20));
		}
		return readFileSync(calls, "utf8");
	};
	assert.equal(await seen("link set eth0 down\n"), "link set eth0 down\n", "eth0 down, then the sleep");
	process.kill(sh.pid!, "SIGKILL");
	process.kill(-sh.pid!, "SIGHUP");
	assert.equal(await seen("link set eth0 down\nlink set eth0 up\n"), "link set eth0 down\nlink set eth0 up\n");
});

test("quietForSnapshot: no guest command; it waits until the renderer ran no command and the scanout presented nothing for the idle time; its undo is the scanout wake", async () => {
	let looks = 0;
	// The scanout's seq changes at its first four looks, then holds still: with a look at the start and at least one at
	// each poll (50 ms or more apart), the last change comes at the second poll or later, so the quiet ends at least
	// 100 ms + the idle time after its start (with the commands alone, the idle time after it).
	const { vm, calls } = fakeVm(() => ({}), { commands: () => 7, seq: () => Math.min(++looks, 4) });
	const t0 = performance.now();
	const undo = await quietForSnapshot(vm, FAST);
	const ms = performance.now() - t0;
	assert.ok(ms >= 100 + FAST.idleMs, `the idle time counted from the last present: ${ms} ms`);
	assert.equal(calls.length, 0, "the quiet runs no guest command");
	await undo();
	assert.deepEqual(calls.map((c) => c.cmd), [SCANOUT_WAKE]);
	// Without a scanout (nothing on it yet) only the renderer's commands count.
	const bare = fakeVm(() => ({}), { commands: () => 7 });
	await quietForSnapshot(bare.vm, FAST);
	assert.equal(bare.calls.length, 0);
});

test("quietForSnapshot: a screen that does not hold still, or a renderer that never idles, rejects after the undo (the scanout wake)", async () => {
	let seq = 0;
	const moving = fakeVm(() => ({}), { commands: () => 7, seq: () => seq++ });
	await assert.rejects(quietForSnapshot(moving.vm, FAST),
		/^Error: android did not quieten for a snapshot: the renderer and the scanout did not go idle for 60 ms within 400 ms$/);
	assert.deepEqual(moving.calls.map((c) => c.cmd), [SCANOUT_WAKE], "the undo ran, and nothing else");
	let n = 0;
	const busy = fakeVm(() => ({}), { commands: () => n++, seq: () => 3 });
	await assert.rejects(quietForSnapshot(busy.vm, FAST), /the renderer and the scanout did not go idle for 60 ms within 400 ms$/);
	assert.deepEqual(busy.calls.map((c) => c.cmd), [SCANOUT_WAKE]);
	const mute = fakeVm(() => undefined, { commands: () => n++, seq: () => 3 });
	await assert.rejects(quietForSnapshot(mute.vm, FAST),
		/^Error: android did not quieten for a snapshot: the renderer and the scanout did not go idle for 60 ms within 400 ms; and the undo failed: the scanout wake did not run: no answer within 0\.2 s$/);
});

test("planOf: a manifest saved for another screen than this visit's is refused in plain words", () => {
	const m = { ...snapshot(), display: { width: 1440, height: 2560, dpi: 640 } } as Manifest;
	const screen = { width: 1080, height: 1920 };
	assert.throws(() => planOf(m, AT, PAGE, served(), true, screen), (e: unknown) => e instanceof NotRestored && e.kind === "manifest"
		&& /^this snapshot is for a 1440x2560 screen, and this visit is 1080x1920: choose that size, or use a snapshot of 1080x1920$/.test(e.message));
	assert.ok(planOf({ ...m, display: { width: 1080, height: 1920, dpi: 480 } } as Manifest, AT, PAGE, served(), true, screen));
	assert.ok(planOf(m, AT, PAGE, served(), true));   // no screen given: nothing to compare
	assert.ok(planOf(snapshot(), AT, PAGE, served(), true, screen));   // an older manifest names no display
});

// ---- the saved phone's manifest (format 2) ----

const saveRefused = (m: unknown, re: RegExp) => assert.throws(() => checkSaveManifest(m), (e: unknown) => e instanceof NotRestored && e.kind === "manifest" && re.test(e.message));
const clone = () => JSON.parse(JSON.stringify(saveManifest()));

test("checkSaveManifest accepts a valid manifest and ignores unknown fields", () => {
	assert.equal(SAVE_FORMAT, "unkernel-android-snapshot 2");
	const m = saveManifest();
	assert.deepEqual(checkSaveManifest(JSON.parse(JSON.stringify(m))), m);
	const extra = { ...clone(), later: 1, head: { ...clone().head, offset: 0 } };
	assert.equal(checkSaveManifest(extra).phoneId, "phone-1");
});

test("checkSaveManifest refuses a wrong format, a non-object and a format 1 manifest", () => {
	saveRefused({ ...clone(), format: "unkernel-android-snapshot 1" }, /format/);
	saveRefused(null, /not an object/);
	saveRefused("x", /not an object/);
});

test("checkSaveManifest refuses file names that are not plain", () => {
	for (const bad of ["../x", "/abs", ".hidden", "a b", "", "http://x/y"]) {
		const m = clone(); m.pieces[1].file = bad; saveRefused(m, /plain name/);
		const h = clone(); h.head.file = bad; saveRefused(h, /plain name/);
		const d = clone(); d.data.file = bad; saveRefused(d, /plain name/);
	}
});

test("checkSaveManifest refuses a missing SHA-256", () => {
	const p = clone(); delete p.pieces[0].sha256; saveRefused(p, /SHA-256/);
	const h = clone(); h.head.sha256 = "AB"; saveRefused(h, /SHA-256/);
	const d = clone(); delete d.data.sha256; saveRefused(d, /SHA-256/);
	const b = clone(); b.build.image = "x"; saveRefused(b, /SHA-256/);
});

test("checkSaveManifest refuses pieces out of order, overlapping, with a gap or past the memory", () => {
	const order = clone(); order.pieces.reverse(); saveRefused(order, /overlaps|gap/);
	const overlap = clone(); overlap.pieces[1].first = 500; saveRefused(overlap, /overlaps/);
	const gap = clone(); gap.pieces[1].first = 520; saveRefused(gap, /gap/);
	const past = clone(); past.pieces[1].end = 1025; saveRefused(past, /past the machine's memory/);
	const short = clone(); short.pieces[1].end = 1000; saveRefused(short, /end before/);
	const none = clone(); none.pieces = []; saveRefused(none, /no memory pieces/);
	const dup = clone(); dup.pieces[1].file = "p0.bin"; saveRefused(dup, /twice/);
});

test("checkSaveManifest refuses a piece over 256 MiB, a total over 4 GiB and wrong bytes", () => {
	const big = clone(); big.pieces[0].size = 256 * 1048576 + 1; big.bytes = 10 + big.pieces[0].size + 30 + 40; saveRefused(big, /over 256 MiB/);
	const wide = clone(); wide.pieces[0].end = 513; wide.pieces[1].first = 513; saveRefused(wide, /more than 512 chunks/);
	const raw = clone(); raw.pieces[0].rawSize = 512 * 65540 + 1; saveRefused(raw, /more records than/);
	const total = clone();
	total.memoryMiB = 33 * 32;
	total.pieces = Array.from({ length: 33 }, (_, i) => ({ file: `p${i}.bin`, size: 200 * 1048576, sha256: "c".repeat(64), first: i * 512, end: (i + 1) * 512, rawSize: 1 }));
	total.bytes = 10 + 40 + 33 * 200 * 1048576;
	saveRefused(total, /over 4 GiB/);
	const bytes = clone(); bytes.bytes = 99; saveRefused(bytes, /bytes/);
});

test("checkSaveManifest refuses a time that is not one (the cards and a file's name show it)", () => {
	const t = clone(); t.made = "yesterday"; saveRefused(t, /its time "yesterday" is not a time/);
});

test("checkSaveManifest caps the head: its raw size at 512 MiB, its size at 256 MiB", () => {
	const ok = clone(); ok.head.rawSize = 512 * 1048576; assert.equal(checkSaveManifest(ok).head.rawSize, 512 * 1048576);
	const raw = clone(); raw.head.rawSize = 512 * 1048576 + 1; saveRefused(raw, /its head unpacks to more than 512 MiB/);
	const big = clone(); big.head.size = 256 * 1048576 + 1; big.bytes = big.head.size + 20 + 30 + 40; saveRefused(big, /its head is over 256 MiB/);
});

test("checkSaveManifest refuses a data disk that is not GPU_DATA and a gpu part that is not profile 1 / scanout", () => {
	const d = clone(); d.data.name = "persistent"; saveRefused(d, /data disk/);
	const v = clone(); v.data.version = "gpu2"; saveRefused(v, /data disk/);
	const p = clone(); p.gpu.profile = 2; saveRefused(p, /gpu part/);
	const s = clone(); s.gpu.display = "readback"; saveRefused(s, /gpu part/);
});

test("checkSaveManifest caps a loaded file's machine: its memory at the page's, its screen and its density", () => {
	const mem = clone(); mem.memoryMiB = 4096; saveRefused(mem, /^the saved phone's manifest is refused: its machine has 4096 MiB of memory, more than this page's 2048$/);
	for (const [w, h] of [[10000, 1920], [1080, 8193], [0, 1920]]) { const d = clone(); d.display = { width: w, height: h }; saveRefused(d, /no display size/); }
	for (const dpi of [100, 961, 480.5, "480"]) { const d = clone(); d.display.dpi = dpi; saveRefused(d, /its screen's density .* is not one from 120 to 960/); }
	for (const dpi of [120, 480, 640, 960]) { const d = clone(); d.display.dpi = dpi; assert.equal(checkSaveManifest(d).display.dpi, dpi); }
	const none = clone(); delete none.display.dpi; assert.equal(checkSaveManifest(none).display.dpi, undefined);
	// A loaded file's memory must be the page's own (fits, a continue): anything else is refused there.
	assert.equal(memoryRefusal({ memoryMiB: 2048 }), null);
	for (const mib of [64, 1024, 4096]) {
		const e = memoryRefusal({ memoryMiB: mib });
		assert.ok(e instanceof NotRestored && e.kind === "manifest" && e.message === `the saved phone has ${mib} MiB of memory: this page runs 2048 MiB`, String(e));
	}
});

test("checkSaveManifest checks the data disk's fields and caps what it unpacks to", () => {
	for (const uid of ["u", "", "A1", "0".repeat(65), 7]) { const d = clone(); d.data.uid = uid; saveRefused(d, /its data disk has no uid or generation/); }
	for (const gen of [-1, 1.5, "1"]) { const d = clone(); d.data.gen = gen; saveRefused(d, /its data disk has no uid or generation/); }
	for (const diskSize of [0, 4097, 16 * 1024 ** 3 + 4096, "4096"]) { const d = clone(); d.data.diskSize = diskSize; saveRefused(d, /its data disk's size .* is not whole blocks of at most 16 GiB/); }
	for (const blocks of [2, -1, 0.5]) { const d = clone(); d.data.blocks = blocks; saveRefused(d, /its data disk holds .* blocks, more than its size has/); }
	// An image over 1 GiB (its header, 8 bytes and a block for each block): 261,632 blocks fit, 261,633 do not.
	const fits = clone(); fits.data.diskSize = 4 * 1024 ** 3; fits.data.blocks = 261632; assert.equal(checkSaveManifest(fits).data.blocks, 261632);
	const over = clone(); over.data.diskSize = 4 * 1024 ** 3; over.data.blocks = 261633; saveRefused(over, /its data disk unpacks to more than 1024 MiB/);
	// Its file may be a little larger than the image (gzip of bytes that do not compress), not more.
	const gz = clone(); gz.data.size = 24 + 4104 + Math.ceil(4128 / 64) + 1025; gz.bytes = 10 + 20 + 30 + gz.data.size; saveRefused(gz, /larger than the disk it holds/);
	const okGz = clone(); okGz.data.size = 4128 + 65 + 1024; okGz.bytes = 10 + 20 + 30 + okGz.data.size; assert.equal(checkSaveManifest(okGz).data.size, 5217);
});

test("saveBuildMismatch makes buildMismatch's four comparisons", () => {
	const sv = served();
	const m = saveManifest({ build: { kernel: sv.kernel.buildId, image: sv.distro.imageSha256, virgl: sv.gl.virgl.sha256, glue: sv.gl.glue.sha256 } });
	assert.equal(saveBuildMismatch(m, sv), null);
	for (const [k, re] of [["kernel", /kernel build/], ["image", /image/], ["virgl", /virgl\.wasm/], ["glue", /glue/]] as const) {
		const e = saveBuildMismatch({ ...m, build: { ...m.build, [k]: k === "kernel" ? "dead" : sha("9") } }, sv);
		assert.ok(e instanceof NotRestored && e.kind === "mismatch" && re.test(e.message), k);
	}
});

test("checkSaveManifest accepts a full piece: 512 chunk records of 65540 bytes", () => {
	const m = clone(); m.pieces[0].rawSize = 512 * 65540;
	assert.equal(checkSaveManifest(m).pieces[0]!.rawSize, 512 * 65540);
});
