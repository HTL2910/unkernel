// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// Machine snapshots: what Kernel.snapshot() returns and KernelConfig.restore
// takes, and a compact byte encoding of it.
//
// The kernel parks every task at a point where all of its state is in
// memory (arch/wasm/kernel/park.c), so a snapshot is the memory plus a few
// host values. Disks are not copied: the snapshot records each disk's
// identity and write generation (BlockDevice.snapshotState, core/block.ts),
// and a restore refuses disks that changed since. The other devices keep
// their host side's state (DeviceSnapshots): what the kernel told the host
// once (an attachment, an open mask, a stream state), which a restored
// kernel does not tell again. Connections do not survive: the kernel
// resets its vsock connections after a restore (kwvsock), and the network
// stack answers TCP segments of flows it does not know with RST; the names
// its backend handed out do (Wisp's fake addresses), so the guest's cached
// DNS answers and its new connections reach the same hosts. Detachable
// terminal sessions (tty.ts) do: the guest keeps them through that reset,
// and the snapshot lists them (`ttys`) for attach().

import type { BlockDevice, DiskSnapshotState } from "./block.ts";
import type { CameraSnapshot } from "./camera.ts";
import { MAX_CPUS } from "./cpu.ts";
import type { DisplaySnapshot } from "./display.ts";
import type { VirglDeviceState } from "./gl-gpu.ts";
import type { InputSnapshot } from "./input.ts";
import type { ShmSnapshot } from "./shm.ts";
import type { SerialSnapshot } from "./serial.ts";
import type { BluetoothSnapshot } from "./bluetooth.ts";
import type { UsbSnapshot } from "./usb.ts";
import type { SoundSnapshot } from "./sound.ts";
import type { TtySessionSnapshot } from "./tty.ts";
import type { VirtioTransportSnapshot } from "./virtio.ts";
import type { VsockSnapshot } from "./vsock.ts";
import { hasSimd } from "./simd.ts";
import { isZeroBytes } from "./zero-scan.ts";

/**
 * The host side of each device the machine had. A key is present when the
 * device was configured; its value is null if the kernel had not started
 * its driver yet (it then starts it after the restore, as at boot).
 */
export interface DeviceSnapshots {
	display?: DisplaySnapshot | null;
	input?: InputSnapshot | null;
	sound?: SoundSnapshot | null;
	/** The sound card's capture stream (the soundIn option). */
	soundIn?: SoundSnapshot | null;
	/** kwcam: the stream that was running (the camera option). */
	camera?: CameraSnapshot | null;
	vsock?: VsockSnapshot | null;
	shm?: ShmSnapshot | null;
	/**
	 * The MAC the guest's kwnet got, and its backend's state
	 * (NetBackend.saveState(): Wisp's fake addresses, which the guest's DNS
	 * caches still hold), absent when it keeps none.
	 */
	network?: { mac: number[]; backend?: Record<string, unknown> } | null;
	/**
	 * virtio-gpu (kwvirtio): the transport's state. A snapshot is refused
	 * while the device holds resources or commands (virtio-gpu.ts), so the
	 * model itself has nothing to keep; in a GPU snapshot session
	 * (VirglGpuBackend's `snapshots`) the 3D side's records (`virgl`: what
	 * makes its contexts and resources again; the renderer's own state is
	 * the snapshot's `gpu` blob). `virgl` is absent when there was nothing
	 * 3D to keep.
	 */
	gpu?: { transport: VirtioTransportSnapshot[]; virgl?: VirglDeviceState } | null;
	/**
	 * kwserial: the port count and the ports the guest had open, which a
	 * restore hangs up. No port state. Not checked against the restoring
	 * machine (not one of DeviceKind): without the serial option its opens
	 * get ENODEV, and a machine saved without it never registered a port.
	 */
	serial?: SerialSnapshot | null;
	/**
	 * kwbt: the last controller id handed out. No controller state: the
	 * restored kernel drops its hci0, and whatever the restoring machine
	 * attaches comes as a new id. Not checked (not one of DeviceKind):
	 * restored without the option, the guest has no adapter.
	 */
	bluetooth?: BluetoothSnapshot | null;
	/**
	 * kwusb: the port count and the slots that had a device, which a
	 * restored guest sees disconnected. No device state; not checked against
	 * the restoring machine (not one of DeviceKind).
	 */
	usb?: UsbSnapshot | null;
}

/** The devices of DeviceSnapshots that a restore must find configured, or not, as saved. */
export type DeviceKind = "display" | "sound" | "soundIn" | "camera" | "vsock" | "shm" | "network" | "gpu";
const DEVICE_KINDS: readonly DeviceKind[] = ["display", "sound", "soundIn", "camera", "vsock", "shm", "network", "gpu"];

/** A saved machine (Kernel.snapshot()). */
export interface KernelSnapshot {
	version: 1;
	/** The kernel build it came from (Kernel.fingerprint); restore refuses another. */
	fingerprint: string;
	/**
	 * CPUs the machine had (absent: 1, as in snapshots from before SMP
	 * ones). A restore needs the same number: each task is held on its CPU.
	 */
	cpus?: number;
	memory64: boolean;
	/**
	 * All of the kernel's memory; the pages it reported free are zero. One of
	 * 2 GiB or more is on a SharedArrayBuffer where there is one. With
	 * SnapshotOptions.inPlace, the kernel's own memory instead (see there),
	 * its free pages as they are (`freePages`).
	 */
	memory: Uint8Array;
	/** Bytes of free pages left out of `memory` (0 if the kernel reported none). */
	freeBytes?: number;
	/**
	 * With SnapshotOptions.inPlace only: the pages the kernel reported free,
	 * one bit per 4 KiB page of `memory`, least significant bit first (a
	 * page past its end is not free). Their bytes in `memory` are not zero:
	 * whatever saves the memory leaves them out (a restore gives them zero).
	 * `freeBytes` is its set bits times 4096.
	 */
	freePages?: Uint8Array;
	/** The guest's monotonic clock at the snapshot, in ms; a restore continues from it. */
	monotonicMs: number;
	/** rows << 16 | cols, 0 = unknown. */
	consoleSize: number;
	/** Console input the guest had not read yet. */
	input: Uint8Array;
	/** The disks, in order (/dev/wda, wdb, ...); a restore needs the same ones, unchanged. */
	disks: DiskSnapshotState[];
	/** The other devices (empty in snapshots from before devices were saved). */
	devices: DeviceSnapshots;
	/**
	 * The detachable terminal sessions (PtyOptions.detachable) the host had
	 * open at the snapshot point; attach() each in the restored machine
	 * within its detachTimeout. Absent when there were none (and in
	 * snapshots from before them).
	 */
	ttys?: TtySessionSnapshot[];
	/**
	 * The GL renderer's state (its `KWGPU1` blob), opaque here: absent when
	 * the machine had none. The file keeps it between the input and the
	 * memory chunks, and its header has `gpuBytes` only when there is one.
	 */
	gpu?: Uint8Array;
}

/**
 * Options of snapshot() (Kernel, KernelInstance, WorkerKernel).
 *
 * `commit` saves a machine without the risk of `stop: true`, whose stop
 * comes before the caller has stored the snapshot (a failed store then loses
 * the machine). The kernel waits at its consistent point (every task parked,
 * on SMP every other CPU held) while the host makes the disks durable and
 * then runs `commit(snapshot, signal)`, which stores the snapshot. Resolved:
 * the kernel stops there (exit kind "stopped", as with `stop`), and
 * snapshot() resolves. Rejected, or still pending after `commitTimeoutMs` of
 * awake time (awakeTimeout(): a frozen page does not count), or a disk that
 * did not become durable: the kernel goes on as after a snapshot without
 * `stop`, and snapshot() rejects with a SnapshotCommitError. `signal` aborts
 * when the snapshot is given up (the timeout, or the kernel ended); a commit
 * that stored something should then remove it, since the machine runs on
 * past it. Implies `stop`. In worker mode `commit` and `hold` run on the
 * owner's thread with the memory transferred there (with `inPlace`, shared).
 *
 * `hold` (with `commit`) decides after a successful commit instead of the
 * stop: the kernel stays at its consistent point, the snapshot stored,
 * until the value `hold(snapshot, signal)` returns settles. "continue": the
 * kernel goes on as after a snapshot without `stop` (the stored snapshot is
 * then stale: remove it, since the guest writes its disks again); "stop" (or
 * anything else, a rejection too: the stored snapshot is safe to resume):
 * it stops there, as without `hold`. No timeout applies: the caller bounds
 * the hold. snapshot() resolves with the snapshot once it ends, also when
 * the kernel ended meanwhile (stop(), a worker that died: `signal` aborts
 * then; the snapshot was stored and the kernel never ran past it).
 *
 * Time: nothing runs in the guest while it waits, and when it goes on (a
 * failed commit, or a hold's "continue") its clocks have advanced by the
 * wait, as for a virtual machine paused by its hypervisor: its monotonic
 * clock (the host's) jumps by it, timers that expired meanwhile fire, and
 * its wall clock stays the host's. Should the host's monotonic clock have
 * fallen behind its wall clock over the wait (it may stop while a device
 * sleeps), the guest's monotonic clock is advanced by the difference, so
 * its wall clock stays right. A restore instead continues the monotonic
 * clock from the saved value and steps the wall clock (kernel/parking.md).
 */
export interface SnapshotOptions {
	/** Stop the kernel right after the copy (no task runs after it). */
	stop?: boolean;
	/** Store the snapshot before the kernel is given up (above). */
	commit?: (snapshot: KernelSnapshot, signal: AbortSignal) => unknown;
	/** How long `commit` may take, in ms of awake time (default SNAPSHOT_COMMIT_TIMEOUT_MS). */
	commitTimeoutMs?: number;
	/** After a successful commit: keep the kernel at its consistent point until this decides (above). */
	hold?: (snapshot: KernelSnapshot, signal: AbortSignal) => SnapshotHoldDecision | PromiseLike<SnapshotHoldDecision>;
	/**
	 * Have the guest write back its dirty file data and drop its clean file
	 * cache (page cache, unused dentries and inodes) on the way to the
	 * snapshot, so that the cache is not saved: the pages are free then and
	 * left out. The guest reads the files again when it next needs them.
	 * Default: true with `stop` or `commit` (a snapshot the machine stops
	 * at), false for one it runs on from. A kernel that cannot ignores it.
	 */
	dropCaches?: boolean;
	/**
	 * With `commit` and `hold` only (else a TypeError): the snapshot's
	 * `memory` is not a copy but a view of the kernel's own memory, parked
	 * at the consistent point, and `freePages` marks the pages it reported
	 * free (their bytes are not zero). It is valid only while the kernel
	 * waits there: from `commit` until the hold settles (a "continue" lets
	 * the guest write it again; a failed commit too). The disks, the devices'
	 * state and the GPU blob are taken as without it. Inline the view is the
	 * kernel's memory whether shared or not (the same thread); in worker
	 * mode it crosses to the owner by reference, so the kernel's memory must
	 * be a SharedArrayBuffer (an SMP kernel's), else the snapshot rejects
	 * with "snapshot: in-place needs shared memory" before the guest parks.
	 */
	inPlace?: boolean;
}

/** How a snapshot({ commit, hold }) hold ends: the kernel goes on, or stops at the snapshot. */
export type SnapshotHoldDecision = "stop" | "continue";

/**
 * The host's wall clock ran ahead of its monotonic clock by this much over
 * a hold (ms) before the guest's monotonic clock is advanced to match (a
 * device that slept; smaller differences are clock noise and NTP slewing).
 */
export const HOLD_CLOCK_LAG_MS = 1000;

/** snapshot({ commit })'s default commitTimeoutMs. */
export const SNAPSHOT_COMMIT_TIMEOUT_MS = 30000;

/**
 * snapshot({ commit }) gave the snapshot up after the copy (the commit
 * rejected or timed out, or a disk did not become durable): the kernel runs
 * on, unless it ended meanwhile for another reason.
 */
export class SnapshotCommitError extends Error {
	/** The commit took longer than commitTimeoutMs. */
	readonly timedOut: boolean;
	constructor(message: string, opts: { timedOut?: boolean; cause?: unknown } = {}) {
		super(message, opts.cause === undefined ? undefined : { cause: opts.cause });
		this.name = "SnapshotCommitError";
		this.timedOut = !!opts.timedOut;
	}
}

/** The snapshot has GPU state (a GPU snapshot session's: the renderer's blob, the device's 3D records). */
export function snapshotHoldsGpu(s: KernelSnapshot | undefined): boolean {
	return !!(s?.gpu?.length || s?.devices?.gpu?.virgl);
}

/**
 * The renderer's state in a snapshot could not be restored (`reason`): the
 * restore is refused, and the machine it was given to is not started.
 */
export class GpuRestoreError extends Error {
	readonly reason: string;
	constructor(reason: string, opts: { cause?: unknown } = {}) {
		super(`gpu restore: ${reason}`, opts.cause === undefined ? undefined : { cause: opts.cause });
		this.name = "GpuRestoreError";
		this.reason = reason;
	}
}

/**
 * Call `fn` once `ms` of awake time has passed: counted in steps of `step`
 * ms, each adding at most two steps however late its timer fired, so a page
 * or worker frozen in the background (iOS, a discarded tab) does not use the
 * time up while it sleeps, and the timers that fire late and all at once
 * when it wakes do not beat the I/O it was waiting for. Returns a cancel
 * function.
 */
export function awakeTimeout(fn: () => void, ms: number, step = 1000): () => void {
	let left = ms, last = performance.now(), timer: ReturnType<typeof setTimeout> | undefined;
	const tick = () => {
		const now = performance.now();
		left -= Math.min(now - last, 2 * step);
		last = now;
		if (left <= 0) fn();
		else timer = setTimeout(tick, Math.min(step, left));
	};
	timer = setTimeout(tick, Math.min(step, ms));
	return () => clearTimeout(timer);
}

/**
 * Why a machine with the devices `present` (and the network MAC `mac`, if
 * set) cannot resume `saved`, or null if it can: the restored kernel has
 * exactly the drivers it had, so each device must be configured, or not,
 * as it was.
 */
export function snapshotDeviceMismatch(saved: DeviceSnapshots, present: Record<DeviceKind, boolean>, mac?: Uint8Array): string | null {
	for (const kind of DEVICE_KINDS) {
		const had = kind in saved && saved[kind] !== undefined;
		if (had && !present[kind]) return `the snapshot has a ${kind} device, which this machine is not given`;
		if (!had && present[kind]) return `the snapshot has no ${kind} device, but this machine is given one`;
	}
	const m = saved.network?.mac;
	if (m && mac && (m.length !== mac.length || m.some((b, i) => b !== mac[i])))
		return "the network device has another MAC than in the snapshot";
	return null;
}

/**
 * Why a machine with `cpus` CPUs cannot resume `saved`, or null if it can:
 * a task stays on the CPU it ran on (kernel/smp.md), so a restore needs
 * every CPU the snapshot had, and no more (an SMP kernel never starts CPUs
 * after its boot). Both counts are taken at most MAX_CPUS, as the kernel
 * runs on.
 */
export function snapshotCpuMismatch(saved: KernelSnapshot, cpus: number): string | null {
	const had = Math.min(saved.cpus ?? 1, MAX_CPUS);
	cpus = Math.min(cpus, MAX_CPUS);
	if (had === cpus) return null;
	return `the snapshot has ${had} CPU${had === 1 ? "" : "s"}, this machine has ${cpus}`;
}

const diskName = (i: number) => `wd${String.fromCharCode(97 + i)}`;

/** Normalize a device-scoped Android data store (`kwdisk:android-gpu1-<deviceId>`) to its base store name while keeping base identity and uid strict. */
const normalizeDeviceStoreIdentity = (id: string) =>
	id.replace(
		/^(store kwdisk:android-gpu1)-([a-z0-9][a-z0-9_-]{0,31})( android-gpu1)-\2( )/,
		"$1$3$4",
	);

/**
 * Why `disks` cannot resume `saved` (a snapshot's disks), or null if they
 * can: the same number of disks, each with the same identity, write
 * generation and stamp. A disk that changed after the snapshot would not match the
 * restored kernel's caches (its file systems would be corrupted).
 */
export function snapshotDiskMismatch(saved: DiskSnapshotState[], disks: BlockDevice[]): string | null {
	for (let i = 0; i < Math.max(saved.length, disks.length); i++) {
		const s = saved[i], d = disks[i];
		if (!d) return `disk ${diskName(i)} (${s!.name}) is missing: the snapshot has ${saved.length} disk(s), ${disks.length} given`;
		if (!s) return `disk ${diskName(i)} was not in the snapshot: it has ${saved.length} disk(s), ${disks.length} given`;
		if (typeof d.snapshotState !== "function") return `disk ${diskName(i)} cannot be checked against the snapshot (no snapshotState)`;
		let now: DiskSnapshotState;
		try {
			now = d.snapshotState();
		} catch (e) {
			return `disk ${diskName(i)}: ${(e as Error).message}`;
		}
		if (now.identity !== s.identity && normalizeDeviceStoreIdentity(now.identity) !== s.identity)
			return `disk ${diskName(i)} (${now.name}) is not the disk of the snapshot (${s.name})`;
		if (now.gen !== s.gen)
			return `disk ${diskName(i)} (${now.name}) was written after the snapshot (generation ${now.gen}, the snapshot has ${s.gen})`;
		if ((now.stamp ?? "") !== (s.stamp ?? ""))
			return `disk ${diskName(i)} (${now.name}) was changed by another program after the snapshot (${s.stamp ?? "-"}, now ${now.stamp ?? "-"})`;
	}
	return null;
}

/** The kernel's page: one bit of a free-page map (KernelSnapshot.freePages). */
export const PAGE = 4096;
/** The memory's unit in a snapshot file: each chunk record holds one. */
export const CHUNK = 65536;
/** A chunk record's bytes in a snapshot file: a u32 chunk index (little-endian), then the chunk. */
export const CHUNK_RECORD = 4 + CHUNK;

/**
 * For a snapshot memory this module filled (copySnapshotMemory,
 * decodeSnapshot, a copy for a worker), or whose filler gave it
 * (setUsedChunks): one byte per 64 KiB chunk, 0 where
 * the chunk is known to be zero. Encoding and restoring then look at the
 * used chunks only instead of scanning the machine's whole size (about
 * 250 ms per scan of 2 GiB, Node 24, 2026-11-22). Snapshot memories are
 * not written after they are made.
 */
const usedChunks = new WeakMap<Uint8Array, Uint8Array>();

function usedOf(mem: Uint8Array): Uint8Array | undefined {
	const used = usedChunks.get(mem);
	return used && used.length === Math.ceil(mem.byteLength / CHUNK) ? used : undefined;
}

/**
 * Give snapshot memory `mem`, filled outside this module (pieces decoded
 * into a fresh memory: snapshot-pieces.ts decodePieceInto), its used
 * chunks: `used`, one byte per 64 KiB chunk, 0 only where the chunk is zero.
 */
export function setUsedChunks(mem: Uint8Array, used: Uint8Array): void {
	const chunks = Math.ceil(mem.byteLength / CHUNK);
	if (used.length !== chunks) throw new Error(`snapshot: a used-chunk map of ${used.length} bytes for ${chunks} chunks`);
	usedChunks.set(mem, used);
}

/** Snapshot memories this large or larger are shared (newSnapshotMemory). */
export const SHARED_SNAPSHOT_BYTES = 2 ** 31;

/**
 * A zeroed buffer for a snapshot memory of `bytes`. One of
 * SHARED_SNAPSHOT_BYTES or more is on a SharedArrayBuffer where there is
 * one (Node, a cross-origin isolated page): Chrome neither allocates a plain
 * ArrayBuffer of 2 GiB nor posts one ("The ArrayBuffer/ArrayBufferView size
 * exceeds the supported range"), but allocates a growable
 * SharedArrayBuffer of up to 4 GiB (a fixed-size one of 2 GiB fails too) and
 * posts it, shared rather than copied (Chrome 151, 2026-11-22). A shared
 * memory crosses threads as it is: snapshot memories are not written after
 * they are made. `shared` asks for one below that size too (workers that
 * fill it in parallel).
 */
export function newSnapshotMemory(bytes: number, shared = bytes >= SHARED_SNAPSHOT_BYTES): Uint8Array {
	if (shared && typeof SharedArrayBuffer === "function")
		return new Uint8Array(new SharedArrayBuffer(bytes, { maxByteLength: bytes }), 0, bytes);
	return new Uint8Array(bytes);
}

/** What to transfer when posting snapshot memory `m`: its buffer, or nothing for a shared one. */
export function snapshotTransfer(m: Uint8Array): ArrayBuffer[] {
	return m.buffer instanceof ArrayBuffer ? [m.buffer] : [];
}

/** A snapshot to post to another thread: with its used chunks, which receivedSnapshot() takes back. */
export function sentSnapshot(s: KernelSnapshot): KernelSnapshot {
	const used = usedOf(s.memory);
	return used ? { ...s, usedChunks: used } as KernelSnapshot : s;
}

/**
 * Copy the kernel's memory for a snapshot, leaving out the pages the kernel
 * reported free (`free`: one bit per 4 KiB page, least significant bit
 * first, for the first `bits` pages): they stay zero in the copy, which
 * is what a restore gives them. Without `free` it is a plain copy.
 * Returns the copy and the bytes left out.
 */
export function copySnapshotMemory(mem: Uint8Array, free: Uint8Array | null, bits: number): { memory: Uint8Array; freeBytes: number } {
	const out = newSnapshotMemory(mem.byteLength); // zero, and untouched pages cost nothing
	if (!free || !bits) {
		out.set(mem);
		return { memory: out, freeBytes: 0 };
	}
	const used = new Uint8Array(Math.ceil(mem.byteLength / CHUNK));
	const pages = Math.min(bits, Math.floor(mem.byteLength / PAGE), free.length * 8);
	let runStart = -1, skipped = 0;
	const flush = (end: number) => {
		if (runStart >= 0) {
			out.set(mem.subarray(runStart * PAGE, end * PAGE), runStart * PAGE);
			used.fill(1, Math.floor((runStart * PAGE) / CHUNK), Math.ceil((end * PAGE) / CHUNK));
		}
		runStart = -1;
	};
	for (let p = 0; p < pages;) {
		const b = free[p >> 3]!;
		if ((p & 7) === 0 && p + 8 <= pages && (b === 0 || b === 0xff)) {
			if (b === 0) { if (runStart < 0) runStart = p; } else { flush(p); skipped += 8; }
			p += 8;
			continue;
		}
		if (b & (1 << (p & 7))) { flush(p); skipped++; } else if (runStart < 0) runStart = p;
		p++;
	}
	flush(pages);
	if (pages * PAGE < mem.byteLength) {
		out.set(mem.subarray(pages * PAGE), pages * PAGE);
		used.fill(1, Math.floor((pages * PAGE) / CHUNK));
	}
	usedChunks.set(out, used);
	return { memory: out, freeBytes: skipped * PAGE };
}

/**
 * The free pages of an in-place snapshot (SnapshotOptions.inPlace): a copy
 * of the kernel's bitmap `free` (one bit per 4 KiB page, least significant
 * bit first, for its first `bits` pages), cut to the pages of `mem` and to
 * `bits`, and the bytes they hold. Empty if the kernel reported none.
 */
export function freePageMap(mem: Uint8Array, free: Uint8Array | null, bits: number): { freePages: Uint8Array; freeBytes: number } {
	const pages = free && bits > 0 ? Math.min(bits, Math.floor(mem.byteLength / PAGE), free.length * 8) : 0;
	const freePages = free ? free.slice(0, Math.ceil(pages / 8)) : new Uint8Array(0);
	if (pages & 7) freePages[freePages.length - 1]! &= (1 << (pages & 7)) - 1;
	let n = 0;
	for (const b of freePages) for (let x = b; x; x &= x - 1) n++;
	return { freePages, freeBytes: n * PAGE };
}

const MAGIC = "KWSNAP1\n";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function isZeroChunk(mem: Uint8Array, off: number): boolean {
	const words = new Int32Array(mem.buffer, mem.byteOffset + off, CHUNK / 4);
	for (let i = 0; i < words.length; i += 8)
		if (words[i]! | words[i + 1]! | words[i + 2]! | words[i + 3]! | words[i + 4]! | words[i + 5]! | words[i + 6]! | words[i + 7]!) return false;
	return true;
}

function isZeroUnindexedChunk(mem: Uint8Array, off: number): boolean {
	return isZeroBytes(mem, off, CHUNK);
}

/**
 * A snapshot as it arrived from another thread. Node 24's structured clone
 * gives a view of exactly 4 GiB a length of 0 (its buffer arrives whole,
 * 2026-11-22): take the buffer's length then.
 */
export function receivedSnapshot(s: KernelSnapshot): KernelSnapshot {
	const { usedChunks: used, ...rest } = s as KernelSnapshot & { usedChunks?: Uint8Array };
	const m = s.memory;
	const memory = m.byteLength === 0 && m.buffer.byteLength > 0 ? new Uint8Array(m.buffer) : m;
	if (used instanceof Uint8Array) usedChunks.set(memory, used);
	return memory === m && used === undefined ? s : { ...rest, memory };
}

/**
 * Copy a snapshot's memory over a fresh instance's (the same size), leaving
 * alone every 64 KiB chunk that is zero on both sides: an untouched page of
 * either buffer stays uncommitted, so a restore costs the host the
 * snapshot's used memory, not the machine's size. A chunk that is zero in
 * the snapshot and not in `dst` (a data segment instantiation applied) is
 * cleared; `dstUsedEnd` is the end of what `dst` may hold (the kernel
 * image's `_end`; 0 for a new buffer), everything above it being zero.
 * `dst` gets the snapshot's used chunks, as a snapshot memory of its own.
 */
export function restoreSnapshotMemory(dst: Uint8Array, src: Uint8Array, dstUsedEnd = dst.byteLength): void {
	if (dst.byteLength !== src.byteLength || src.byteLength % CHUNK || src.byteOffset % 4 || dst.byteOffset % 4) {
		dst.set(src);
		return;
	}
	const known = usedOf(src);
	// With a chunk map, scan just the marked pages and keep the cheap JS exit.
	const isZero = !known && hasSimd() ? isZeroUnindexedChunk : isZeroChunk;
	const used = new Uint8Array(src.byteLength / CHUNK);
	let runStart = -1;
	const flush = (end: number) => {
		if (runStart >= 0) dst.set(src.subarray(runStart, end), runStart);
		runStart = -1;
	};
	for (let off = 0, c = 0; off < src.byteLength; off += CHUNK, c++) {
		if ((!known || known[c]) && !isZero(src, off)) {
			if (runStart < 0) runStart = off;
			used[c] = 1;
			continue;
		}
		flush(off);
		if (off < dstUsedEnd && !isZeroChunk(dst, off)) dst.fill(0, off, off + CHUNK);
	}
	flush(src.byteLength);
	usedChunks.set(dst, used);
}

/**
 * Encode a snapshot: MAGIC, a u32 header length, the JSON header (everything
 * but the memory, the input and the gpu bytes), the input, the gpu bytes
 * (`gpuBytes`, only when `gpu` has any), then each non-zero 64 KiB chunk
 * of the memory as a u32 chunk index and its bytes. Little-endian. A header
 * without `cpus` (files from before SMP snapshots) decodes as one CPU. A
 * file with gpu bytes is version 2, one without them version 1, so that a
 * decoder from before the gpu bytes refuses the file by its version
 * instead of reading the blob as memory chunks; both decode either. An
 * in-place snapshot (one with `freePages`) is refused: its free pages are
 * not zero (snapshot-pieces.ts writes them as zeros).
 */
export function encodeSnapshot(s: KernelSnapshot): Uint8Array {
	if (s.freePages) throw new Error("snapshot: an in-place snapshot (freePages) has no format-1 file: its free pages are not zero");
	const mem = s.memory;
	if (mem.byteLength % CHUNK || mem.byteOffset % 4) throw new Error("snapshot memory must be whole 64 KiB pages");
	const chunks: number[] = [];
	const known = usedOf(mem);
	const isZero = !known && hasSimd() ? isZeroUnindexedChunk : isZeroChunk;
	for (let off = 0, c = 0; off < mem.byteLength; off += CHUNK, c++) if ((!known || known[c]) && !isZero(mem, off)) chunks.push(c);
	const { out, at } = encodeFileStart(s, chunks.length);
	for (let i = 0, p = at; i < chunks.length; i++) p = writeChunkRecord(out, p, mem, chunks[i]!);
	return out;
}

/**
 * The start of `s`'s file (encodeSnapshot): MAGIC, the header length, the
 * JSON header with `chunks: records`, the input and the gpu bytes, in a
 * buffer with room for `records` chunk records after them, which start at
 * `at`. `fields` replace or add header fields (snapshot-pieces.ts's head).
 */
export function encodeFileStart(s: KernelSnapshot, records: number, fields: Record<string, unknown> = {}): { out: Uint8Array; at: number } {
	const { prefix, gpu } = encodeFileParts(s, records, fields);
	const out = new Uint8Array(prefix.length + (gpu?.length ?? 0) + records * CHUNK_RECORD);
	out.set(prefix);
	if (gpu) out.set(gpu, prefix.length);
	return { out, at: prefix.length + (gpu?.length ?? 0) };
}

/**
 * encodeFileStart's bytes before the chunk records as two parts, without
 * copying the gpu bytes: `prefix` (MAGIC, the header length, the header and
 * the input), then `gpu` (s.gpu itself, absent when it has none).
 */
export function encodeFileParts(s: KernelSnapshot, records: number, fields: Record<string, unknown> = {}): { prefix: Uint8Array; gpu?: Uint8Array } {
	const gpu = s.gpu?.length ? s.gpu : undefined;
	const header = encoder.encode(JSON.stringify({
		version: gpu ? 2 : s.version, fingerprint: s.fingerprint, cpus: s.cpus ?? 1, memory64: s.memory64, memoryBytes: s.memory.byteLength,
		freeBytes: s.freeBytes ?? 0, monotonicMs: s.monotonicMs, consoleSize: s.consoleSize, inputBytes: s.input.length, ...(gpu ? { gpuBytes: gpu.length } : {}), chunks: records,
		disks: s.disks, devices: s.devices, ...(s.ttys?.length ? { ttys: s.ttys } : {}), ...fields,
	}));
	const prefix = new Uint8Array(MAGIC.length + 4 + header.length + s.input.length);
	let p = 0;
	prefix.set(encoder.encode(MAGIC), p);
	p += MAGIC.length;
	new DataView(prefix.buffer).setUint32(p, header.length, true);
	p += 4;
	prefix.set(header, p);
	p += header.length;
	prefix.set(s.input, p);
	return gpu ? { prefix, gpu } : { prefix };
}

/**
 * Write the record of chunk `c` of `mem` at `at` in `out`: its index, then
 * its bytes, but for the 4 KiB pages `freeMask` marks (bit i: the chunk's
 * i-th page), which keep the bytes `out` has there (zero in a new buffer;
 * a reused one must zero them first). Returns where the next record starts.
 */
export function writeChunkRecord(out: Uint8Array, at: number, mem: Uint8Array, c: number, freeMask = 0): number {
	new DataView(out.buffer, out.byteOffset, out.byteLength).setUint32(at, c, true);
	const src = c * CHUNK, dst = at + 4;
	if (!freeMask) out.set(mem.subarray(src, src + CHUNK), dst);
	else for (let i = 0; i < CHUNK / PAGE; i++) if (!((freeMask >> i) & 1)) out.set(mem.subarray(src + i * PAGE, src + (i + 1) * PAGE), dst + i * PAGE);
	return at + CHUNK_RECORD;
}

/** The chunk record at `at` in `bytes`: its chunk index and a view of its bytes. Throws if it is cut short. */
export function readChunkRecord(bytes: Uint8Array, at: number): { index: number; data: Uint8Array } {
	if (at + CHUNK_RECORD > bytes.length) throw new Error(`snapshot: a chunk record cut short (${Math.max(0, bytes.length - at)} of ${CHUNK_RECORD} bytes)`);
	return { index: new DataView(bytes.buffer, bytes.byteOffset + at, 4).getUint32(0, true), data: bytes.subarray(at + 4, at + CHUNK_RECORD) };
}

export function decodeSnapshot(bytes: Uint8Array): KernelSnapshot {
	const { h, snapshot, at } = decodeFileStart(bytes);
	const memory = newSnapshotMemory(h.memoryBytes);
	const used = new Uint8Array(Math.ceil(h.memoryBytes / CHUNK));
	for (let i = 0, p = at; i < h.chunks; i++, p += CHUNK_RECORD) {
		const { index: c, data } = readChunkRecord(bytes, p);
		memory.set(data, c * CHUNK);
		used[c] = 1;
	}
	usedChunks.set(memory, used);
	return { ...snapshot, memory };
}

/**
 * Read the start of a file (encodeFileStart) whose header version is one of
 * `versions`: the checked header, the snapshot it describes without its
 * memory, and where the chunk records start.
 */
export function decodeFileStart(bytes: Uint8Array, versions: readonly number[] = [1, 2]): { h: ReturnType<typeof JSON.parse>; snapshot: Omit<KernelSnapshot, "memory">; at: number } {
	const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	if (decoder.decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) throw new Error("not an unkernel snapshot");
	let p = MAGIC.length;
	const hlen = headerLength(dv.getUint32(p, true));
	p += 4;
	const h = checkHeader(JSON.parse(decoder.decode(bytes.subarray(p, p + hlen))), versions);
	p += hlen;
	const input = bytes.slice(p, p + h.inputBytes);
	p += h.inputBytes;
	const gpuBytes = gpuLength(h);
	// As decodeSnapshotStream's "the stream ended early": a short blob would only be refused later, by the renderer.
	if (gpuBytes && gpuBytes > bytes.length - p) throw new Error(`snapshot: the file ended early (gpuBytes ${gpuBytes}, ${Math.max(0, bytes.length - p)} bytes left)`);
	const gpu = bytes.slice(p, p + gpuBytes);
	p += gpuBytes;
	return { h, snapshot: headerSnapshot(h, input, gpu), at: p };
}

/** A header's length at most: the largest seen is under 200 KB (a LineageOS machine's, 2026-12-03). */
const MAX_HEADER_BYTES = 16 << 20;
/** Console input the guest had not read yet, at most (a terminal's paste, not a file). */
const MAX_INPUT_BYTES = 16 << 20;

function headerLength(n: number): number {
	if (n > MAX_HEADER_BYTES) throw new Error(`snapshot: a header of ${n} bytes (at most ${MAX_HEADER_BYTES})`);
	return n;
}

/**
 * The header's numbers that the decoders allocate from, checked before they
 * do, so that a damaged or hostile header is refused rather than answered
 * with an allocation of many GiB: the version (one of `versions`), the
 * memory (whole 64 KiB chunks, at most 4 GiB, or 16 GiB, V8's bound, for
 * memory64), the input and the chunk count (at most the memory's chunks).
 */
function checkHeader(h: ReturnType<typeof JSON.parse>, versions: readonly number[] = [1, 2]): ReturnType<typeof JSON.parse> {
	if (!h || typeof h !== "object") throw new Error("snapshot: the header is not an object");
	if (!versions.includes(h.version)) throw new Error(`unsupported snapshot version ${h.version}`);
	const n = h.memoryBytes;
	if (!Number.isSafeInteger(n) || n <= 0 || n % CHUNK || n > (h.memory64 ? 2 ** 34 : 2 ** 32)) throw new Error(`snapshot: bad memoryBytes ${n}`);
	if (!Number.isSafeInteger(h.inputBytes) || h.inputBytes < 0 || h.inputBytes > MAX_INPUT_BYTES) throw new Error(`snapshot: bad inputBytes ${h.inputBytes}`);
	if (!Number.isSafeInteger(h.chunks) || h.chunks < 0 || h.chunks > n / CHUNK) throw new Error(`snapshot: bad chunks ${h.chunks}`);
	return h;
}

/**
 * The header's gpuBytes (absent in older files: 0): a whole number of bytes,
 * at most 2 GiB - 1 (the renderer refuses to save a larger blob), so a
 * stream is not asked for a buffer no snapshot needs.
 */
function gpuLength(h: ReturnType<typeof JSON.parse>): number {
	if (h.gpuBytes === undefined) return 0;
	if (!Number.isInteger(h.gpuBytes) || h.gpuBytes < 0 || h.gpuBytes > 0x7fffffff) throw new Error(`snapshot: bad gpuBytes ${h.gpuBytes}`);
	return h.gpuBytes;
}

/** The snapshot a checked header describes, all but its memory, with the file's input and gpu bytes. */
function headerSnapshot(h: ReturnType<typeof JSON.parse>, input: Uint8Array, gpu?: Uint8Array): Omit<KernelSnapshot, "memory"> {
	const ttys = Array.isArray(h.ttys) ? (h.ttys as TtySessionSnapshot[]).filter((t) => t && typeof t.id === "string") : [];
	return { version: 1, fingerprint: h.fingerprint, cpus: Number.isInteger(h.cpus) && h.cpus > 1 ? h.cpus : 1, memory64: h.memory64, freeBytes: h.freeBytes ?? 0, monotonicMs: h.monotonicMs, consoleSize: h.consoleSize, input,
		disks: Array.isArray(h.disks) ? h.disks : [], devices: h.devices && typeof h.devices === "object" ? h.devices : {}, ...(ttys.length ? { ttys } : {}), ...(gpu?.length ? { gpu } : {}) };
}

/**
 * decodeSnapshot() of an encoded snapshot as it arrives (a download, a
 * DecompressionStream): each chunk goes straight to its place in the
 * memory, so the encoded bytes are never held whole and the memory is the
 * only full-size buffer (its zero chunks stay untouched; shared from 2 GiB,
 * as decodeSnapshot's: newSnapshotMemory). `onBytes` gets the bytes read so
 * far.
 */
export async function decodeSnapshotStream(stream: ReadableStream<Uint8Array>, { onBytes }: { onBytes?: (n: number) => void } = {}): Promise<KernelSnapshot> {
	const reader = stream.getReader();
	let cur: Uint8Array = new Uint8Array(0), pos = 0, total = 0;
	const fill = async (dst: Uint8Array) => {
		for (let off = 0; off < dst.length;) {
			if (pos === cur.length) {
				const r = await reader.read();
				if (r.done) throw new Error("snapshot: the stream ended early");
				cur = r.value;
				pos = 0;
				onBytes?.(total += cur.length);
				continue;
			}
			const n = Math.min(dst.length - off, cur.length - pos);
			dst.set(cur.subarray(pos, pos + n), off);
			pos += n;
			off += n;
		}
		return dst;
	};
	try {
		if (decoder.decode(await fill(new Uint8Array(MAGIC.length))) !== MAGIC) throw new Error("not an unkernel snapshot");
		const word = new Uint8Array(4), wv = new DataView(word.buffer);
		await fill(word);
		const h = checkHeader(JSON.parse(decoder.decode(await fill(new Uint8Array(headerLength(wv.getUint32(0, true)))))));
		const input = await fill(new Uint8Array(h.inputBytes));
		const gpu = await fill(new Uint8Array(gpuLength(h)));
		const memory = newSnapshotMemory(h.memoryBytes);
		const used = new Uint8Array(Math.ceil(h.memoryBytes / CHUNK));
		for (let i = 0; i < h.chunks; i++) {
			await fill(word);
			const c = wv.getUint32(0, true);
			if (c >= used.length || (c + 1) * CHUNK > memory.byteLength) throw new Error(`snapshot: chunk ${c} is outside the memory`);
			await fill(memory.subarray(c * CHUNK, (c + 1) * CHUNK));
			used[c] = 1;
		}
		usedChunks.set(memory, used);
		return { ...headerSnapshot(h, input, gpu), memory };
	} finally {
		void reader.cancel().catch(() => {});
	}
}
