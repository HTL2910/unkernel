// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page's GPU mode, the only mode LineageOS runs in: Android's Mesa draws with its virtio_gpu (virgl)
// driver on /dev/dri/renderD128, rendered by virglrenderer (virgl.mjs, virgl.wasm) on this page's WebGL2, and
// Android's composer (drm_hwcomposer) page-flips on the virtio-gpu scanout, which the page draws as the renderer
// presents it (scanoutPainter, no readback). A snapshot session by default (gl: { snapshots: true }: the renderer
// loads before the boot and gives the guest the fixed capset profile); ?snapshots=0 leaves it out (plain GPU mode, to
// compare with). In a session, saveGpuSnapshot() saves the machine as three files (home.kwsnap.gz, data.kwsparse.gz,
// manifest.json: GpuManifest), which the page restores on a page that serves the same kernel build, image and
// renderer (android-manifest.ts has the restore's checks, and the guest commands that quiet Android for a save and
// wake it after); savePhone() saves it into the browser (Save my phone: format 2, its memory in pieces made on a pool
// of workers, saved-phone.ts), or into Blobs for a download (wasmdroid-file.ts), and the phone runs on; continuePhone() reads such a save back into a snapshot (its
// pieces unpacked on the same pool) and starts it (Continue my phone).
import type { GlOptions } from "../../js/core/gl.ts";
import type { GpuRenderer } from "../../js/core/gl-gpu.ts";
import type { KernelHandle } from "../../js/core/instance.ts";
import { KWSPARSE_MAGIC, gzipBlob } from "../../js/core/kwsparse.ts";
import { encodeSnapshot, newSnapshotMemory, type KernelSnapshot, type SnapshotHoldDecision } from "../../js/core/snapshot.ts";
import { decodeHead, headParts, pieceRanges, snapshotOf } from "../../js/core/snapshot-pieces.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import {
	DATA_RAW_MAX, GPU_DATA, HEAD_RAW_MAX, MiB, NotRestored, SAVE_FORMAT, SNAPSHOT_FORMAT, alongside, buildIdOf, checkSaveManifest, dataRawBytes, quietForSnapshot, readScheme,
	savedSnapshotMismatch, schemeRefusal, sha256Hex, short, type GpuManifestPart, type LookSeen, type ManifestFile, type Night, type QuietLimits, type SaveManifest, type Scheme,
	type Served,
} from "./android-manifest.ts";
import { DamagedPiece, packPieces, poolSize, unpackPieces } from "./save-pool.ts";
import { gunzipAtMost } from "./save-pool-worker.ts";
import { NoStore, beginSave, roomFor, savedFile, type SaveWriter } from "./saved-phone.ts";
import { gpuOk, type GpuCheck, type SavedGpu } from "./wasmdroid-report.ts";
import { roomLine, saveDataTooBig, saveGpuTooBig } from "./wasmdroid-text.ts";

/** What the page learnt of GPU mode: the WebGL2 implementation, the guest's GLES line, the capset profile. */
export type AndroidGpuFacts = { renderer: string; guestGles: string; profile: 0 | 1 };

/**
 * LineageOS's command line (its virtio device words; its PID 1, the image's own kw-init, mounts selinuxfs and runs
 * init's selinux_setup itself). kwinput.touch=1, a kernel parameter (before `--`), makes kwinput's tablet Android's
 * touchscreen (android-input.ts).
 */
export const LINEAGE_CMDLINE = "console=hvc0 rdinit=/init printk.devkmsg=on kwinput.touch=1 -- androidboot.hardware=virtio androidboot.selinux=permissive " +
	"androidboot.verifiedbootstate=orange androidboot.lcd_density=320 androidboot.hwui_renderer=skiagl androidboot.nobootanim=1";

/**
 * LINEAGE_CMDLINE for a boot whose visitor wants `night` (nightOf's; null: a restore, whose look is its snapshot's,
 * or no scheme, the image's default, dark): androidboot.kw_look names the look a fresh data disk starts in, set before
 * SystemUI and the launcher start (guest/distro/android, look.sh first). `dpi` is the screen's density (LINEAGE_CMDLINE's is 320).
 */
export function lineageCmdline(night: Night | null, dpi = 320): string {
	const base = dpi === 320 ? LINEAGE_CMDLINE : LINEAGE_CMDLINE.replace("androidboot.lcd_density=320", `androidboot.lcd_density=${dpi}`);
	return night ? `${base} androidboot.kw_look=${night.mode === "yes" ? "dark" : "light"}` : base;
}

export type ScanoutGpu = Pick<GpuRenderer, "drawFrame"> & {
	drawFrameBitmap?: (ctx: ImageBitmapRenderingContext, force?: boolean) => boolean | null;
};

/**
 * The painter of the scanout, called once an animation frame: the renderer's latest present drawn into `ctx`
 * (`drawFrameBitmap` when `ctx` is an `ImageBitmapRenderingContext` and the renderer provides it, else `drawFrame`:
 * an ImageBitmap, no readback), forced until one has been drawn. Gives drawFrame's answer: true for a new present
 * drawn (a new picture), false for none, null while no 3D resource is on the scanout (kwfb's frames then, as before
 * Android's first page flip).
 */
export function scanoutPainter(ctx: CanvasRenderingContext2D | ImageBitmapRenderingContext): (gpu: ScanoutGpu | undefined) => boolean | null {
	let force = true;
	const isBitmap = typeof (ctx as ImageBitmapRenderingContext).transferFromImageBitmap === "function";
	return (gpu) => {
		if (!gpu) return null;
		const drew = isBitmap && typeof gpu.drawFrameBitmap === "function"
			? gpu.drawFrameBitmap(ctx as ImageBitmapRenderingContext, force)
			: gpu.drawFrame(ctx as CanvasRenderingContext2D, force);
		if (drew) force = false;
		return drew;
	};
}

/**
 * createKernel's `gl`: the module, and a snapshot session unless `snapshots` is false. No vtest forwarder: Android
 * draws through virtio-gpu (/dev/dri/renderD128) and has no vtest client.
 */
export function gpuGl(module: URL, snapshots: boolean): GlOptions {
	return snapshots ? { module, snapshots: true, forwarder: false } : { module, forwarder: false };
}

/** manifest.json of a snapshot (android-manifest.ts Manifest reads it). */
export interface GpuManifest {
	format: typeof SNAPSHOT_FORMAT;
	made: string;
	fingerprint: string;
	cpus: number;
	memoryMiB: number;
	display: { width: number; height: number; dpi: number };
	/**
	 * The look the snapshot holds: Android's night mode, read from the guest before the quiet (readScheme), once the
	 * image's look service has that look in place (schemeRefusal); left out when the night mode names none.
	 */
	scheme?: Scheme;
	devices: string[];
	network: { mac: number[]; wispNames: number } | null;
	kernel: ManifestFile;
	snapshot: ManifestFile & { encoding: "gzip"; rawSize: number };
	data: ManifestFile & { name: string; version: string; uid: string; gen: number; diskSize: number; blocks: number };
	distro: ManifestFile;
	gpu: GpuManifestPart;
}

/**
 * What the save needs besides the machine: the kernel, the image and the renderer the session booted (the page's
 * own), its screen's size, the time to its home screen.
 */
export interface GpuSaveContext {
	kernel: ManifestFile;
	distro: ManifestFile;
	gl: Served["gl"];
	screen: { width: number; height: number; dpi: number };
	homeMs: number;
	/** What the image's look service reported last (lookLine), when the save reads the night mode. */
	look: () => LookSeen | null;
	/**
	 * The look service woken (android-look-loop.ts wakeLookLoop), when the night mode the save reads is not the look it
	 * reported or applies: its next check is the switch itself, not up to 20 s away. Before the refusal; its failure is ignored.
	 */
	wakeLook?: () => Promise<unknown>;
	/** Each stage of the save, for the status line. */
	stage: (what: string) => void;
	/**
	 * Awaited once the look check passed (a refused save leaves it alone) and before the quiet: the page ends the root
	 * terminal's shell there (android-term.ts end, within END_MS), so neither it nor a process of its session is in the
	 * snapshot.
	 */
	beforeSnapshot?: () => Promise<void>;
}

/**
 * What saveGpuSnapshot() and savePhone() measured (ms since the click, or of a stage; bytes), and the look they read
 * (`scheme`: the manifest's, or why it has none); `shellMs`, the wait for beforeSnapshot (the terminal's shell).
 * savePhone's: `piecesMs` (the hold: the head and the pieces), `continueMs` (when the phone went on), `pausedMs` (how
 * long it waited), `dataMs`, `commitMs`, `pieces`, `wake` (why the wake after the pause failed, "" when it ran).
 */
export interface GpuSaveFacts {
	scheme?: string; schemeMs?: number; shellMs?: number;
	quietMs?: number; pointMs?: number; exportMs?: number; encodeMs?: number; gzipMs?: number; hashMs?: number; totalMs?: number;
	piecesMs?: number; continueMs?: number; pausedMs?: number; dataMs?: number; commitMs?: number; pieces?: number; wake?: string;
	rawBytes?: number; snapshotBytes?: number; dataBytes?: number; memoryBytes?: number; freeBytes?: number; blobBytes?: number;
}

/** A save's refusal for a look not in place (schemeRefusal's `why`): the look service woken first when the night mode read is not its look. */
async function refuseLook(ctx: GpuSaveContext, scheme: Scheme | null, why: string): Promise<never> {
	if (scheme && ctx.look()?.look !== scheme) await ctx.wakeLook?.().catch(() => {});
	throw new Error(why);
}

/** gzip (CompressionStream) of large ArrayBuffer-backed arrays, one after another, read in 4 MiB views: no second copy of them. */
function gzipBytes(parts: Uint8Array[], onBytes: (n: number) => void = () => {}): Promise<Blob> {
	let i = 0, off = 0, sent = 0;
	const src = new ReadableStream<Uint8Array<ArrayBuffer>>({
		pull(ctl) {
			while (i < parts.length && off >= parts[i]!.length) [i, off] = [i + 1, 0];
			if (i >= parts.length) return ctl.close();
			const p = parts[i]! as Uint8Array<ArrayBuffer>, n = Math.min(p.length - off, 4 << 20);
			ctl.enqueue(p.subarray(off, off + n));
			off += n;
			onBytes((sent += n));
		},
	});
	return new Response(src.pipeThrough(new CompressionStream("gzip"))).blob();
}

/** The data disk's record in a snapshot (store kwdisk:android-gpu1): its uid and size from the store's identity. */
function dataDiskOf(snap: KernelSnapshot): { uid: string; gen: number; size: number } {
	const name = `kwdisk:${GPU_DATA.name}-${GPU_DATA.version}`;
	const d = snap.disks.find((x) => x.name === name);
	const m = d && / size=(\d+) bs=4096 uid=([0-9a-f]+)$/.exec(d.identity);
	if (!d || !m) throw new Error(`the snapshot has no data disk ${name} with a uid (${JSON.stringify(snap.disks.map((x) => x.identity))})`);
	return { uid: m[2]!, gen: d.gen, size: Number(m[1]) };
}

/** A snapshot's gpu part: the session's renderer and GLES line, the renderer the page served (`gl`), the timings. */
export function gpuManifestPart(facts: AndroidGpuFacts, gl: Served["gl"], timings: { homeMs: number; saveMs: number }): GpuManifestPart {
	return { profile: 1, renderer: facts.renderer, guestGles: facts.guestGles, virgl: gl.virgl, glue: gl.glue, timings, display: "scanout" };
}

/**
 * Save this session, for a restore elsewhere: the look Android is in (readScheme, the manifest's `scheme`; refused
 * while the look service has not put it in place: schemeRefusal), then ctx.beforeSnapshot (the terminal's shell ends),
 * then quietForSnapshot(), then a snapshot with
 * `commit` and `hold` (dropCaches), so the guest stays at its consistent point until every file is made. The commit
 * exports the data disk (its content at that point); the hold encodes the snapshot, gzips both (CompressionStream),
 * hashes them (SHA-256) and builds the manifest, then stops the machine. A refusal at the point, a failed export, or a
 * failure while the files are made lets the guest go on: the quiet's undo runs (the scanout wake) and the reason is
 * thrown. Resolves once the machine has stopped at the snapshot (this session has ended); the caller downloads the
 * files.
 */
export async function saveGpuSnapshot(vm: WorkerKernel, gpu: AndroidGpuFacts, ctx: GpuSaveContext, facts: GpuSaveFacts = {}): Promise<{ snapshot: Blob; data: Blob; manifest: GpuManifest }> {
	const t0 = performance.now();
	const since = () => performance.now() - t0;
	if (!vm.gl?.gpu?.snapshots) throw new Error("this session is not a GPU snapshot session (?snapshots=0)");
	// The look the snapshot holds, from the guest: a restore switches the night mode only when the visitor's differs.
	// The night mode is that look only once the look service has it in place: no save before.
	ctx.stage("reading Android's night mode (the look the snapshot is saved in)");
	const { scheme, why: unread } = await readScheme(vm);
	facts.scheme = scheme ?? unread;
	facts.schemeMs = Math.round(since());
	const early = schemeRefusal({ scheme }, ctx.look());
	if (early) await refuseLook(ctx, scheme, early);
	await ctx.beforeSnapshot?.();
	facts.shellMs = Math.round(since() - facts.schemeMs);
	ctx.stage("quieting Android: waiting for the renderer and the scanout to idle");
	const undo = await quietForSnapshot(vm);
	facts.quietMs = Math.round(since() - facts.schemeMs - facts.shellMs);
	ctx.stage("parking the guest and copying its memory");
	let parts: BlobPart[] = [], blocks = 0, made: { snapshot: Blob; data: Blob; manifest: GpuManifest } | undefined, failed: unknown;
	const build = async (snap: KernelSnapshot): Promise<{ snapshot: Blob; data: Blob; manifest: GpuManifest }> => {
		const disk = dataDiskOf(snap);
		let t = performance.now();
		ctx.stage(`encoding the snapshot (${MiB(snap.memory.byteLength - (snap.freeBytes ?? 0))} MiB in use)`);
		let raw: Uint8Array<ArrayBuffer> | null = encodeSnapshot(snap) as Uint8Array<ArrayBuffer>;
		const rawSize = raw.byteLength;
		facts.encodeMs = Math.round(performance.now() - t);
		t = performance.now();
		let shown = 0;
		const snapshot = await gzipBytes([raw], (n) => {
			if (n - shown < 64 << 20 && n < rawSize) return;
			shown = n;
			ctx.stage(`compressing the snapshot: ${MiB(n)} of ${MiB(rawSize)} MiB`);
		});
		raw = null;
		ctx.stage("compressing the data disk");
		const data = await gzipBlob(parts);
		parts = [];
		facts.gzipMs = Math.round(performance.now() - t);
		t = performance.now();
		ctx.stage(`hashing ${MiB(snapshot.size + data.size)} MiB`);
		const snapSha = await sha256Hex(snapshot), dataSha = await sha256Hex(data);
		facts.hashMs = Math.round(performance.now() - t);
		const net = snap.devices.network;
		const manifest: GpuManifest = {
			format: SNAPSHOT_FORMAT,
			made: new Date().toISOString(),
			fingerprint: snap.fingerprint, cpus: snap.cpus ?? 1, memoryMiB: snap.memory.byteLength / 1048576,
			display: ctx.screen,
			...(scheme ? { scheme } : {}),
			devices: Object.keys(snap.devices),
			network: net ? { mac: [...net.mac], wispNames: (net.backend as { names?: unknown[] } | undefined)?.names?.length ?? 0 } : null,
			kernel: ctx.kernel,
			snapshot: { file: "home.kwsnap.gz", encoding: "gzip", size: snapshot.size, rawSize, sha256: snapSha },
			data: { file: "data.kwsparse.gz", size: data.size, sha256: dataSha, name: GPU_DATA.name, version: GPU_DATA.version, uid: disk.uid, gen: disk.gen, diskSize: disk.size, blocks },
			distro: ctx.distro,
			gpu: gpuManifestPart(gpu, ctx.gl, { homeMs: Math.round(ctx.homeMs), saveMs: Math.round(since()) }),
		};
		Object.assign(facts, { rawBytes: rawSize, snapshotBytes: snapshot.size, dataBytes: data.size, totalMs: Math.round(since()) });
		return { snapshot, data, manifest };
	};
	try {
		await vm.snapshot({
			dropCaches: true,
			commitTimeoutMs: 60000,
			// At the snapshot point: the data disk as the snapshot has it (nothing runs until the hold decides).
			commit: async (snap) => {
				facts.pointMs = Math.round(since() - facts.schemeMs! - facts.shellMs! - facts.quietMs!);
				Object.assign(facts, { memoryBytes: snap.memory.byteLength, freeBytes: snap.freeBytes ?? 0, blobBytes: snap.gpu?.byteLength ?? 0 });
				ctx.stage(`copied ${MiB(snap.memory.byteLength)} MiB (${MiB(snap.freeBytes ?? 0)} MiB free left out); exporting the data disk`);
				const t = performance.now();
				dataDiskOf(snap);
				({ parts, blocks } = await vm.exportDisk(0));
				facts.exportMs = Math.round(performance.now() - t);
			},
			hold: async (snap): Promise<SnapshotHoldDecision> => {
				try {
					made = await build(snap);
					return "stop";
				} catch (e) {
					failed = e;
					return "continue";
				}
			},
		});
	} catch (e) {
		failed ??= e;
	}
	// Made while the guest waited, and the hold stopped it there: the files are the machine at its snapshot.
	if (made) return made;
	failed ??= new Error("the snapshot ended before its files were made");
	const why = ((failed as Error)?.message ?? String(failed)).replace(/^snapshot: /, "");
	const woke = await undo().then(() => "", (u: unknown) => `; and its wake failed: ${(u as Error)?.message ?? u}`);
	throw new Error(`${why}${woke}`, { cause: failed });
}

/** Why savePhone wrote nothing: this browser keeps too little room for the save (`free`, `need`: bytes; the message is roomLine's). */
export class NoRoom extends Error {
	readonly free: number;
	readonly need: number;
	constructor(free: number, need: number) {
		super(roomLine(free, need));
		this.name = "NoRoom";
		this.free = free;
		this.need = need;
	}
}

/** A saved phone's files in its slot (saved-phone.ts): the head, the memory's pieces in order, the data disk. */
const HEAD_FILE = "head.kwsnap.gz", DATA_FILE = "data.kwsparse.gz";
const pieceFile = (i: number) => `piece-${String(i).padStart(3, "0")}.gz`;

/**
 * What savePhone needs besides saveGpuSnapshot's: the page's release, the phone's id, the GPU facts the session's guest
 * saw (gpuSaved), the size of the browser's saved phone if there is one (the room a new save needs; without one, a third
 * of the memory in use), `goesOn`, called once the guest runs again, and `into`: where the files go instead of the
 * browser's saved phone (wasmdroid-file.ts blobSave, for a download; the browser's room is not asked then).
 */
export type PhoneSaveContext = GpuSaveContext & { release: string; phoneId: string; gpuSaved: SavedGpu; previousBytes?: number; goesOn?: () => void; into?: () => Promise<SaveWriter> };

/** savePhone's seams, for the tests: the OPFS root and its estimate, the pool's workers and cores, the quiet's limits, the chunks of a piece. */
export interface SaveSeams { root?: FileSystemDirectoryHandle; estimate?: () => Promise<StorageEstimate>; spawn?: () => Worker; cores?: number; quiet?: QuietLimits; pieceChunks?: number }

/**
 * Save my phone: the session into the browser's saved phone (saved-phone.ts), and the phone runs on. As
 * saveGpuSnapshot: the look Android is in (readScheme; refused until the look service has it in place), ctx.beforeSnapshot
 * (the terminal's shell ends), quietForSnapshot(),
 * then a snapshot with `commit` (the data disk exported at its point) and `hold`, in place (inPlace, dropCaches): the
 * memory is the parked kernel's own, read without a copy while the guest waits. The hold refuses a head over
 * HEAD_RAW_MAX (the GPU's state) or a data disk over DATA_RAW_MAX in plain words, checks the browser's room (roomFor;
 * too little throws NoRoom before anything is written), begins the save beside the saved one (beginSave), puts the head
 * (gzipped from its parts: the GPU's state is not copied) and the memory's pieces, each made on the pool of workers
 * (packPieces, poolSize of this computer's cores) and put as it is done, and answers "continue": the guest waits only
 * while the pieces are made. A machine that ends meanwhile (the hold's signal) stops the pool, and nothing goes on
 * before the hold has settled. Then, while it runs, the wake (wakeAfterSnapshot), the data disk gzipped and put, and the
 * manifest, checked as a loaded one is, committed: the save is the browser's from then on. Any failure aborts the new
 * save (the saved phone stays as it was), the guest goes on, and the reason is thrown; the browser's storage that is
 * full or unavailable throws NoRoom too. Resolves to the manifest; nothing keeps the snapshot, whose memory is the
 * kernel's. With ctx.into the same save goes to that writer instead (no room asked; the browser's saved phone untouched).
 */
export async function savePhone(vm: WorkerKernel, gpu: AndroidGpuFacts, ctx: PhoneSaveContext, facts: GpuSaveFacts = {}, seams: SaveSeams = {}): Promise<SaveManifest> {
	const t0 = performance.now();
	const since = () => Math.round(performance.now() - t0);
	if (!vm.gl?.gpu?.snapshots) throw new Error("this session is not a GPU snapshot session (?snapshots=0)");
	ctx.stage("reading Android's night mode (the look the snapshot is saved in)");
	const { scheme, why: unread } = await readScheme(vm);
	facts.scheme = scheme ?? unread;
	const schemeMs = (facts.schemeMs = since());
	const early = schemeRefusal({ scheme }, ctx.look());
	if (early) await refuseLook(ctx, scheme, early);
	await ctx.beforeSnapshot?.();
	const shellMs = (facts.shellMs = since() - schemeMs);
	ctx.stage("quieting Android: waiting for the renderer and the scanout to idle");
	const undo = await quietForSnapshot(vm, seams.quiet);
	const quietMs = (facts.quietMs = since() - schemeMs - shellMs);
	ctx.stage("pausing the phone and exporting its data disk");
	let parts: BlobPart[] = [], blocks = 0, failed: unknown, need = 0;
	let save: SaveWriter | undefined, head: SaveManifest["head"] | undefined, pieces: SaveManifest["pieces"] = [];
	let point: { build: string; cpus: number; memoryMiB: number; disk: ReturnType<typeof dataDiskOf>; made: string } | undefined;
	let holding: Promise<SnapshotHoldDecision> | undefined;
	// The guest waits here while its memory, read in place, becomes the save's pieces.
	const hold = async (snap: KernelSnapshot, signal: AbortSignal): Promise<SnapshotHoldDecision> => {
		const t = performance.now();
		try {
			const ranges = pieceRanges(snap.memory.byteLength, seams.pieceChunks);
			const headRaw = headParts(snap, ranges.length);
			const headBytes = headRaw.reduce((n, p) => n + p.length, 0);
			if (headBytes > HEAD_RAW_MAX) throw new Error(saveGpuTooBig(headBytes, HEAD_RAW_MAX));
			if (dataRawBytes(blocks) > DATA_RAW_MAX) throw new Error(saveDataTooBig(dataRawBytes(blocks), DATA_RAW_MAX));
			const inUse = snap.memory.byteLength - (snap.freeBytes ?? 0);
			if (!ctx.into) {
				const guess = ctx.previousBytes ?? Math.ceil(inUse / 3);
				need = Math.ceil(guess * 1.1);
				const room = await roomFor(guess, seams.estimate);
				if (!room.ok) throw new NoRoom(room.free, need);
			}
			point = { build: buildIdOf(snap.fingerprint), cpus: snap.cpus ?? 1, memoryMiB: snap.memory.byteLength / 1048576, disk: dataDiskOf(snap), made: new Date().toISOString() };
			save = await (ctx.into ? ctx.into() : beginSave(seams.root));
			const gz = await gzipBytes(headRaw);
			head = { file: HEAD_FILE, size: gz.size, sha256: await sha256Hex(gz), rawSize: headBytes };
			await save.put(HEAD_FILE, gz);
			const workers = poolSize(seams.cores ?? navigator.hardwareConcurrency), made: SaveManifest["pieces"] = [];
			ctx.stage(`compressing the memory (${MiB(inUse)} MiB in use) in ${ranges.length} pieces on ${workers} workers`);
			await packPieces(snap.memory, snap.freePages ?? null, ranges, {
				workers, signal,
				...(seams.spawn ? { spawn: seams.spawn } : {}),
				progress: (n, total) => ctx.stage(`compressing the memory: piece ${n} of ${total} on ${workers} workers`),
				put: async (p) => {
					const file = pieceFile(p.index);
					await save!.put(file, p.gz);
					made[p.index] = { file, size: p.gz.length, sha256: p.sha256, first: p.range.first, end: p.range.end, rawSize: p.rawBytes };
				},
			});
			pieces = made;
		} catch (e) {
			failed = e;
		}
		facts.piecesMs = Math.round(performance.now() - t);
		facts.continueMs = since();
		return "continue";
	};
	try {
		await vm.snapshot({
			dropCaches: true,
			inPlace: true,
			commitTimeoutMs: 60000,
			// At the snapshot point: the data disk as the snapshot has it (a copy, which stays right after the guest goes on).
			commit: async (snap) => {
				facts.pointMs = since() - schemeMs - shellMs - quietMs;
				Object.assign(facts, { memoryBytes: snap.memory.byteLength, freeBytes: snap.freeBytes ?? 0, blobBytes: snap.gpu?.byteLength ?? 0 });
				const t = performance.now();
				dataDiskOf(snap);
				({ parts, blocks } = await vm.exportDisk(0));
				facts.exportMs = Math.round(performance.now() - t);
			},
			hold: (snap, signal) => (holding = hold(snap, signal)),
		});
	} catch (e) {
		failed ??= e;
	}
	// A machine that ended during the hold settles the snapshot at once; the hold (its pool stopped by the signal) ends after.
	await holding;
	// The guest runs again: after the hold's "continue", or a snapshot that gave up.
	facts.pausedMs = (facts.continueMs ?? since()) - schemeMs - shellMs - quietMs;
	ctx.goesOn?.();
	const woke = undo().then(() => "", (u: unknown) => String((u as Error)?.message ?? u));
	let manifest: SaveManifest;
	try {
		if (failed) throw failed;
		if (!save || !head || !point) throw new Error("the snapshot ended before its pieces were made");
		let t = performance.now();
		ctx.stage("the phone runs on; compressing its data disk");
		const data = await gzipBlob(parts);
		parts = [];
		const dataFile = { file: DATA_FILE, size: data.size, sha256: await sha256Hex(data), name: GPU_DATA.name, version: GPU_DATA.version, uid: point.disk.uid, gen: point.disk.gen, diskSize: point.disk.size, blocks };
		await save.put(DATA_FILE, data);
		facts.dataMs = Math.round(performance.now() - t);
		t = performance.now();
		ctx.stage("writing the save");
		const bytes = head.size + pieces.reduce((n, p) => n + p.size, 0) + data.size;
		manifest = checkSaveManifest({
			format: SAVE_FORMAT, release: ctx.release,
			build: { kernel: point.build, image: ctx.distro.sha256, virgl: ctx.gl.virgl.sha256, glue: ctx.gl.glue.sha256 },
			phoneId: ctx.phoneId, made: point.made, cpus: point.cpus, memoryMiB: point.memoryMiB, display: ctx.screen,
			...(scheme ? { scheme } : {}), gpuSaved: ctx.gpuSaved, head, pieces, data: dataFile, kernel: ctx.kernel, distro: ctx.distro,
			gpu: gpuManifestPart(gpu, ctx.gl, { homeMs: Math.round(ctx.homeMs), saveMs: since() }), bytes,
		} satisfies SaveManifest);
		await save.commit(manifest);
		facts.commitMs = Math.round(performance.now() - t);
		Object.assign(facts, { pieces: pieces.length, rawBytes: head.rawSize + pieces.reduce((n, p) => n + p.rawSize, 0), snapshotBytes: bytes - data.size, dataBytes: data.size });
	} catch (e) {
		await save?.abort().catch(() => {});
		const wake = (facts.wake = await woke);
		if (e instanceof NoRoom) throw e;
		// The browser's storage filled up, or is not there, while the estimate said there was room: the room line.
		if (!ctx.into && ((e as Error)?.name === "QuotaExceededError" || e instanceof NoStore)) throw new NoRoom((await roomFor(0, seams.estimate)).free, need);
		const why = String((e as Error)?.message ?? e).replace(/^snapshot: /, "");
		throw new Error(`${why}${wake ? `; and its wake failed: ${wake}` : ""}`, { cause: e });
	}
	facts.wake = await woke;
	facts.totalMs = since();
	return manifest;
}

/** What continuePhone needs of the page: its network, the GPU check, the data disk's seed and the machine's start; `stage` says each step. */
export interface ContinueContext<T> {
	/** This page has a network (?wisp=): the saved snapshot must have a network device exactly then. */
	net: boolean;
	/** This device's GPU against the save's GPU facts (checkGpuAgainst's answer; null: not checked). */
	gpu: () => Promise<GpuCheck | null>;
	/** The data disk seeded from the save's data file, gunzipped (its kwsparse image: importDataDisk with its uid, generation and size). */
	seed: (bytes: Uint8Array<ArrayBuffer>, data: SaveManifest["data"]) => Promise<unknown>;
	/** The machine restored from the snapshot. */
	start: (snap: KernelSnapshot) => Promise<T>;
	stage: (what: string) => void;
}

/** continuePhone's seams, for the tests: the OPFS root, the pool's workers and cores, the memory's allocation. */
export interface ContinueSeams { root?: FileSystemDirectoryHandle; spawn?: () => Worker; cores?: number; memory?: (bytes: number) => Uint8Array }

/** A saved phone's file `f` (a Blob of the store), refused ("manifest") unless its size and SHA-256 are the manifest's (`want`). */
async function savedBytes(f: Blob, want: ManifestFile, what: string): Promise<Uint8Array<ArrayBuffer>> {
	if (f.size !== want.size) throw new NotRestored("manifest", `the saved phone's ${what} is ${f.size} bytes, its manifest says ${want.size}`);
	const bytes = new Uint8Array(await f.arrayBuffer());
	const got = await sha256Hex(bytes);
	if (got !== want.sha256) throw new NotRestored("manifest", `the saved phone's ${what} has sha256 ${short(got)}, its manifest says ${short(want.sha256)}`);
	return bytes;
}

/** A saved phone's data disk file (`gz`, checked) gunzipped to the kwsparse image of its blocks, exactly: no more is unpacked, and another length or a non-kwsparse image is refused ("manifest"). */
async function savedDisk(gz: Uint8Array<ArrayBuffer>, d: SaveManifest["data"]): Promise<Uint8Array<ArrayBuffer>> {
	const want = dataRawBytes(d.blocks);
	const raw = await written(() => gunzipAtMost(gz, want, "the saved phone's data disk"));
	if (raw.length !== want) throw new NotRestored("manifest", `the saved phone's data disk unpacks to ${raw.length} bytes, its ${d.blocks} blocks make ${want}`);
	// Another gzip layer would be unpacked again, unbounded, by importDataDisk.
	if (new TextDecoder().decode(raw.subarray(0, KWSPARSE_MAGIC.length)) !== KWSPARSE_MAGIC) throw new NotRestored("manifest", "the saved phone's data disk is not a kwsparse image");
	return raw as Uint8Array<ArrayBuffer>;
}

/** `f`, whose failure is a saved file of the right SHA-256 that does not unpack: refused ("manifest"), but for memory the browser could not allocate. */
async function written<T>(f: () => Promise<T> | T): Promise<T> {
	try {
		return await f();
	} catch (e) {
		const why = String((e as Error)?.message ?? e);
		throw /allocation failed|out of memory/i.test(why) ? e : new NotRestored("manifest", why.replace(/^(save|snapshot): /, ""), e);
	}
}

/** Why this device's GPU (`gpu`: the check against a save's GPU facts) cannot run the saved phone ("mismatch"), else null. */
export function gpuRefusal(gpu: GpuCheck | null): NotRestored | null {
	return gpuOk(gpu) ? null : new NotRestored("mismatch", `this device's GPU cannot run the saved phone: ${gpu!.error ?? gpu!.diffs?.join("; ") ?? "its capsets differ"} (${gpu!.renderer})`);
}

/**
 * Continue my phone: the browser's saved phone (`saved`, readSaved's) started again. This device's GPU must cover the
 * save's GPU facts (ctx.gpu; refused, "mismatch", when it does not); the head (its SHA-256, then gunzipped to its raw
 * size) must be the manifest's machine, of this page's network (savedSnapshotMismatch), all before the memory is
 * allocated: a shared one of the save's size (newSnapshotMemory, shared at every size, so the pool's workers and then
 * the kernel worker take it by reference). Then its pieces are unpacked into it on poolSize() workers (each piece's
 * SHA-256 checked) while the data disk's file, checked and gunzipped to exactly the image its blocks make (no more is
 * unpacked), seeds the data disk (ctx.seed), and ctx.start restores the machine from the snapshot. A file that is not
 * its manifest's (a SHA-256, bytes that do not unpack) is refused ("manifest": a second try reads the same). Rejects
 * with the first failure; it writes nothing to the saved phone, which stays as it is.
 */
export async function continuePhone<T>(saved: { manifest: SaveManifest; slot: "a" | "b" }, ctx: ContinueContext<T>, seams: ContinueSeams = {}): Promise<T> {
	const m = saved.manifest;
	const file = (name: string) => savedFile(saved.slot, name, seams.root);
	ctx.stage("checking this device's GPU against the saved phone's");
	const refused = gpuRefusal(await ctx.gpu());
	if (refused) throw refused;
	ctx.stage("reading its head");
	const gzHead = await savedBytes(await file(m.head.file), m.head, "head");
	const raw = await written(() => gunzipAtMost(gzHead, m.head.rawSize, "the saved phone's head"));
	if (raw.length !== m.head.rawSize) throw new NotRestored("manifest", `the saved phone's head unpacks to ${raw.length} bytes, its manifest says ${m.head.rawSize}`);
	const head = await written(() => decodeHead(raw));
	const bytes = m.memoryMiB * 1048576;
	if (head.memoryBytes !== bytes || head.pieces !== m.pieces.length)
		throw new NotRestored("manifest", `the saved phone's head is of ${MiB(head.memoryBytes)} MiB in ${head.pieces} pieces, its manifest says ${m.memoryMiB} MiB in ${m.pieces.length}`);
	const other = savedSnapshotMismatch(m, head.snapshot, ctx.net);
	if (other) throw other;
	ctx.stage(`allocating its memory (${m.memoryMiB} MiB)`);
	const memory = (seams.memory ?? ((n: number) => newSnapshotMemory(n, true)))(bytes);
	const workers = poolSize(seams.cores ?? navigator.hardwareConcurrency);
	ctx.stage(`unpacking its memory in ${m.pieces.length} pieces on ${workers} workers, and seeding its data disk`);
	const seeded = (async () => ctx.seed(await savedDisk(await savedBytes(await file(m.data.file), m.data, "data disk"), m.data), m.data))();
	await alongside([seeded], () => unpackPieces(memory, m.pieces.map((p) => ({ range: { first: p.first, end: p.end }, blob: () => file(p.file), sha256: p.sha256 })), {
		workers,
		...(seams.spawn ? { spawn: seams.spawn } : {}),
		progress: (n, total) => ctx.stage(`unpacking its memory: piece ${n} of ${total} on ${workers} workers`),
	})).catch((e: unknown) => {
		throw e instanceof DamagedPiece ? new NotRestored("manifest", e.message.replace(/^save: /, "the saved phone's "), e) : e;
	});
	ctx.stage("starting it");
	return ctx.start(snapshotOf(head, memory));
}

/** The GLES line of the guest's `dumpsys SurfaceFlinger` (its GL vendor, renderer and version), "" if it has none. */
export async function guestGles(vm: KernelHandle): Promise<string> {
	const r = await vm.exec("sh", ["-c", "dumpsys SurfaceFlinger | grep -m 1 -E '^ *GLES:'"]);
	return `${r.stdout}`.trim();
}

/** The status line `gpu`: the host renderer, the capset profile, and the renderer's counters. */
export function gpuStatus(vm: KernelHandle, gpu: AndroidGpuFacts): string {
	const gl = vm.gl;
	if (!gl?.gpu) return "no 3D renderer: the device is 2D";
	const st = gl.status, g = gl.stats.gpu;
	const renderer = gpu.renderer || `renderer ${st.state}${st.error ? `: ${st.error}` : ""}`;
	const session = gpu.profile ? "capset profile 1 (snapshot session)" : "no capset profile (no snapshot session)";
	const counts = g ? `; ${g.presents} presents, ${g.reads} readbacks, ${g.errors} errors${g.lastError ? ` (last: ${g.lastError})` : ""}${g.contextLost ? "; WebGL2 context lost" : ""}` : "";
	return `${renderer}; ${session}${counts}`;
}
