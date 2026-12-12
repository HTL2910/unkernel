// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's rules (android.ts), with no DOM: nothing here reads the document, the page's `location` or
// WebGL, so web/test/android-manifest.test.ts runs it in Node. The page boots LineageOS on what it serves
// (virtual:unkernel-android, web/scripts/kernel.ts androidSource(): the kernel's android variant, the LineageOS image
// and the SHA-256s of the GL renderer it loads; Served), in GPU mode only: startOf picks how a visit starts (no
// WebGL2, or nothing served: a message; ?restore=: a restore; else a fresh boot). A snapshot's manifest
// (manifest.json, the Save button's: android-gpu.ts GpuManifest) names the snapshot and the data disk, beside it; the
// kernel, the image and the renderer are always the page's own, so planOf refuses a manifest of another kernel
// build, image or renderer, or of another network, before anything is downloaded. A snapshot set (SET_FORMAT_2: per
// CPU count; SET_FORMAT: count 4's) names a snapshot saved in Android's dark look and one saved in its light look;
// the page restores the visitor's count and look (restoreManifest, pickSnapshot, cpusMismatch), and a manifest's
// `scheme` (readScheme, at the save) says which look a snapshot holds. Here also: the restore link's rules
// (manifestUrlOf, fetchManifest: http(s) on the page's origin, never a
// redirect), the snapshot against its manifest after the download (snapshotMismatch; a saved phone's head:
// savedSnapshotMismatch, and the CPU count it runs on: savedCpus), an image's size (sizeMismatch), why a restore
// failed (notRestored) and whether it is tried once more (retriesOf; restoreTwice tries it), the check of a restored machine's
// screen (screenSample, visibleFor, screenCheck, screenFailStatus), a refused save's reason in plain words
// (saveRefusalText), Android's night mode for the visitor (nightOf, nightToSet, schemeNight, setNight; NightMode keeps
// the page's view of it and of the look service's reports, lookLine, and a Save names a look only once it is in
// place: schemeRefusal), and how Android is made quiet for a snapshot and woken after it (quietForSnapshot,
// wakeAfterSnapshot; after a restore wakeAfterRestore: SCANOUT_WAKE, then NETWORK_RENEW). And a visit's CPU count
// (cpusChosen: ?cpus=, the stored choice or 4, lowered to a count cpusOffered gives: one with a snapshot, at most
// this machine's cores), which a set's restore runs on; a plain manifest's restore runs on its own (plainCpus).
// Also ZYGOTE_SH, which finds the zygote64 whose environment is Android's (the root terminal's shell takes it).
import type { KernelHandle } from "../../js/core/instance.ts";
import { BootError } from "../../js/core/load.ts";
import { GpuRestoreError } from "../../js/core/snapshot.ts";
import { PIECE_CHUNKS } from "../../js/core/snapshot-pieces.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import { parseSavedGpu, type SavedGpu } from "./wasmdroid-report.ts";
import { coresNote } from "./wasmdroid-text.ts";

export const MiB = (n: number) => (n / 1048576).toFixed(1);
/** A SHA-256 (hex) shortened for a message. */
export const short = (h: string | undefined) => `${String(h).slice(0, 12)}…`;
/** An error's first line, for a one-line reason. */
export const firstLine = (e: unknown) => String((e as Error)?.message ?? e).split("\n")[0]!;

/**
 * `url`, fetched (with `signal`, which also ends the body's download): an Error unless it answers 2xx. A file a
 * manifest names (`what`: the snapshot, the data disk) that answers 4xx is not there for this page, and another try
 * would get the same: a NotRestored "manifest", not tried again (retriesOf); but 408 and 429, which may pass later.
 */
export async function fetchOk(url: URL, what = "", signal?: AbortSignal): Promise<Response> {
	const r = await fetch(url, signal ? { signal } : undefined);
	if (r.ok) return r;
	const why = `${url.pathname}: HTTP ${r.status}`;
	if (what && r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429) throw new NotRestored("manifest", `the manifest's ${what} ${why}`);
	throw new Error(why);
}

/**
 * The restore's downloads together: `others` (the kernel, the data disk) and `main` (the snapshot, given a signal that
 * aborts once one of `others` fails, so the largest download stops when it can no longer be used). Everything settles
 * before this does (the data disk's import is never left running); resolves to main's value, else rejects with the
 * first failure in the order `others`, then main.
 */
export async function alongside<T>(others: Array<Promise<unknown>>, main: (signal: AbortSignal) => Promise<T>): Promise<T> {
	const stop = new AbortController();
	const watched = others.map((p) => p.catch((e: unknown) => {
		stop.abort(e);
		throw e;
	}));
	const all = await Promise.allSettled([...watched, Promise.resolve().then(() => main(stop.signal))]);
	const failed = all.find((r): r is PromiseRejectedResult => r.status === "rejected");
	if (failed) throw failed.reason;
	return (all.at(-1) as PromiseFulfilledResult<T>).value;
}

/** SHA-256 in hex. */
export async function sha256Hex(data: ArrayBuffer | Uint8Array<ArrayBuffer> | Blob): Promise<string> {
	const buf = data instanceof Blob ? await data.arrayBuffer() : data;
	return [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A file with its size and SHA-256 (hex): one a manifest names, relative to it, or one the page serves. */
export type ManifestFile = { file: string; size: number; sha256: string };

/**
 * What this page serves (virtual:unkernel-android): the kernel's android variant (a bundle with its SMP patch; its
 * build id is the #id of its banner), the LineageOS image (read lazily; `sha256` is the served file's, `imageSha256`
 * the image's the guest sees through a chunk map, the same without one: what a snapshot records of it), and the GL
 * renderer the page loads (virgl.wasm and its glue virgl.mjs, by SHA-256). URLs are relative to the page.
 */
export interface Served {
	kernel: { url: string; size: number; sha256: string; buildId: string };
	distro: { url: string; size: number; sha256: string; imageSha256: string; imageId: string | null; front: { bytes: number; sha256: string } | null; pieces: Array<{ offset: number; bytes: number; sha256: string }>; remap: { chunkSize: number; served: number[] } | null; trace: boolean };
	gl: { virgl: ManifestFile; glue: { file: string; sha256: string } };
}

/** A snapshot's gpu part: the session's renderer and GLES line, the renderer module it ran, the timings, the display. */
export interface GpuManifestPart {
	/** The capset profile of a snapshot session (gl: { snapshots: true }). */
	profile: 1;
	/** The saving browser's WebGL2 implementation, and the guest's GLES line. */
	renderer: string;
	guestGles: string;
	/** The GL renderer the session ran (the page's own: Served.gl), not beside the manifest. */
	virgl: ManifestFile;
	glue: { file: string; sha256: string };
	/** The link opened to the home screen line, and the save (the click to the files made), in ms. */
	timings: { homeMs: number; saveMs: number };
	/** How the guest's screen reaches the page: Android's composer page-flips on the virtio-gpu scanout. */
	display: "scanout";
}

/** The format of a snapshot's manifest (the Save button's): the only one planOf takes. */
export const SNAPSHOT_FORMAT = "unkernel-android-snapshot 1";

/** A snapshot's manifest as the page reads it (the Save button's GpuManifest, android-gpu.ts). */
export interface Manifest {
	/** SNAPSHOT_FORMAT. */
	format?: string;
	/** The kernel's banner (its linux_banner): its #id is the kernel build the snapshot needs (buildIdOf). */
	fingerprint: string; cpus: number; memoryMiB: number;
	/** The screen the snapshot was saved at (the Save button's); none in older saves. */
	display?: { width: number; height: number; dpi?: number };
	/** The kernel the session booted (the page's own then): a record, never fetched. */
	kernel?: ManifestFile;
	/**
	 * `sha256` is the producer's: the save writes it and the tooling that keeps a set checks it. The page does not hash
	 * the snapshot (it decodes it as it downloads); gzip's CRC and the snapshot's own checks refuse a damaged one.
	 */
	snapshot: { file: string; encoding: "gzip" | "none"; size: number; rawSize: number; sha256?: string };
	data: ManifestFile & { name: string; version: string; uid: string; gen: number; diskSize: number; blocks: number };
	/** The image the session booted (the page's own then): its SHA-256 must be the image this page serves. */
	distro: ManifestFile;
	/** The snapshot's devices (the save lists them): networkMismatch reads `network`. */
	devices?: string[];
	/** The look Android was in at the save (readScheme); none in older saves (schemeNight). */
	scheme?: Scheme;
	gpu: GpuManifestPart;
}

/** The format of a saved phone's manifest (the page's Save my phone): pieces of memory that decode on their own. */
export const SAVE_FORMAT = "unkernel-android-snapshot 2";

/** A saved phone's manifest: its files (head, memory pieces, data disk) and what they need to restore. */
export interface SaveManifest {
	format: typeof SAVE_FORMAT;
	release: string;
	/** The kernel build id, the image's and the renderer's SHA-256s the save ran on (saveBuildMismatch). */
	build: { kernel: string; image: string; virgl: string; glue: string };
	phoneId: string;
	made: string;
	cpus: number;
	memoryMiB: number;
	display: { width: number; height: number; dpi?: number };
	scheme?: Scheme;
	gpuSaved: SavedGpu;
	head: ManifestFile & { rawSize: number };
	/** Memory chunks [first, end) of 64 KiB, in order, covering the machine's memory. */
	pieces: Array<ManifestFile & { first: number; end: number; rawSize: number }>;
	data: Manifest["data"];
	kernel: ManifestFile;
	distro: ManifestFile;
	gpu: GpuManifestPart;
	/** The sum of the head's, the pieces' and the data disk's sizes. */
	bytes: number;
}

const CHUNK = 65536;
const PIECE_MAX = 256 * 1048576;
/** A head's raw size: it holds the GPU blob (about 160 MB raw), and a continue allocates it before it unpacks. */
export const HEAD_RAW_MAX = 512 * 1048576;
const TOTAL_MAX = 4 * 1024 ** 3;
/** The guest memory this page runs (a fresh boot's; a saved phone's must be the same). */
export const GUEST_MEMORY_MIB = 2048;
/** Supported guest memory presets in MiB. */
export const MEMORY_PRESETS_MIB = [1024, 1280, 1536, 2048] as const;
export type MemoryMiB = (typeof MEMORY_PRESETS_MIB)[number];

/** Parse ?mem= preset in MiB; defaults to GUEST_MEMORY_MIB (2048) if unset or invalid. */
export function parseMemoryMiB(param?: string | null): number {
	if (!param || !/^[0-9]+$/.test(param)) return GUEST_MEMORY_MIB;
	const n = Number(param);
	return (MEMORY_PRESETS_MIB as readonly number[]).includes(n) ? n : GUEST_MEMORY_MIB;
}
/** A saved phone's data disk at most: the disk's size, and its kwsparse image once gunzipped (a continue holds it whole). */
const DATA_DISK_MAX = 16 * 1024 ** 3;
export const DATA_RAW_MAX = 1024 ** 3;
/** The kwsparse image of a data disk with `blocks` blocks (js/core/kwsparse.ts): its header, the block indices, the blocks. */
export const dataRawBytes = (blocks: number) => 24 + blocks * (8 + 4096);
/** A screen's density (dpi) a saved phone may have: Android's ldpi to beyond xxxhdpi. */
const DPI_MIN = 120, DPI_MAX = 960;

/**
 * The manifest of a saved phone (SAVE_FORMAT), from a file or the store: its rules as planned()'s (plain file names,
 * a SHA-256 for every file, the data disk GPU_DATA, a LineageOS GPU snapshot), its machine (at most GUEST_MEMORY_MIB,
 * a screen of at most 8192 pixels a side and a density from 120 to 960), its head (at most 256 MiB, unpacking to at
 * most 512 MiB), its data disk (a hex uid, a generation, a size in whole blocks of at most 16 GiB, at most as many
 * blocks as that, an image of at most DATA_RAW_MAX, a file at most a little over it) and its pieces: in order from
 * chunk 0, no gap, no overlap, ending at the machine's memory, none over 256 MiB, all together under 4 GiB. Unknown
 * fields are ignored. Throws NotRestored("manifest").
 */
export function checkSaveManifest(m: unknown): SaveManifest {
	const bad = (why: string): never => { throw new NotRestored("manifest", `the saved phone's manifest is refused: ${why}`); };
	if (typeof m !== "object" || m === null || Array.isArray(m)) return bad("it is not an object");
	const o = m as Record<string, any>;
	if (o.format !== SAVE_FORMAT) bad(`its format is ${JSON.stringify(o.format)}, not ${JSON.stringify(SAVE_FORMAT)}`);
	const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0;
	const size = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
	const hex = (what: string, h: unknown) => { if (typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h)) bad(`no SHA-256 for its ${what}`); };
	const file = (what: string, f: any) => {
		if (typeof f !== "object" || f === null) return bad(`no ${what}`);
		if (!isPlainName(f.file)) bad(`its ${what} file ${JSON.stringify(f.file)} is not a plain name`);
		if (!size(f.size)) bad(`its ${what} has no size`);
		hex(what, f.sha256);
	};
	if (typeof o.release !== "string" || typeof o.phoneId !== "string" || typeof o.made !== "string") bad("no release, phone id or time");
	if (Number.isNaN(Date.parse(o.made))) bad(`its time ${JSON.stringify(o.made.slice(0, 40))} is not a time`);
	if (!whole(o.cpus) || !whole(o.memoryMiB)) bad(`its machine is no machine (cpus ${JSON.stringify(o.cpus)}, memoryMiB ${JSON.stringify(o.memoryMiB)})`);
	if (o.memoryMiB > GUEST_MEMORY_MIB) bad(`its machine has ${o.memoryMiB} MiB of memory, more than this page's ${GUEST_MEMORY_MIB}`);
	if (!whole(o.display?.width) || !whole(o.display?.height) || o.display.width > 8192 || o.display.height > 8192) bad("no display size");
	if (o.display.dpi !== undefined && (!whole(o.display.dpi) || o.display.dpi < DPI_MIN || o.display.dpi > DPI_MAX)) bad(`its screen's density ${JSON.stringify(o.display.dpi)} is not one from ${DPI_MIN} to ${DPI_MAX}`);
	if (typeof o.build !== "object" || o.build === null || !/^[0-9a-f]+$/.test(String(o.build.kernel))) bad("no kernel build id");
	for (const k of ["image", "virgl", "glue"]) hex(`${k} build`, o.build[k]);
	if (o.scheme !== undefined && o.scheme !== "dark" && o.scheme !== "light") bad(`its look ${JSON.stringify(o.scheme)} is neither dark nor light`);
	if (!parseSavedGpu(o.gpuSaved)) bad("no GPU facts");
	file("head", o.head);
	if (!size(o.head.rawSize)) bad("its head has no raw size");
	if (o.head.rawSize > HEAD_RAW_MAX) bad("its head unpacks to more than 512 MiB");
	if (o.head.size > PIECE_MAX) bad("its head is over 256 MiB");
	file("data disk", o.data);
	const d = o.data;
	if (d.name !== GPU_DATA.name || d.version !== GPU_DATA.version)
		bad(`its data disk is kwdisk:${String(d.name)}-${String(d.version)}, not kwdisk:${GPU_DATA.name}-${GPU_DATA.version}`);
	if (typeof d.uid !== "string" || !/^[0-9a-f]{1,64}$/.test(d.uid) || !size(d.gen)) bad("its data disk has no uid or generation");
	if (!whole(d.diskSize) || d.diskSize % 4096 || d.diskSize > DATA_DISK_MAX) bad(`its data disk's size ${JSON.stringify(d.diskSize)} is not whole blocks of at most 16 GiB`);
	if (!size(d.blocks) || d.blocks * 4096 > d.diskSize) bad(`its data disk holds ${JSON.stringify(d.blocks)} blocks, more than its size has`);
	const dataRaw = dataRawBytes(d.blocks);
	if (dataRaw > DATA_RAW_MAX) bad(`its data disk unpacks to more than ${DATA_RAW_MAX / 1048576} MiB`);
	if (d.size > dataRaw + Math.ceil(dataRaw / 64) + 1024) bad("its data disk's file is larger than the disk it holds");
	file("kernel", o.kernel);
	file("image", o.distro);
	const g = o.gpu;
	if (g?.display !== "scanout" || g.profile !== 1) bad(`its gpu part is not a LineageOS snapshot's (display ${JSON.stringify(g?.display)}, capset profile ${g?.profile})`);
	file("GL renderer", g.virgl);
	hex("GL renderer's glue", g.glue?.sha256);
	if (!isPlainName(g.glue?.file)) bad("its GL renderer's glue file is not a plain name");
	if (!Array.isArray(o.pieces) || o.pieces.length === 0) bad("no memory pieces");
	const chunks = o.memoryMiB * (1048576 / CHUNK);
	let next = 0, total = o.head.size + o.data.size;
	const names = new Set<string>([o.head.file, o.data.file]);
	if (names.size < 2) bad("its head and data disk share a file");
	for (const [i, p] of o.pieces.entries()) {
		file(`piece ${i}`, p);
		if (!size(p.first) || !size(p.end) || !size(p.rawSize)) bad(`its piece ${i} has no chunk range or raw size`);
		if (p.first < next) bad(`its piece ${i} overlaps the one before it`);
		if (p.first > next) bad(`its pieces leave a gap before piece ${i}`);
		if (p.end <= p.first) bad(`its piece ${i} is empty`);
		if (p.end > chunks) bad(`its piece ${i} is past the machine's memory`);
		if (p.size > PIECE_MAX) bad(`its piece ${i} is over 256 MiB`);
		if (p.end - p.first > PIECE_CHUNKS) bad(`its piece ${i} holds more than ${PIECE_CHUNKS} chunks`);
		// A piece's raw bytes are chunk records (a u32 index and 64 KiB each), at most one per chunk of its range.
		if (p.rawSize > (p.end - p.first) * (CHUNK + 4)) bad(`its piece ${i} holds more records than its range has chunks`);
		if (names.has(p.file)) bad(`its file ${JSON.stringify(p.file)} is named twice`);
		names.add(p.file);
		next = p.end;
		total += p.size;
	}
	if (next !== chunks) bad("its pieces end before the machine's memory does");
	if (total > TOTAL_MAX) bad("its files are over 4 GiB");
	if (o.bytes !== total) bad(`its bytes (${JSON.stringify(o.bytes)}) are not the sum of its files (${total})`);
	return o as SaveManifest;
}

/** Android's two looks: dark is night mode yes, light is night mode no. */
export type Scheme = "dark" | "light";

export type Disk = { readonly name: string; readonly version: string };
/** The data disk of every boot and restore (IndexedDB store kwdisk:android-gpu1), new at each fresh boot. */
export const GPU_DATA = { name: "android", version: "gpu1" } as const;
export const DEVICE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

/** Data disk descriptor scoped to `deviceId` when valid, else the default `GPU_DATA`. */
export function gpuDataFor(deviceId?: string | null): Disk {
	if (!deviceId || !DEVICE_ID_RE.test(deviceId)) return GPU_DATA;
	return { name: "android", version: `gpu1-${deviceId}` };
}

/** What the page restores: the manifest, the URLs of its files (checked: planOf), and the data disk it seeds. */
export interface Plan { m: Manifest; snapshotUrl: URL; dataUrl: URL; disk: Disk }

/**
 * Why a snapshot is not restored here (`kind` for the status and the tests); every one boots LineageOS fresh instead,
 * "allocation" and "failed" only after a second try (retriesOf): "manifest" (the manifest, its link or its files
 * refused, a CPU count the page does not run or a set's entry of another count), "mismatch" (another kernel build,
 * image, renderer or network than this page's: planOf before the downloads; snapshotMismatch after, which also
 * refuses a snapshot of another CPU count than its manifest), "gpu-restore" (the renderer refused the snapshot's GPU
 * state), "allocation" (memory the browser could not allocate), "failed" (anything else).
 */
export class NotRestored extends Error {
	readonly kind: "manifest" | "mismatch" | "gpu-restore" | "allocation" | "failed";
	constructor(kind: NotRestored["kind"], message: string, cause?: unknown) {
		super(message, cause === undefined ? undefined : { cause });
		this.name = "NotRestored";
		this.kind = kind;
	}
}

/** How a visit starts (startOf). */
export type Start =
	| { kind: "no-webgl2"; text: string }
	| { kind: "unserved"; text: string }
	| { kind: "restore"; manifest: URL }
	| { kind: "boot"; instead?: NotRestored };

/**
 * How a visit starts. LineageOS runs in GPU mode only (its apps draw with Mesa's virgl driver, which the renderer runs
 * on this browser's WebGL2): without WebGL2 (`noWebGl2`, probeWebGl2's reason, "" when there is one) nothing runs and
 * the page says so; a page that serves no Android (`served` null, `unserved` why) says that. Else ?restore=
 * (`restore`) restores the manifest it names (manifestUrlOf), or boots fresh when the link is refused (`instead`), and
 * a link without it boots LineageOS fresh.
 */
export function startOf(restore: string | null, noWebGl2: string, served: Served | null, unserved: string, page: URL): Start {
	if (noWebGl2) {
		return { kind: "no-webgl2", text: `LineageOS draws with its GPU on this browser's WebGL2, and this browser gives this page none: ${noWebGl2}. ` +
			"Open it in a browser with WebGL2 and hardware acceleration on (a current Chrome, Edge, Firefox or Safari)." };
	}
	if (!served) return { kind: "unserved", text: `this page serves no Android to boot: ${unserved}` };
	if (restore === null) return { kind: "boot" };
	try {
		return { kind: "restore", manifest: manifestUrlOf(restore, page) };
	} catch (e) {
		return { kind: "boot", instead: notRestored(e) };
	}
}

/** Why a restore failed, as a NotRestored: a renderer's refusal, an allocation, or any other failure ("failed"). */
export function notRestored(e: unknown): NotRestored {
	if (e instanceof NotRestored) return e;
	const msg = firstLine(e);
	if (e instanceof GpuRestoreError || (e as Error)?.name === "GpuRestoreError")
		return new NotRestored("gpu-restore", `the renderer here refused the snapshot's GPU state (${(e as GpuRestoreError).reason ?? msg})`, e);
	if ((e instanceof BootError && e.stage === "memory") || /allocation failed|could not (be )?allocate|out of memory/i.test(msg))
		return new NotRestored("allocation", `this browser could not allocate the machine's memory (${msg})`, e);
	return new NotRestored("failed", `the restore failed (${msg})`, e);
}

/**
 * Whether main() tries a restore that failed (`why`) once more before it boots fresh: memory the browser could not
 * allocate ("allocation") and any other failure ("failed": the snapshot's or the data disk's download, a kernel worker
 * that died) may not happen again, and a second restore takes seconds where a fresh boot takes about a minute. A
 * refused manifest, a snapshot of another build or network ("mismatch") and a renderer that refused the snapshot's GPU
 * state answer the same again.
 */
export function retriesOf(why: NotRestored): boolean {
	return why.kind === "allocation" || why.kind === "failed";
}

/**
 * A restore (a set's, or the saved phone's continue: `attempt`), tried once more when its failure may pass a second
 * time (retriesOf): `again` says why before the second try (and gives the words that try puts before its status
 * lines), which starts `pauseMs` later when the first try started a kernel worker (`started` counts them: its memory
 * is free only once it has gone), else at once. Resolves to the machine, or to why the last try failed, with the tries.
 */
export async function restoreTwice<T>(attempt: (again: string) => Promise<T>, o: {
	started: () => number; pauseMs: number; again: (why: NotRestored, pause: number) => string; wait?: (ms: number) => Promise<void>;
}): Promise<({ vm: T } | { why: NotRestored }) & { tries: 1 | 2 }> {
	const before = o.started();
	let why: NotRestored;
	try {
		return { vm: await attempt(""), tries: 1 };
	} catch (e) {
		why = notRestored(e);
	}
	if (!retriesOf(why)) return { why, tries: 1 };
	const pause = o.started() > before ? o.pauseMs : 0;
	const again = o.again(why, pause);
	if (pause) await (o.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms))))(pause);
	try {
		return { vm: await attempt(again), tries: 2 };
	} catch (e) {
		return { why: notRestored(e), tries: 2 };
	}
}

/** What a visitor reads when a save is refused because the renderer and the scanout never went idle. */
export const SAVE_NOT_QUIET = "Android is still drawing (a blinking cursor or a playing video). Close the keyboard or pause the video, then press Save my phone again.";

/**
 * A refused save's reason (saveGpuSnapshot's) for the status line `save`, in plain words where it has them, else as it
 * is. The renderer refuses a save while a YV12 resource lives (format 163, which no save reads back: kw_snap.c's
 * res_kind), and Android makes one for a video's frames while a player has it open; what the page added after the
 * renderer's code (a wake that failed) stays. A save that waited for Android to go quiet in vain says what to close.
 */
export function saveRefusalText(why: string): string {
	const quiet = /android did not quieten for a snapshot: the renderer and the scanout did not go idle for \d+ ms within \d+ ms/.exec(why);
	if (quiet) return `${SAVE_NOT_QUIET}${why.slice(quiet.index + quiet[0].length)}`;
	if (!/resource \d+ is in \w+ \(163\), which the profile does not read back/.test(why)) return why;
	const code = "(-95 ENOTSUP)", at = why.indexOf(code);
	return `a video is open: close it, then save${at < 0 ? "" : why.slice(at + code.length)}`;
}

/**
 * The manifest URL of a restore link (?restore=, relative to `page`): an http(s) URL on the page's origin, with no
 * user name or password, else refused before anything is fetched.
 */
export function manifestUrlOf(raw: string, page: URL): URL {
	let u: URL | null = null;
	try {
		u = new URL(raw, page);
	} catch {}
	if (!u || (u.protocol !== "http:" && u.protocol !== "https:") || u.origin !== page.origin || u.username || u.password)
		throw new NotRestored("manifest", `the restore link's manifest ${JSON.stringify(raw)} is not an http(s) URL on this site (${page.origin})`);
	return u;
}

/** The longest wait for a manifest, its answer and its body (ms). */
const MANIFEST_MS = 20000;

/**
 * The manifest at `url` (manifestUrlOf's), and the URL it came from, the base of its files (planOf). A manifest that
 * redirects is refused: its files would be looked for where the redirect pointed. One that has not come within `ms`
 * is an Error, as a failed fetch is.
 */
export async function fetchManifest(url: URL, ms = MANIFEST_MS): Promise<{ m: Manifest; url: URL }> {
	const signal = AbortSignal.timeout(ms);
	const late = (e: unknown) => (signal.aborted ? new Error(`${url.pathname}: no answer within ${ms / 1000} s`, { cause: e }) : e);
	const r = await fetch(url, { redirect: "manual", signal }).catch((e: unknown) => {
		throw late(e);
	});
	// A browser gives a redirect as an opaque response (type "opaqueredirect", status 0); Node gives the 3xx itself.
	if (r.type === "opaqueredirect" || r.redirected || (r.status >= 300 && r.status < 400))
		throw new NotRestored("manifest", `the manifest ${url.pathname} redirects elsewhere: a manifest is read from its own URL only`);
	if (!r.ok) throw new Error(`${url.pathname}: HTTP ${r.status}`);
	const at = new URL(r.url || url.href);
	if (at.origin !== url.origin) throw new NotRestored("manifest", `the manifest ${url.pathname} came from ${at.origin}, not this site`);
	let m: Manifest;
	try {
		m = await r.json() as Manifest;
	} catch (e) {
		if (signal.aborted) throw late(e);
		throw new NotRestored("manifest", `the manifest ${url.pathname} is not JSON (${firstLine(e)})`, e);
	}
	if (typeof m !== "object" || !m || Array.isArray(m)) throw new NotRestored("manifest", `the manifest ${url.pathname} is not a JSON object`);
	return { m, url: at };
}

/** The CPU counts the page runs LineageOS on, smallest first; 4 is the default. A restore needs its snapshot's count. */
export const CPU_COUNTS = [2, 4, 8] as const;
export type CpuCount = 2 | 4 | 8;
/** localStorage: the visitor's CPU count (cpusChosen's `stored`). */
export const CPUS_KEY = "kw.android-cpus";
/** The largest of CPU_COUNTS, and the counts in words ("4 or 8"), for the status line `cpus`. */
const TOP_CPUS: CpuCount = CPU_COUNTS[CPU_COUNTS.length - 1]!;
const COUNTS_WORDS = `${CPU_COUNTS.slice(0, -1).join(", ")} or ${TOP_CPUS}`;

/** What a visit asks for a CPU count (cpusChosen's inputs): ?cpus=, the stored choice, and this machine's cores. */
export interface CpuWish { param: string | null; stored: string | null; cores: number | undefined }
const NO_WISH: CpuWish = { param: null, stored: null, cores: undefined };

/** A machine's core count (navigator.hardwareConcurrency), or undefined where the browser gives no whole number above 0. */
const coresOf = (cores: number | undefined) => (Number.isSafeInteger(cores) && (cores as number) > 0 ? cores : undefined);

/**
 * The CPU counts a visit may use, smallest first: each of CPU_COUNTS that has a snapshot (`snapshotCounts`: a set's,
 * setCounts(); a fresh boot passes CPU_COUNTS) and is not more than this machine's `cores`
 * (navigator.hardwareConcurrency; undefined where the browser does not say). 4 always, also on a machine with fewer
 * cores or no core count.
 */
export function cpusOffered(snapshotCounts: readonly number[], cores: number | undefined): CpuCount[] {
	const c = coresOf(cores);
	return CPU_COUNTS.filter((n) => n === 4 || (snapshotCounts.includes(n) && c !== undefined && n <= c));
}

/** A visit's CPU count (cpusChosen), and the status line `cpus` when it is not the one asked for (else null). */
export interface CpuChoice { cpus: CpuCount; why: string | null }
/** A session's CPU count and the counts it may change to (the CPUs selector's): a fresh boot's, or a restore's. */
export type CpuCounts = CpuChoice & { offered: CpuCount[] };

/** A wish's count (?cpus= or the stored choice): a whole number in decimal digits, else NaN. */
const wishCount = (raw: string) => (/^[0-9]+$/.test(raw) ? Number(raw) : Number.NaN);
/** How the status line `cpus` names a wish. */
const wishName = (param: string | null, stored: string | null) => (param !== null ? `?cpus=${param}` : `the stored choice ${JSON.stringify(stored)}`);

/**
 * Why a wish of `n` CPUs (NaN: no whole number) runs on `used` instead: more than the page offers (and, when `used` is
 * below its top count, why not that one either), not one of CPU_COUNTS, or `countWhy`'s reason for a count.
 */
function loweredWhy(n: number, used: CpuCount, countWhy: (k: CpuCount) => string): string {
	if (n > TOP_CPUS) return `this page offers at most ${TOP_CPUS} CPUs${used < TOP_CPUS ? `; ${countWhy(TOP_CPUS)}` : ""}`;
	return CPU_COUNTS.includes(n as CpuCount) ? countWhy(n as CpuCount) : `this page runs ${COUNTS_WORDS} CPUs`;
}

/**
 * A visit's CPU count: ?cpus= (`param`, any value) wins, else the stored choice (`stored`: localStorage CPUS_KEY), else
 * 4. A wish that is not `offered` (cpusOffered's) gets the nearest offered count below it, 4 when there is none (or the
 * wish is no whole number), and `why` names the wish, why it was lowered (more than this page offers, not one of
 * CPU_COUNTS, no core count from the browser, more than this machine's `cores`, or no snapshot at that count) and the
 * count used.
 */
export function cpusChosen(param: string | null, stored: string | null, offered: readonly CpuCount[], cores: number | undefined): CpuChoice {
	const raw = param ?? stored;
	if (raw === null) return { cpus: 4, why: null };
	const n = wishCount(raw);
	if (offered.includes(n as CpuCount)) return { cpus: n as CpuCount, why: null };
	const below = offered.filter((o) => o <= n);
	const cpus = below.length ? below.reduce((a, o) => (o > a ? o : a)) : 4;
	const c = coresOf(cores);
	const countWhy = (k: CpuCount) => c === undefined ? "this browser does not say how many cores this machine has" :
		k > c ? `${k} CPUs are more than this machine's ${c} cores` : `no ${k}-CPU snapshot to restore`;
	return { cpus, why: `${wishName(param, stored)}: ${loweredWhy(n, cpus, countWhy)}, so ${cpus} CPUs` };
}

/**
 * The CPU count of a plain manifest's restore: its own, since the link names one snapshot (not capped at the cores);
 * one of CPU_COUNTS, else refused. `why` names a wish (`w`: ?cpus=, else the stored choice) for another count, which
 * has no snapshot here.
 */
function plainCpus(m: Manifest, w: CpuWish): CpuCounts {
	const has: unknown = m.cpus;
	if (!CPU_COUNTS.includes(has as CpuCount))
		throw new NotRestored("manifest", `the snapshot's manifest says ${JSON.stringify(has)} CPUs: this page runs ${COUNTS_WORDS} CPUs`);
	const cpus = has as CpuCount, raw = w.param ?? w.stored;
	const n = raw === null ? cpus : wishCount(raw);
	const why = n === cpus ? null : `${wishName(w.param, w.stored)}: ${loweredWhy(n, cpus, (k) => `no ${k}-CPU snapshot to restore`)}, so ${cpus} CPUs`;
	return { cpus, why, offered: [cpus] };
}

/** The stored choice (`read`: localStorage CPUS_KEY's), or null where there is none or the browser refuses the read (a private window). */
export function storedCpus(read: () => string | null): string | null {
	try {
		return read();
	} catch {
		return null;
	}
}

/**
 * The formats of a snapshot set: a manifest that names, per CPU count, the manifest of a snapshot saved in Android's
 * dark look and of one saved in its light look, so that ?restore= of it restores the visitor's count and look with no
 * switch after the restore (restoreManifest). Version 2 (SET_FORMAT_2) has a key per count, those of CPU_COUNTS:
 * `{ "format": SET_FORMAT_2, "cpus": { "4": { "dark": URL, "light": URL }, "8": { ... } } }`. Version 1 (SET_FORMAT),
 * `{ "format": SET_FORMAT, "dark": URL, "light": URL }`, is read as count 4's.
 */
export const SET_FORMAT = "unkernel-android-snapshot-set 1";
export const SET_FORMAT_2 = "unkernel-android-snapshot-set 2";

/**
 * A snapshot set's entries (snapshotSetOf): per CPU count, the manifest URL of its dark snapshot and of its light one,
 * null for one it lacks.
 */
export interface SnapshotSet { byCpus: Map<CpuCount, { dark: URL | null; light: URL | null }> }

const isSnapshotSet = (m: object) => {
	const f = (m as { format?: unknown }).format;
	return f === SET_FORMAT || f === SET_FORMAT_2;
};
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * A snapshot set's entries. Each it has (absent or null: none) is a manifest URL relative to the set (`url`, where it
 * was served from) on `page`'s origin, as a restore link is (manifestUrlOf), and a count's two are different
 * manifests. A version 2 set's `cpus` keys are CPU_COUNTS' ("4", "8"), each an object of looks: any other is refused.
 */
export function snapshotSetOf(m: object, url: URL, page: URL): SnapshotSet {
	// The looks of one count (`o`); `count` names it in a refusal ("" in a version 1 set, which names no count).
	const looks = (o: Record<string, unknown>, count: string) => {
		const entry = (look: Scheme): URL | null => {
			const v = o[look];
			if (v === undefined || v === null) return null;
			let u: URL | null = null;
			try {
				if (typeof v === "string" && v) u = manifestUrlOf(v, url);
			} catch {}
			if (!u || u.origin !== page.origin)
				throw new NotRestored("manifest", `the snapshot set's ${count}${look} entry ${JSON.stringify(v)} is not a manifest's http(s) URL on this site (${page.origin})`);
			return u;
		};
		const e = { dark: entry("dark"), light: entry("light") };
		const bare = (u: URL) => u.href.replace(/#.*$/, "");
		if (e.dark && e.light && bare(e.dark) === bare(e.light))
			throw new NotRestored("manifest", `the snapshot set names one manifest for both ${count}looks (${e.dark.pathname}): a snapshot is saved in one of them`);
		return e;
	};
	const byCpus: SnapshotSet["byCpus"] = new Map();
	if ((m as { format?: unknown }).format === SET_FORMAT) {
		byCpus.set(4, looks(m as Record<string, unknown>, ""));
		return { byCpus };
	}
	const cpus = (m as { cpus?: unknown }).cpus;
	if (!isRecord(cpus))
		throw new NotRestored("manifest", `the snapshot set's cpus is ${JSON.stringify(cpus)}, not an object of CPU counts ({"4": {"dark": URL, "light": URL}, "8": ...})`);
	for (const [k, v] of Object.entries(cpus)) {
		const n = CPU_COUNTS.find((c) => String(c) === k);
		if (n === undefined) throw new NotRestored("manifest", `the snapshot set names ${JSON.stringify(k)} CPUs: this page runs ${COUNTS_WORDS} CPUs`);
		if (!isRecord(v)) throw new NotRestored("manifest", `the snapshot set's ${k}-CPU entry is ${JSON.stringify(v)}, not {"dark": URL, "light": URL}`);
		byCpus.set(n, looks(v, `${k}-CPU `));
	}
	return { byCpus };
}

/** The CPU counts a snapshot set has a snapshot of (in either look), smallest first. */
export function setCounts(set: SnapshotSet): CpuCount[] {
	return CPU_COUNTS.filter((n) => {
		const e = set.byCpus.get(n);
		return !!(e?.dark || e?.light);
	});
}

/**
 * The manifest a snapshot set restores at `cpus` for a visitor (`prefersDark`): that count's entry of their look, else
 * its other one (the set lacks theirs); never another count's.
 */
export function pickSnapshot(set: SnapshotSet, cpus: CpuCount, prefersDark: boolean): URL {
	const e = set.byCpus.get(cpus);
	const url = prefersDark ? e?.dark ?? e?.light : e?.light ?? e?.dark;
	if (!url) throw new NotRestored("manifest", `the snapshot set names no ${cpus}-CPU snapshot (neither dark nor light)`);
	return url;
}

/** A refusal ("manifest") of a manifest not of SNAPSHOT_FORMAT, the Save button's, else null. */
function formatRefusal(m: Manifest): NotRestored | null {
	return m.format === SNAPSHOT_FORMAT ? null :
		new NotRestored("manifest", `the manifest's format is ${JSON.stringify(m.format)}, not ${JSON.stringify(SNAPSHOT_FORMAT)}: this page restores only its own Save's`);
}

/**
 * Before any download: a refusal ("manifest") if a snapshot's manifest is of another CPU count than the one chosen
 * (`cpus`), else null. A snapshot resumes only on its own count.
 */
export function cpusMismatch(m: Manifest, cpus: CpuCount): NotRestored | null {
	return m.cpus === cpus ? null : new NotRestored("manifest", `the snapshot's manifest says ${JSON.stringify(m.cpus)} CPUs, not the ${cpus} chosen`);
}

/** What a restore link's manifest resolves to (restoreManifest). */
export interface Restore {
	/** The snapshot's manifest, and the URL it came from (planOf's). */
	m: Manifest;
	url: URL;
	/** The night mode the snapshot was saved in, as its manifest says (schemeNight); null when it does not say. */
	night: Night["mode"] | null;
	/**
	 * The CPU count the restore runs: of a set, the visitor's (cpusChosen over the counts it has a snapshot of); of a
	 * plain manifest, its own. `why` is the status line `cpus` when it is not the count asked for, `offered` the counts
	 * the link offers (the CPUs selector's).
	 */
	cpus: CpuCounts;
	/**
	 * From a set: the set's URL, the key of the entry restored, and whether that is not the visitor's look (the set
	 * lacks theirs, or `why` it could not be fetched).
	 */
	set?: { url: URL; look: Scheme; fallback: boolean; why?: string };
}

/**
 * The snapshot manifest a restore link (`link`, manifestUrlOf's) restores, fetched (fetchManifest). A plain manifest is
 * that manifest, at its own CPU count (plainCpus). A snapshot set gives the count the visitor asks for (`opts.cpus`:
 * cpusChosen over the counts it has, as this machine's cores allow; none asked: 4) and that count's entry for the
 * visitor's look (`want`, nightOf's; a visitor whose browser names no scheme gets the dark one, the look of a fresh
 * data disk), fetched the same way, which must be a plain manifest of that count (cpusMismatch); an entry that cannot
 * be fetched (an HTTP error, a network failure; not a refusal) gives the same count's other entry, once, never another
 * count's. The look the snapshot holds is its manifest's (`night`), not the set's key: a set with its keys swapped
 * costs a switch after the restore, never a wrong look. Only manifests are fetched: planOf checks the one returned
 * before any download. Each manifest is fetched within `opts.ms` (fetchManifest's limit by default), and
 * `opts.fetching` is told its URL first (the page's status line).
 */
export async function restoreManifest(link: URL, page: URL, want: Night | null,
	opts: { ms?: number; fetching?: (url: URL) => void; cpus?: CpuWish } = {}): Promise<Restore> {
	const get = (url: URL) => {
		opts.fetching?.(url);
		return fetchManifest(url, opts.ms);
	};
	const w = opts.cpus ?? NO_WISH;
	const first = await get(link);
	if (!isSnapshotSet(first.m)) {
		// Its format first: a file that is no snapshot's manifest is refused as that, not for its CPU count.
		const format = formatRefusal(first.m);
		if (format) throw format;
		return { ...first, night: schemeNight(first.m.scheme), cpus: plainCpus(first.m, w) };
	}
	const set = snapshotSetOf(first.m, first.url, page);
	const offered = cpusOffered(setCounts(set), w.cores);
	const choice = cpusChosen(w.param, w.stored, offered, w.cores);
	const n = choice.cpus, looks = set.byCpus.get(n);
	const entryName = (l: Scheme) => `${n}-CPU ${l}`;
	const prefersDark = want?.mode !== "no";
	let entry = pickSnapshot(set, n, prefersDark);
	let look: Scheme = entry === looks?.dark ? "dark" : "light";
	let got: { m: Manifest; url: URL }, why: string | undefined;
	try {
		got = await get(entry);
	} catch (e) {
		const other = look === "dark" ? looks?.light : looks?.dark;
		if (e instanceof NotRestored || !other) throw e;
		why = firstLine(e);
		const was = look;
		entry = other;
		look = look === "dark" ? "light" : "dark";
		try {
			got = await get(entry);
		} catch (e2) {
			if (e2 instanceof NotRestored) throw new NotRestored(e2.kind, `the snapshot set's ${entryName(was)} entry could not be fetched (${why}); its ${look} one: ${e2.message}`, e2);
			throw new Error(`the snapshot set's ${entryName(was)} entry could not be fetched (${why}), nor its ${look} one (${firstLine(e2)})`, { cause: e2 });
		}
	}
	if (isSnapshotSet(got.m))
		throw new NotRestored("manifest", `the snapshot set's ${entryName(look)} entry ${got.url.pathname} is a snapshot set itself: a set names snapshot manifests`);
	const bad = formatRefusal(got.m) ?? cpusMismatch(got.m, n);
	if (bad) throw new NotRestored(bad.kind, `the snapshot set's ${entryName(look)} entry ${got.url.pathname}: ${bad.message}`, bad);
	return {
		...got, night: schemeNight(got.m.scheme), cpus: { ...choice, offered },
		set: { url: first.url, look, fallback: (look === "dark") !== prefersDark, ...(why ? { why } : {}) },
	};
}

/** The build id of a kernel banner (a snapshot's fingerprint: `Linux version ... #<id> [SMP] <date>`), "" without one. */
export function buildIdOf(banner: string): string {
	return typeof banner === "string" ? /^Linux version .*?\) #([0-9a-f]+) /.exec(banner)?.[1] ?? "" : "";
}

/**
 * The restore's plan, all before any download: the manifest's snapshot and data disk as URLs (planned), and the
 * refusals of a snapshot that cannot restore on this page ("mismatch", not tried again: buildMismatch,
 * networkMismatch). `net`: this page has a network (?wisp=). `screen`: the visit's size; a manifest that names another is refused.
 */
export function planOf(m: Manifest, url: URL, page: URL, served: Served, net: boolean, screen?: { width: number; height: number }): Plan {
	let p: Plan;
	try {
		p = planned(m, url, page);
	} catch (e) {
		if (e instanceof NotRestored) throw e;
		throw new NotRestored("manifest", `the manifest is not one of this page's (${firstLine(e)})`, e);
	}
	const other = buildMismatch(m, served) ?? networkMismatch(m, net);
	if (other) throw other;
	const d = m.display;
	if (screen && d && (d.width !== screen.width || d.height !== screen.height))
		throw new NotRestored("manifest", `this snapshot is for a ${d.width}x${d.height} screen, and this visit is ${screen.width}x${screen.height}: choose that size, or use a snapshot of ${screen.width}x${screen.height}`);
	return p;
}

/** A plain relative name: letters, digits, `._-`, `/` between names, no segment starting with a dot. */
export const isPlainName = (f: unknown): f is string => typeof f === "string" && /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/.test(f);

/**
 * The manifest's own rules. It is of SNAPSHOT_FORMAT (a later format, even with the same field names, is not read as
 * this one), and its machine is one: whole numbers of CPUs and MiB. Its snapshot and data disk must be plain relative
 * names (letters, digits, `._-`, `/` between names; no segment starting with a dot) that resolve under the manifest's
 * own folder (`url`, where it was served from) on `page`'s origin, so a manifest never sends the page elsewhere; the
 * data disk needs a SHA-256 (checked before use: shaMismatch) and is always GPU_DATA, so a manifest never picks another
 * store, such as the user's persistent disk. It is a LineageOS GPU snapshot (capset profile 1, the scanout display)
 * with the build facts buildMismatch compares: a kernel build id, the image's and the renderer's SHA-256s.
 */
function planned(m: Manifest, url: URL, page: URL): Plan {
	const format = formatRefusal(m);
	if (format) throw format;
	const whole = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
	if (!whole(m.cpus) || !whole(m.memoryMiB))
		throw new NotRestored("manifest", `the manifest's machine is no machine (cpus ${JSON.stringify(m.cpus)}, memoryMiB ${JSON.stringify(m.memoryMiB)})`);
	const base = new URL(".", url);
	const name = (what: string, f: unknown): URL => {
		const ok = isPlainName(f);
		const u = ok ? new URL(f as string, base) : null;
		if (!u || base.origin !== page.origin || u.origin !== page.origin || !u.pathname.startsWith(base.pathname))
			throw new NotRestored("manifest", `the manifest's ${what} file ${JSON.stringify(f)} is not a name beside it on this site (${base.href})`);
		return u;
	};
	const hex = (what: string, h: unknown) => {
		if (typeof h !== "string" || !/^[0-9a-f]{64}$/.test(h)) throw new NotRestored("manifest", `the manifest gives no SHA-256 for its ${what}`);
	};
	const p: Plan = { m, snapshotUrl: name("snapshot", m.snapshot?.file), dataUrl: name("data disk", m.data?.file), disk: GPU_DATA };
	hex("data disk", m.data.sha256);
	const { name: n, version: v } = m.data;
	if (n !== GPU_DATA.name || v !== GPU_DATA.version)
		throw new NotRestored("manifest", `the manifest names data disk kwdisk:${String(n)}-${String(v)}: a snapshot of this page's is on kwdisk:${GPU_DATA.name}-${GPU_DATA.version}`);
	const g: Partial<GpuManifestPart> | undefined = m.gpu;
	if (g?.display !== "scanout" || g.profile !== 1)
		throw new NotRestored("manifest", `the manifest's gpu part is not a LineageOS snapshot's (display ${JSON.stringify(g?.display)}, capset profile ${g?.profile}): this page restores only its own Save's`);
	hex("image", m.distro?.sha256);
	hex("GL renderer", g.virgl?.sha256);
	hex("GL renderer's glue", g.glue?.sha256);
	if (!buildIdOf(m.fingerprint)) throw new NotRestored("manifest", `the manifest's fingerprint names no kernel build id (${JSON.stringify(m.fingerprint)})`);
	return p;
}

/**
 * A snapshot that cannot restore on what this page serves ("mismatch"), else null: a kernel of another build (the SDK
 * matches a snapshot to its kernel by the banner), another image (a snapshot holds the SHA-256 of the image the guest
 * saw, imageSha256, not of a served file in another chunk order: the guest's page cache and mounts are of those
 * bytes), another GL renderer (the renderer refuses a blob of another build). The
 * renderer is compared by its files' SHA-256s, stricter than its build id (which only the blob holds).
 */
function buildMismatch(m: Manifest, s: Served): NotRestored | null {
	const id = buildIdOf(m.fingerprint);
	if (id !== s.kernel.buildId) return new NotRestored("mismatch", `the snapshot is of kernel build #${id}, this page serves #${s.kernel.buildId}`);
	if (m.distro.sha256 !== s.distro.imageSha256)
		return new NotRestored("mismatch", `the snapshot was taken on the image ${short(m.distro.sha256)}, this page serves ${short(s.distro.imageSha256)}`);
	if (m.gpu.virgl.sha256 !== s.gl.virgl.sha256)
		return new NotRestored("mismatch", `the snapshot was saved with the GL renderer virgl.wasm ${short(m.gpu.virgl.sha256)}, this page serves ${short(s.gl.virgl.sha256)}`);
	if (m.gpu.glue.sha256 !== s.gl.glue.sha256)
		return new NotRestored("mismatch", `the snapshot was saved with the GL renderer's glue virgl.mjs ${short(m.gpu.glue.sha256)}, this page serves ${short(s.gl.glue.sha256)}`);
	return null;
}

/** The same four comparisons as buildMismatch, for a saved phone's manifest (`build.kernel` is the kernel build id). */
export function saveBuildMismatch(m: SaveManifest, s: Served): NotRestored | null {
	if (m.build.kernel !== s.kernel.buildId) return new NotRestored("mismatch", `the snapshot is of kernel build #${m.build.kernel}, this page serves #${s.kernel.buildId}`);
	if (m.build.image !== s.distro.imageSha256)
		return new NotRestored("mismatch", `the snapshot was taken on the image ${short(m.build.image)}, this page serves ${short(s.distro.imageSha256)}`);
	if (m.build.virgl !== s.gl.virgl.sha256)
		return new NotRestored("mismatch", `the snapshot was saved with the GL renderer virgl.wasm ${short(m.build.virgl)}, this page serves ${short(s.gl.virgl.sha256)}`);
	if (m.build.glue !== s.gl.glue.sha256)
		return new NotRestored("mismatch", `the snapshot was saved with the GL renderer's glue virgl.mjs ${short(m.build.glue)}, this page serves ${short(s.gl.glue.sha256)}`);
	return null;
}

/** A refusal if a file's SHA-256 (`got`) is not the manifest's (`want`), else null. */
export function shaMismatch(what: string, url: URL, got: string, want: string): NotRestored | null {
	return got === want ? null : new NotRestored("manifest", `the ${what} (${url.pathname}) has sha256 ${short(got)}, the manifest says ${short(want)}`);
}

/** A refusal if a file's served size (`got`: its HEAD's Content-Length, null without one) is not the one the page knows (`want`), else null. */
export function sizeMismatch(what: string, url: URL, got: number | null, want: number): NotRestored | null {
	return got === null || got === want ? null : new NotRestored("manifest", `the ${what} (${url.pathname}) is ${got} bytes, this page expects ${want}`);
}

/** A snapshot that has a network device (`had`) or not, against this page's network (`net`: ?wisp= gave a Wisp server). */
function deviceMismatch(had: boolean, net: boolean): NotRestored | null {
	if (had && !net) return new NotRestored("mismatch", "the snapshot has a network device: restore it with ?wisp=URL (a Wisp server), not without a network");
	if (!had && net) return new NotRestored("mismatch", "the snapshot has no network device: restore it with ?wisp=0");
	return null;
}

/**
 * Before any download: a refusal ("mismatch") if the manifest's `devices` and this page's network (`net`) differ,
 * since the SDK restores a snapshot only with exactly the devices it had (snapshotDeviceMismatch), else null. A
 * manifest without the list is checked after the download (snapshotMismatch).
 */
export function networkMismatch(m: Manifest, net: boolean): NotRestored | null {
	const devices: unknown = m.devices;
	return Array.isArray(devices) ? deviceMismatch(devices.includes("network"), net) : null;
}

/**
 * After the download: a refusal ("mismatch") if the snapshot is of another kernel or CPU count than its manifest says
 * (the machine restores on the snapshot's own CPUs; none recorded: 1), or its network device and this page's network
 * (`net`) differ, else null.
 */
export function snapshotMismatch(m: Manifest, snap: { fingerprint: string; cpus?: number; devices: { network?: unknown } }, net: boolean): NotRestored | null {
	if (snap.fingerprint !== m.fingerprint) return new NotRestored("mismatch", `the snapshot is of kernel ${snap.fingerprint}, the manifest says ${m.fingerprint}`);
	const had = snap.cpus ?? 1;
	if (had !== m.cpus) return new NotRestored("mismatch", `the snapshot has ${had} CPU${had === 1 ? "" : "s"}, the manifest says ${m.cpus}`);
	return deviceMismatch(snap.devices.network !== undefined, net);
}

/**
 * Once a saved phone's head is read: a refusal ("mismatch") if its snapshot is of another kernel build or CPU count
 * than its manifest says, or its network device and this page's network (`net`) differ, else null.
 */
export function savedSnapshotMismatch(m: SaveManifest, snap: { fingerprint: string; cpus?: number; devices: { network?: unknown } }, net: boolean): NotRestored | null {
	const id = buildIdOf(snap.fingerprint);
	if (id !== m.build.kernel) return new NotRestored("mismatch", `the saved phone's snapshot is of kernel build #${id}, its manifest says #${m.build.kernel}`);
	const had = snap.cpus ?? 1;
	if (had !== m.cpus) return new NotRestored("mismatch", `the saved phone's snapshot has ${had} CPU${had === 1 ? "" : "s"}, its manifest says ${m.cpus}`);
	return deviceMismatch(snap.devices.network !== undefined, net);
}

/**
 * The CPU count a saved phone runs on: its own (one of CPU_COUNTS, else refused), also on a computer with fewer cores
 * (`why`: the cores line then, coresNote); the selector offers the counts a fresh boot may use (`offered`) beside it,
 * a change of which starts a new phone.
 */
export function savedCpus(m: SaveManifest, offered: readonly CpuCount[], cores: number | undefined): CpuCounts {
	const has: unknown = m.cpus;
	if (!CPU_COUNTS.includes(has as CpuCount)) throw new NotRestored("manifest", `the saved phone has ${JSON.stringify(has)} CPUs: this page runs ${COUNTS_WORDS} CPUs`);
	const cpus = has as CpuCount;
	return { cpus, why: coresNote(cpus, coresOf(cores)), offered: CPU_COUNTS.filter((n) => n === cpus || offered.includes(n)) };
}

/** A saved phone whose memory is not the guest memory this page runs (`mib`), refused ("manifest"), else null. */
export function memoryRefusal(m: Pick<SaveManifest, "memoryMiB">, mib = GUEST_MEMORY_MIB): NotRestored | null {
	return m.memoryMiB === mib ? null : new NotRestored("manifest", `the saved phone has ${m.memoryMiB} MiB of memory: this page runs ${mib} MiB`);
}

/**
 * The sound option of a machine: a boot gets the page's sound card (`out`, null with ?sound=0); a restore gets one
 * exactly when its snapshot has one, since the SDK refuses a device the snapshot did not have, and the reverse
 * (snapshotDeviceMismatch): with ?sound=0 that is `true`, a card whose output is dropped.
 */
export function soundOf<T>(restore: { devices?: object } | undefined, out: T | null): T | boolean {
	if (restore) return (restore.devices as { sound?: unknown } | undefined)?.sound !== undefined ? (out ?? true) : false;
	return out ?? false;
}

/** Android's night mode (`cmd uimode night`) for a visit, and why: the image's dark look for "yes", its light look for "no". */
export interface Night { mode: "yes" | "no"; why: string }

/**
 * The night mode a visit asks Android for: ?dark=1 or ?dark=0 (`param`), else this computer's colour scheme
 * (`prefersDark`: matchMedia's prefers-color-scheme: dark), or the look the visitor chose for the page (`chosen`:
 * `prefersDark` is then that look's), else null: Android keeps its own (a fresh data disk starts dark).
 */
export function nightOf(param: string | null, prefersDark: boolean | undefined, chosen = false): Night | null {
	if (param === "1" || param === "0") return { mode: param === "1" ? "yes" : "no", why: `?dark=${param}` };
	if (prefersDark === undefined) return null;
	if (chosen) return { mode: prefersDark ? "yes" : "no", why: "the page's Theme" };
	return prefersDark ? { mode: "yes", why: "this computer's dark mode" } : { mode: "no", why: "this computer's light mode" };
}

/**
 * The night mode the page sets for a visitor (`want`, nightOf's), given what it knows of Android's (`has`: the look a
 * restored snapshot's manifest names, or the mode the page set last; null when it does not know, as after a fresh
 * boot or the restore of a manifest that names none): `want`, unless the visitor names no scheme or Android has
 * theirs already.
 */
export function nightToSet(want: Night | null, has: Night["mode"] | null): Night | null {
	return want && want.mode !== has ? want : null;
}

/** The night mode of a manifest's `scheme` (yes for dark, no for light); null for none or any other value. */
export function schemeNight(scheme: unknown): Night["mode"] | null {
	return scheme === "dark" ? "yes" : scheme === "light" ? "no" : null;
}

/**
 * The look Android is in, read from the guest for a save: `cmd uimode night` answers "Night mode: yes|no|auto|custom",
 * and the image's look service follows yes (dark) and no (light). Else no look, and why: the manifest then names none.
 */
export async function readScheme(vm: KernelHandle, ms = NIGHT_EXEC_MS): Promise<{ scheme: Scheme | null; why: string }> {
	let r: ExecResult;
	try {
		r = await execWithin(vm, ms, "cmd", ["uimode", "night"]);
	} catch (e) {
		return { scheme: null, why: `Android's night mode was not read: ${(e as Error)?.message ?? e}` };
	}
	const mode = r.exitCode === 0 ? /^Night mode: (yes|no)$/m.exec(r.stdout)?.[1] : undefined;
	if (mode) return { scheme: mode === "yes" ? "dark" : "light", why: "" };
	return { scheme: null, why: `Android's night mode is neither yes nor no (${`${r.stdout}${r.stderr}`.trim() || `exit ${r.exitCode}`})` };
}

/** The longest wait for the night mode's command (ms). */
const NIGHT_EXEC_MS = 10000;

/**
 * Android's night mode set to `mode` through the exec path (`cmd uimode night yes|no`, which answers "Night mode:
 * <mode>"): "" once set, else why not. The image's look service follows the mode (wallpaper, colours, icons).
 */
export async function setNight(vm: KernelHandle, mode: Night["mode"], ms = NIGHT_EXEC_MS): Promise<string> {
	let r: ExecResult;
	try {
		r = await execWithin(vm, ms, "cmd", ["uimode", "night", mode]);
	} catch (e) {
		return `Android's night mode was not set: ${(e as Error)?.message ?? e}`;
	}
	if (r.exitCode === 0 && new RegExp(`^Night mode: ${mode}$`, "m").test(r.stdout)) return "";
	return `Android's night mode was not set (${`${r.stdout}${r.stderr}`.trim() || `exit ${r.exitCode}`})`;
}

/**
 * What the image's look service reported last (lookLine): a look in place (`applied`), or one being applied; `begin`:
 * the bare first line of a switch (look.sh's look()), not a first look's or a failed switch's.
 */
export interface LookSeen { look: Scheme; applied: boolean; begin?: true }

/**
 * A guest console line of the image's look service (provision.sh, look.sh), or null for any other: `unkwatch: look
 * <look>` (the look in place when the service starts) and `kwlook: <look> set in N s` (a switch done) name a look in
 * place; `kwlook: <look>` (a switch begins: `begin`), or followed by ", " or ": " (a first look, a switch that failed),
 * one not in place yet.
 */
export function lookLine(line: string): LookSeen | null {
	const l = line.trimEnd();
	const at = /unkwatch: look (dark|light)$/.exec(l) ?? /kwlook: (dark|light) set in \d+ s$/.exec(l);
	if (at) return { look: at[1] as Scheme, applied: true };
	const to = /kwlook: (dark|light)(?:$|[,:] )/.exec(l);
	if (!to) return null;
	return /kwlook: (dark|light)$/.test(l) ? { look: to[1] as Scheme, applied: false, begin: true } : { look: to[1] as Scheme, applied: false };
}

/**
 * Why a Save may not name `read.scheme` (readScheme's, at the click) as the look its snapshot holds, "" when it may:
 * the image's look service has reported that look in place (`look`, lookLine's). Before that the screen shows the
 * other look or a switch half done, which a restore for a visitor of the named look would keep. A night mode that is
 * neither yes nor no names no look, and refuses nothing (the manifest then names none).
 */
export function schemeRefusal(read: { scheme: Scheme | null }, look: LookSeen | null): string {
	if (!read.scheme || (look?.applied && look.look === read.scheme)) return "";
	const seen = !look ? "has reported no look yet" : look.applied ? `reported the ${look.look} look in place` : `is applying the ${look.look} look`;
	return `Android's night mode is ${read.scheme === "dark" ? "yes" : "no"}, but the image's look service ${seen}: save once it reports the ${read.scheme} look in place (the status line look applied)`;
}

/** What NightMode.ask() did with the visitor's wish. */
export type NightAsk =
	| { kind: "held" }
	| { kind: "none" }
	| { kind: "kept"; night: Night }
	| { kind: "sent"; night: Night; done: Promise<string>; latest: () => boolean };

/**
 * The android page's night mode and look (android.ts applyNight and Save), with no DOM or machine: `send` sets
 * Android's night mode (setNight on the running machine) and resolves to "" or why not. It keeps the page's view of
 * Android's mode (`android`) and the look the image's look service reported (`look`, lookLine's), sends the commands
 * one after another in the order asked (a newer one never overtakes an older one, so Android ends in the mode asked
 * for last), and holds a scheme change while a Save runs.
 */
export class NightMode {
	/**
	 * Android's night mode as the page knows it: a restored snapshot's (its manifest's scheme), then the mode of the last
	 * command asked for (null once it failed) or of a look switch Android made itself (seen()); null: not known.
	 */
	android: Night["mode"] | null;
	/** What the image's look service reported last; null before its first line. */
	look: LookSeen | null = null;
	#send: (mode: Night["mode"]) => Promise<string>;
	#chain: Promise<unknown> = Promise.resolve();
	#seq = 0;
	#held = false;
	#late = false;
	/** The seq of the last command ended (they end in order): none runs while it is #seq. */
	#ended = 0;
	/** The look of a switch begun with no command running and none asked since. */
	#begun: Scheme | null = null;
	/** `android` is a switch of Android's own (seen()) taken since the last ask: its line may show an older read. */
	#adopted = false;

	constructor(send: (mode: Night["mode"]) => Promise<string>, android: Night["mode"] | null = null) {
		this.#send = send;
		this.android = android;
	}

	/**
	 * The visitor's wish (`want`, nightOf's), now. "held": a Save runs, and the change waits for its end (release());
	 * "none": the visitor names no scheme; "kept": Android has it already (nightToSet; never while Android switches
	 * itself or once such a switch was taken, as `android` may be stale then); "sent": the command, queued behind those
	 * before it, `done` its outcome ("" once set, else why not) and `latest` whether no newer one was asked.
	 */
	ask(want: Night | null): NightAsk {
		if (this.#held) {
			this.#late = true;
			return { kind: "held" };
		}
		if (!want) return { kind: "none" };
		const night = nightToSet(want, this.#begun || this.#adopted ? null : this.android);
		if (!night) return { kind: "kept", night: want };
		const seq = ++this.#seq;
		this.android = night.mode;
		this.#begun = null;
		this.#adopted = false;
		const done = this.#chain.then(() => this.#send(night.mode)).catch((e: unknown) => `Android's night mode was not set: ${firstLine(e)}`).then((why) => {
			this.#ended = seq;
			// A newer command's mode stands; the last one's failure leaves the mode not known.
			if (why && seq === this.#seq) this.android = null;
			return why;
		});
		this.#chain = done;
		return { kind: "sent", night, done, latest: () => seq === this.#seq };
	}

	/**
	 * A look-service line (lookLine's) in `look`. A switch begun (its begin line) with no command of the page running or
	 * asked since is Android's own (a theme set inside Android): once that look is in place, it is `android`. A first
	 * look's lines and a failed switch's are no begin.
	 */
	seen(l: LookSeen): void {
		if (!l.applied) {
			if (l.begin) this.#begun = this.#ended === this.#seq ? l.look : null;
		} else {
			if (l.look === this.#begun) {
				this.android = l.look === "dark" ? "yes" : "no";
				this.#adopted = true;
			}
			this.#begun = null;
		}
		this.look = l;
	}

	/**
	 * Why a Save cannot start yet, "" when it can: the look service has reported a look in place, and the look of the
	 * night mode the page asked for when it asked for one.
	 */
	saveWaits(): string {
		const l = this.look;
		if (!l) return "the image's look service has reported no look yet";
		if (!l.applied) return `the image's look service is applying the ${l.look} look`;
		const want = this.android === null ? null : this.android === "yes" ? "dark" : "light";
		if (want && want !== l.look) return `Android's night mode is ${this.android}, and the image's look service has not applied the ${want} look yet`;
		return "";
	}

	/** A Save starts: a scheme change waits for its end; resolves once every command asked for has ended. */
	async hold(): Promise<void> {
		this.#held = true;
		await this.#chain;
	}

	/** The Save ended without saving (the session goes on): whether a scheme change waited, which the page asks for now. */
	release(): boolean {
		const late = this.#late;
		this.#held = this.#late = false;
		return late;
	}
}

/** How long the page watches a restored machine's screen once it has been woken (ms). */
export const SCREEN_CHECK_MS = 5000;
/** What the page saw of a restored machine: the renderer's refused commands (vm.gl.stats.gpu.errors), its presents. */
export interface ScreenSample { errors: number | undefined; pictures: number }

/** A machine's screen so far (screenCheck): the renderer's refused commands and presents (not the page's repaints, which a hidden tab does not make). */
export function screenSample(vm: Pick<WorkerKernel, "gl">): ScreenSample {
	const g = vm.gl?.stats.gpu;
	return { errors: g?.errors, pictures: g?.presents ?? 0 };
}

/**
 * Resolves once the page has been visible (`hidden()` false) for `ms` without a break, looked at every `poll` ms: a
 * hidden tab draws nothing, so the screen check waits that time out.
 */
export async function visibleFor(ms: number, hidden: () => boolean, poll = 100): Promise<void> {
	let since = performance.now();
	for (;;) {
		await new Promise((r) => setTimeout(r, poll));
		const now = performance.now();
		if (hidden()) since = now;
		else if (now - since >= ms) return;
	}
}

/** The status line `snapshot` once a restored machine's screen failed its check: the line as it was, then `why`. */
export function screenFailStatus(before: string, why: string): string {
	return `${before}; and its screen failed the check after the resume: ${why}; the link below boots LineageOS fresh`;
}

/**
 * The check after a restore resumes: from the machine's start (`start`) to SCREEN_CHECK_MS after its wake (`end`), the
 * renderer refused none of the guest's commands and a new picture reached the page. A still screen presents nothing,
 * so the wake has SurfaceFlinger composite once (SCANOUT_WAKE). "" if the check passed, else why not.
 */
export function screenCheck(start: ScreenSample, end: ScreenSample): string {
	const why: string[] = [];
	if (end.errors === undefined) why.push("the renderer has no counters");
	else if (end.errors > 0) why.push(`the renderer refused ${end.errors} of Android's GPU commands`);
	if (end.pictures - start.pictures < 1) why.push(`no new picture reached the page within ${SCREEN_CHECK_MS / 1000} s of the scanout wake`);
	return why.join("; ");
}

/**
 * How long the renderer must have run no command and the scanout presented nothing for Android to count as quiet, and
 * the longest wait for it (ms).
 */
const QUIET_IDLE_MS = 500;
const QUIET_WAIT_MS = 5000;
/** The longest wait for the scanout wake's command (ms). */
const WAKE_EXEC_MS = 5000;
/**
 * The scanout wake (wakeAfterSnapshot): SurfaceFlinger composites once (its transaction 1004), so the composer
 * page-flips a frame for the page to draw. A still LineageOS screen presents nothing, so without it a restored one
 * shows no new picture until something on it changes.
 */
export const SCANOUT_WAKE = "service call SurfaceFlinger 1004";
/**
 * After a restore, Android's network renewed (wakeAfterRestore): eth0 down and up, so Android makes a new network and
 * probes it at once. The snapshot is taken with the probe hosts refused (android.ts, androidNet), and LineageOS's
 * browser gets no DNS answer until Android validates: without the renewal a restore waited 254 s for Android's next
 * probe, with it Android validated 2.45 s after the bounce began (2026-12-01). The bounce runs in a subshell that
 * ignores the hangup, and the shell only waits for it: a shell killed at its limit (execWithin: SIGKILL, then the tty
 * server's hangup of its process group) cannot leave eth0 down.
 */
export const NETWORK_RENEW = "(trap '' HUP; ip link set eth0 down; sleep 1; ip link set eth0 up) </dev/null & wait $!";
/** The longest wait for NETWORK_RENEW (ms; it sleeps 1 s). */
const RENEW_EXEC_MS = 10000;

/** vm.exec within `ms`: the program is killed then, and the call gives up even if the guest never answers. */
export async function execWithin(vm: KernelHandle, ms: number, file: string, args: string[]): Promise<ExecResult> {
	const signal = AbortSignal.timeout(ms);
	const run = vm.exec(file, args, { signal });
	run.catch(() => {});
	let timer: ReturnType<typeof setTimeout> | undefined;
	const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("late")), ms + 1000); });
	try {
		return await Promise.race([run, late]);
	} catch (e) {
		if (signal.aborted) throw new Error(`no answer within ${ms / 1000} s`, { cause: e });
		throw e;
	} finally {
		clearTimeout(timer);
	}
}

/** The limits of quietForSnapshot (ms); the tests pass shorter ones. */
export interface QuietLimits { idleMs: number; waitMs: number; wakeMs: number }
const QUIET: QuietLimits = { idleMs: QUIET_IDLE_MS, waitMs: QUIET_WAIT_MS, wakeMs: WAKE_EXEC_MS };

/**
 * Make Android quiet for a snapshot: no guest command, only a wait until the renderer has run no command and the
 * scanout's seq (its presents) has not changed for `idleMs`, within `waitMs`. Every LineageOS save parked this way,
 * at a still screen and in the drawer's motion; a SIGSTOP of SurfaceFlinger and the composer never parks (a stopped
 * task), and turning the display off parked too but took 2.3 s more. Resolves to the undo (wakeAfterSnapshot);
 * rejects, after the undo, if Android did not quieten, with that reason (and the undo's, if it failed too).
 */
export async function quietForSnapshot(vm: KernelHandle, limits: QuietLimits = QUIET): Promise<() => Promise<void>> {
	const undo = () => wakeAfterSnapshot(vm, limits.wakeMs);
	try {
		const gpu = vm.gl?.gpu;
		if (gpu) {
			const t0 = performance.now();
			let n = gpu.stats.commands, seq = gpu.scanout?.seq, since = t0;
			for (;;) {
				await new Promise((res) => setTimeout(res, 50));
				const now = performance.now(), n1 = gpu.stats.commands, seq1 = gpu.scanout?.seq;
				if (n1 !== n || seq1 !== seq) {
					n = n1;
					seq = seq1;
					since = now;
				} else if (now - since >= limits.idleMs) break;
				if (now - t0 > limits.waitMs) throw new Error(`the renderer and the scanout did not go idle for ${limits.idleMs} ms within ${limits.waitMs} ms`);
			}
		}
	} catch (e) {
		const why = (e as Error)?.message ?? String(e);
		const woke = await undo().then(() => "", (u: unknown) => `; and the undo failed: ${(u as Error)?.message ?? u}`);
		throw new Error(`android did not quieten for a snapshot: ${why}${woke}`, { cause: e });
	}
	return undo;
}

/**
 * The undo of quietForSnapshot (after a refused save, or in a page that restored one): the quiet ran no command, so the
 * wake is SCANOUT_WAKE, which makes a still screen present once.
 */
export async function wakeAfterSnapshot(vm: KernelHandle, ms = WAKE_EXEC_MS): Promise<void> {
	let w: ExecResult;
	try {
		w = await execWithin(vm, ms, "sh", ["-c", SCANOUT_WAKE]);
	} catch (e) {
		throw new Error(`the scanout wake did not run: ${(e as Error)?.message ?? e}`, { cause: e });
	}
	if (w.exitCode !== 0) throw new Error(`the scanout wake failed (${`${w.stdout}${w.stderr}`.trim() || `exit ${w.exitCode}`})`);
}

/** The limits of wakeAfterRestore (ms): a wake's and the renewal's, the wake's tries and the pause between them. */
export interface RestoreWakeLimits { wakeMs: number; renewMs: number; tries: number; pauseMs: number }
const RESTORE_WAKE: RestoreWakeLimits = { wakeMs: WAKE_EXEC_MS, renewMs: RENEW_EXEC_MS, tries: 3, pauseMs: 2000 };

/** What wakeAfterRestore did: why the wake failed after its tries, and why the renewal did; "" for each that ran or had nothing to do. */
export interface RestoreWake { wake: string; network: string }

/**
 * A restore's wake (wakeRestored): wakeAfterSnapshot, tried up to `tries` times `pauseMs` apart, then `woke` with why
 * it failed ("" once it ran); then, with a network (`network`: the snapshot's device, which a restore has exactly when
 * the page gives one), NETWORK_RENEW once, whether the wake ran or not: a still screen says nothing of the network.
 * Never rejects: both outcomes are in what it resolves to.
 */
export async function wakeAfterRestore(vm: KernelHandle, network: boolean, woke: (why: string) => void = () => {},
	limits: RestoreWakeLimits = RESTORE_WAKE): Promise<RestoreWake> {
	let wake = "";
	for (let i = 1; ; i++) {
		try {
			await wakeAfterSnapshot(vm, limits.wakeMs);
			wake = "";
			break;
		} catch (e) {
			wake = (e as Error)?.message ?? String(e);
			if (i >= limits.tries) break;
			await new Promise((r) => setTimeout(r, limits.pauseMs));
		}
	}
	woke(wake);
	return { wake, network: network ? await renewNetwork(vm, limits.renewMs) : "" };
}

/** NETWORK_RENEW within `ms`: "" once it ran, else why not. */
async function renewNetwork(vm: KernelHandle, ms: number): Promise<string> {
	let r: ExecResult;
	try {
		r = await execWithin(vm, ms, "sh", ["-c", NETWORK_RENEW]);
	} catch (e) {
		return `Android's network renewal gave no answer: ${(e as Error)?.message ?? e}`;
	}
	return r.exitCode === 0 ? "" : `Android's network was not renewed (${`${r.stdout}${r.stderr}`.trim() || `exit ${r.exitCode}`})`;
}

/**
 * A script's first lines, as root: they set `z` to the one zygote64 whose parent is init and whose owner is root (a child
 * zygote64 has just forked keeps its name for a moment, and an app may name itself so), else say why on stderr and
 * exit 1. What follows reads Android's environment from /proc/$z/environ.
 */
export const ZYGOTE_SH = `set -f
z=
for p in $(pidof zygote64); do
	case "$p" in *[!0-9]*) continue ;; esac
	[ "$(stat -c %u /proc/$p 2>/dev/null)" = 0 ] && grep -q '^PPid:[[:space:]]*1$' /proc/$p/status 2>/dev/null || continue
	[ -z "$z" ] || { echo "more than one zygote64 under init: $z $p" >&2; exit 1; }
	z=$p
done
[ -n "$z" ] || { echo "no zygote64 under init" >&2; exit 1; }`;
