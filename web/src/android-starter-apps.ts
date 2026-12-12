// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Guest Android silent APK batch installer for default starter apps served from /api/starter-apps.
import type { KernelHandle } from "../../js/core/instance.ts";
import { execWithin } from "./android-manifest.ts";

export interface StarterAppEntry {
	id?: string;
	name: string;
	pkg?: string;
	file: string;
	category?: string;
	cached?: boolean;
	size?: number;
}

export interface StarterAppsResult {
	ok: boolean;
	summary: string;
	installed: string[];
	skipped: string[];
	failed: string[];
}

const CHUNK_BYTES = 262144;
const LIST_TIMEOUT_MS = 20000;

async function readText(stream: ReadableStream<Uint8Array>): Promise<string> {
	const reader = stream.getReader();
	const dec = new TextDecoder();
	let out = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return out + dec.decode();
		out += dec.decode(value, { stream: true });
	}
}

/** Returns the set of installed Android package names via `cmd package list packages`. */
export async function installedPackages(vm: KernelHandle): Promise<Set<string>> {
	const pkgs = new Set<string>();
	try {
		const res = await execWithin(vm, LIST_TIMEOUT_MS, "cmd", ["package", "list", "packages"]);
		if (res.exitCode !== 0) return pkgs;
		for (const rawLine of res.stdout.split("\n")) {
			const line = rawLine.trim();
			if (line.startsWith("package:")) {
				const pkg = line.slice("package:".length).trim();
				if (pkg) pkgs.add(pkg);
			}
		}
	} catch {
		// Return partial/empty set so batch install can proceed safely.
	}
	return pkgs;
}

/** Streams an APK binary silently to `cmd package install -g -S <bytes>` without opening any UI activity. */
export async function installApkBytes(vm: KernelHandle, bytes: Uint8Array, label: string): Promise<{ ok: boolean; output: string }> {
	if (!bytes.byteLength) return { ok: false, output: `${label}: empty APK` };
	const proc = await vm.spawn("cmd", ["package", "install", "-g", "-S", String(bytes.byteLength)], { pty: false });
	const outP = readText(proc.stdout);
	const errP = readText(proc.stderr);
	const writer = proc.stdin.getWriter();
	try {
		for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_BYTES) {
			const slice = bytes.subarray(offset, Math.min(bytes.byteLength, offset + CHUNK_BYTES));
			await writer.write(slice);
		}
		await writer.close();
	} catch (err) {
		await writer.abort().catch(() => {});
		return { ok: false, output: `${label}: ${(err as Error)?.message ?? String(err)}` };
	}
	const [stdout, stderr, end] = await Promise.all([outP, errP, proc.ended]);
	const output = `${stdout} ${stderr}`.trim();
	const ok = end.type === "exit" && end.code === 0 && /Success/i.test(stdout + "\n" + output);
	return { ok, output: output || (end.type === "exit" ? `exit ${end.code}` : "aborted") };
}

/**
 * Fetches `/api/starter-apps` and silently installs missing APKs (or a `files` subset) into Android.
 * Never rejects; returns structured `installed`, `skipped`, `failed`, and a human-readable `summary`.
 */
export async function installStarterApps(
	vm: KernelHandle,
	opts: { baseUrl?: string; files?: string[]; fetchImpl?: typeof fetch; log?: (m: string) => void } = {},
): Promise<StarterAppsResult> {
	const base = (opts.baseUrl ?? (typeof location !== "undefined" ? location.origin : "")).replace(/\/+$/, "");
	const fetchFn = opts.fetchImpl ?? fetch;
	const log = opts.log ?? (() => {});
	const installed: string[] = [];
	const skipped: string[] = [];
	const failed: string[] = [];

	let apps: StarterAppEntry[] = [];
	try {
		const res = await fetchFn(`${base}/api/starter-apps`, { cache: "no-store" });
		if (!res.ok) {
			return { ok: false, summary: `failed to list starter apps (HTTP ${res.status})`, installed, skipped, failed: ["list"] };
		}
		const data = (await res.json()) as { ok?: unknown; apps?: unknown } | null;
		if (!data || data.ok !== true || !Array.isArray(data.apps)) {
			return { ok: false, summary: "invalid starter-apps manifest", installed, skipped, failed: ["manifest"] };
		}
		apps = data.apps.filter(
			(a): a is StarterAppEntry => Boolean(a && typeof a === "object" && typeof (a as StarterAppEntry).file === "string"),
		);
	} catch (err) {
		return { ok: false, summary: `starter-apps unavailable (${(err as Error)?.message ?? err})`, installed, skipped, failed: ["fetch"] };
	}

	const filter = Array.isArray(opts.files) && opts.files.length > 0 ? new Set(opts.files) : null;
	if (filter) apps = apps.filter((a) => filter.has(a.file));
	if (!apps.length) {
		return { ok: true, summary: "no starter apps selected", installed, skipped, failed };
	}

	const existing = await installedPackages(vm);
	for (const app of apps) {
		const label = app.name || app.file;
		if (app.pkg && existing.has(app.pkg)) {
			skipped.push(label);
			continue;
		}
		try {
			log(`[host] android: starter-apps: fetching ${app.file}`);
			const apkRes = await fetchFn(`${base}/api/starter-apps/${encodeURIComponent(app.file)}`);
			if (!apkRes.ok) {
				failed.push(`${label} (HTTP ${apkRes.status})`);
				continue;
			}
			const bytes = new Uint8Array(await apkRes.arrayBuffer());
			log(`[host] android: starter-apps: installing ${label} (${(bytes.byteLength / 1048576).toFixed(1)} MiB)`);
			const r = await installApkBytes(vm, bytes, label);
			if (r.ok) {
				installed.push(label);
				if (app.pkg) existing.add(app.pkg);
			} else {
				failed.push(`${label} (${r.output})`);
			}
		} catch (err) {
			failed.push(`${label} (${(err as Error)?.message ?? err})`);
		}
	}

	const summary = `installed ${installed.length}${installed.length ? ` (${installed.join(", ")})` : ""}, skipped ${skipped.length}, failed ${failed.length}`;
	return { ok: failed.length === 0, summary, installed, skipped, failed };
}
