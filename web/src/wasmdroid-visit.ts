// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What a wasmdroid visit does before Start, without a DOM: the resolutions, what is downloaded into the browser, the
// time the daily limit lifts, and how a server answer reads.

import { readDistroHeader } from "../../js/core/block.ts";
import type { Manifest, Served } from "./android-manifest.ts";
import type { StoreItem } from "./wasmdroid-store.ts";

export type Res = "720" | "1080" | "1440";

/** The three screen sizes and the set of snapshots each one is restored from. */
export const RES: Record<Res, { width: number; height: number; dpi: number; set: string }> = {
	"720": { width: 720, height: 1280, dpi: 320, set: "/lineage/v6/720/set.json" },
	"1080": { width: 1080, height: 1920, dpi: 480, set: "/lineage/v6/1080/set.json" },
	"1440": { width: 1440, height: 2560, dpi: 640, set: "/lineage/v6/1440/set.json" },
};

/** The screen size of a display (a saved phone's), by its width and height; null for one the site does not run. */
export const resOfDisplay = (d: { width: number; height: number }): Res | null =>
	(Object.keys(RES) as Res[]).find((r) => RES[r].width === d.width && RES[r].height === d.height) ?? null;

/** The stored choice (localStorage `wasmdroid.res`): 720 or 1440 when chosen, else 1080. */
export const resOf = (stored: string | null): Res => (stored === "720" || stored === "1440" ? stored : "1080");

/** The bytes of an image's restore part [0, prefetch) its distro header names, else 0 (no header, or one of another size). */
export function frontBytesOf(head: Uint8Array, size: number): number {
	return readDistroHeader(head, size)?.prefetch ?? 0;
}

/** The kernel the page serves, as a download. */
export const kernelItem = (s: Served, page: URL): StoreItem => ({ key: "kernel", url: new URL(s.kernel.url, page).href, bytes: s.kernel.size, sha256: s.kernel.sha256 });

/** The downloads of a visit: the kernel, the snapshot, the data disk, and the image's front when it has one. */
export function visitItems(s: Served, m: Manifest, manifestUrl: URL, page: URL): StoreItem[] {
	const base = new URL(".", manifestUrl);
	const sha = m.snapshot.sha256;
	if (!sha) throw new Error("the manifest gives no SHA-256 for its snapshot");
	const items: StoreItem[] = [
		kernelItem(s, page),
		{ key: "snapshot", url: new URL(m.snapshot.file, base).href, bytes: m.snapshot.size, sha256: sha },
		{ key: "data", url: new URL(m.data.file, base).href, bytes: m.data.size, sha256: m.data.sha256 },
	];
	const front = s.distro.front;
	if (front) {
		items.push({ key: "front", url: new URL(s.distro.url, page).href, bytes: front.bytes, sha256: front.sha256, range: { start: 0, end: front.bytes } });
	}
	return items;
}

/** The image after its front as downloads, in image order, started once the phone runs (not part of the circle's total): one per piece, the image's URL with the piece's range. */
export const pieceItems = (s: Served, page: URL): StoreItem[] =>
	s.distro.pieces.map((p) => ({ key: `piece-${p.offset}`, url: new URL(s.distro.url, page).href, bytes: p.bytes, sha256: p.sha256, range: { start: p.offset, end: p.offset + p.bytes } }));

export const totalBytes = (items: readonly StoreItem[]): number => items.reduce((n, i) => n + i.bytes, 0);

/** When the daily limit lifts: the next 00:00 UTC. */
export const restingUntil = (now: Date): Date => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));

export type Answer = "ok" | "resting" | "forbidden" | "network" | "failed";

/**
 * How an answer reads. An answer without the Worker's `x-wasmdroid: 1` is Cloudflare's or a proxy's, not the Worker's:
 * "resting" when it is a 429 or its body (`body`, if the caller read it) is Cloudflare's 1027 page (the daily limit),
 * else "failed".
 */
export function answerKind(r: Response | Error, body = ""): Answer {
	if (r instanceof Error) return "network";
	if (r.headers.get("x-wasmdroid") !== "1") return r.status === 429 || /\b1027\b/.test(body) ? "resting" : "failed";
	if (r.status === 403) return "forbidden";
	return r.ok || r.status === 304 ? "ok" : "failed";
}

/** What the circle shows. */
export type Circle =
	| { kind: "phone" } | { kind: "inapp" } | { kind: "unsupported"; why: string } | { kind: "checking" }
	| { kind: "downloading"; got: number; total: number } | { kind: "ready" } | { kind: "starting" } | { kind: "running" }
	| { kind: "resting"; until: Date } | { kind: "gpu"; brave?: boolean } | { kind: "captcha-failed" } | { kind: "failed"; text: string }
	| { kind: "deleted"; saved?: boolean };
