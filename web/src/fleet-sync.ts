// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Normalized input & command sync protocol between the /fleet coordinator and embedded android.ts iframes.
import { parseAntidetectProfile, type AntidetectProfile } from "./android-antidetect.ts";
import type { TouchInput } from "./android-input.ts";

export type SyncTouchEvent = { kind: "touch"; input: TouchInput };
export type SyncKeyEvent = { kind: "key"; code: number; down: boolean };
export type SyncActionEvent = { kind: "action"; action: "back" | "home" | "apps" | "releaseAll" };
export type SyncEvent = SyncTouchEvent | SyncKeyEvent | SyncActionEvent;

export type FleetSyncMessage =
	| { type: "wasmdroid:sync-role"; emit: boolean }
	| { type: "wasmdroid:sync-apply"; event: SyncEvent }
	| { type: "wasmdroid:sync-exec"; id?: string; text?: string; shell?: string }
	| { type: "wasmdroid:sync-event"; source: string; event: SyncEvent }
	| { type: "wasmdroid:sync-exec-result"; id?: string; source: string; ok: boolean; stdout: string; stderr: string }
	| { type: "wasmdroid:antidetect-apply"; id?: string; antidetect?: AntidetectProfile; timezone?: string }
	| { type: "wasmdroid:antidetect-audit"; id?: string }
	| { type: "wasmdroid:antidetect-result"; id?: string; source: string; ok: boolean; summary: string; audit?: Record<string, string> }
	| { type: "wasmdroid:starter-apps-install"; id?: string; files?: string[] }
	| { type: "wasmdroid:starter-apps-result"; id?: string; source: string; ok: boolean; summary: string; installed?: string[]; skipped?: string[]; failed?: string[] };

const TOUCH_KINDS = new Set<TouchInput["kind"]>(["down", "move", "up", "cancel", "wheel", "context"]);
const SYNC_ACTIONS = new Set<SyncActionEvent["action"]>(["back", "home", "apps", "releaseAll"]);

export function parseSyncEvent(raw: unknown): SyncEvent | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Record<string, unknown>;
	if (r.kind === "touch") {
		if (!r.input || typeof r.input !== "object") return null;
		const inp = r.input as Record<string, unknown>;
		if (typeof inp.kind !== "string" || !TOUCH_KINDS.has(inp.kind as TouchInput["kind"])) return null;
		if (typeof inp.x !== "number" || !Number.isFinite(inp.x) || typeof inp.y !== "number" || !Number.isFinite(inp.y)) return null;
		if (inp.deltaY !== undefined && (typeof inp.deltaY !== "number" || !Number.isFinite(inp.deltaY))) return null;
		const out: TouchInput = { kind: inp.kind as TouchInput["kind"], x: inp.x, y: inp.y };
		if (inp.deltaY !== undefined) out.deltaY = inp.deltaY;
		return { kind: "touch", input: out };
	}
	if (r.kind === "key") {
		if (typeof r.code !== "number" || !Number.isInteger(r.code) || r.code < 0 || typeof r.down !== "boolean") return null;
		return { kind: "key", code: r.code, down: r.down };
	}
	if (r.kind === "action") {
		if (typeof r.action !== "string" || !SYNC_ACTIONS.has(r.action as SyncActionEvent["action"])) return null;
		return { kind: "action", action: r.action as SyncActionEvent["action"] };
	}
	return null;
}

export function parseSyncMessage(raw: unknown): FleetSyncMessage | null {
	if (!raw || typeof raw !== "object") return null;
	const m = raw as Record<string, unknown>;
	switch (m.type) {
		case "wasmdroid:sync-role":
			return typeof m.emit === "boolean" ? { type: "wasmdroid:sync-role", emit: m.emit } : null;
		case "wasmdroid:sync-apply": {
			const event = parseSyncEvent(m.event);
			return event ? { type: "wasmdroid:sync-apply", event } : null;
		}
		case "wasmdroid:sync-exec": {
			const text = typeof m.text === "string" && m.text.length > 0 ? m.text : undefined;
			const shell = typeof m.shell === "string" && m.shell.length > 0 ? m.shell : undefined;
			if (!text && !shell) return null;
			const id = typeof m.id === "string" ? m.id : undefined;
			return { type: "wasmdroid:sync-exec", ...(id ? { id } : {}), ...(text ? { text } : {}), ...(shell ? { shell } : {}) };
		}
		case "wasmdroid:sync-event": {
			const event = parseSyncEvent(m.event);
			if (!event || typeof m.source !== "string") return null;
			return { type: "wasmdroid:sync-event", source: m.source, event };
		}
		case "wasmdroid:sync-exec-result": {
			if (typeof m.source !== "string" || typeof m.ok !== "boolean" || typeof m.stdout !== "string" || typeof m.stderr !== "string") return null;
			const id = typeof m.id === "string" ? m.id : undefined;
			return { type: "wasmdroid:sync-exec-result", ...(id ? { id } : {}), source: m.source, ok: m.ok, stdout: m.stdout, stderr: m.stderr };
		}
		case "wasmdroid:antidetect-apply": {
			const id = typeof m.id === "string" && m.id.length > 0 ? m.id : undefined;
			let antidetect: AntidetectProfile | undefined;
			if (m.antidetect !== undefined) {
				const parsed = parseAntidetectProfile(m.antidetect);
				if (!parsed) return null;
				antidetect = parsed;
			}
			let timezone: string | undefined;
			if (m.timezone !== undefined) {
				if (typeof m.timezone !== "string") return null;
				const trimmed = m.timezone.trim();
				if (trimmed) timezone = trimmed;
			}
			return {
				type: "wasmdroid:antidetect-apply",
				...(id ? { id } : {}),
				...(antidetect ? { antidetect } : {}),
				...(timezone ? { timezone } : {}),
			};
		}
		case "wasmdroid:antidetect-audit": {
			if (m.id !== undefined && typeof m.id !== "string") return null;
			const id = typeof m.id === "string" ? m.id.trim() : "";
			return { type: "wasmdroid:antidetect-audit", ...(id ? { id } : {}) };
		}
		case "wasmdroid:antidetect-result": {
			if (typeof m.source !== "string" || typeof m.ok !== "boolean" || typeof m.summary !== "string") return null;
			const id = typeof m.id === "string" && m.id.length > 0 ? m.id : undefined;
			let audit: Record<string, string> | undefined;
			if (m.audit !== undefined) {
				if (!m.audit || typeof m.audit !== "object" || Array.isArray(m.audit)) return null;
				const next: Record<string, string> = {};
				for (const [k, v] of Object.entries(m.audit as Record<string, unknown>)) {
					if (typeof v !== "string") return null;
					next[k] = v;
				}
				audit = next;
			}
			return {
				type: "wasmdroid:antidetect-result",
				...(id ? { id } : {}),
				source: m.source,
				ok: m.ok,
				summary: m.summary,
				...(audit ? { audit } : {}),
			};
		}
		case "wasmdroid:starter-apps-install": {
			const id = typeof m.id === "string" && m.id.length > 0 ? m.id : undefined;
			let files: string[] | undefined;
			if (m.files !== undefined) {
				if (!Array.isArray(m.files) || m.files.some((f) => typeof f !== "string" || !f.trim())) return null;
				files = m.files.map((f) => f.trim());
			}
			return {
				type: "wasmdroid:starter-apps-install",
				...(id ? { id } : {}),
				...(files ? { files } : {}),
			};
		}
		case "wasmdroid:starter-apps-result": {
			if (typeof m.source !== "string" || typeof m.ok !== "boolean" || typeof m.summary !== "string") return null;
			const id = typeof m.id === "string" && m.id.length > 0 ? m.id : undefined;
			const strList = (v: unknown): string[] | undefined | null => {
				if (v === undefined) return undefined;
				if (!Array.isArray(v) || v.some((x) => typeof x !== "string")) return null;
				return v as string[];
			};
			const installed = strList(m.installed);
			const skipped = strList(m.skipped);
			const failed = strList(m.failed);
			if (installed === null || skipped === null || failed === null) return null;
			return {
				type: "wasmdroid:starter-apps-result",
				...(id ? { id } : {}),
				source: m.source,
				ok: m.ok,
				summary: m.summary,
				...(installed ? { installed } : {}),
				...(skipped ? { skipped } : {}),
				...(failed ? { failed } : {}),
			};
		}
		default:
			return null;
	}
}

/** Encodes text for Android's `input text` command (spaces must be `%s`). */
export function shellEscapeInputText(text: string): string {
	return text.replace(/%/g, "%%").replace(/ /g, "%s");
}

const LOOPBACK_SUBDOMAIN_RE = /^(?:127\.0\.0\.1|localhost|[a-z0-9][a-z0-9_-]{0,31}\.localhost)$/;

/** True when `origin` matches `pageOrigin` or both are HTTP loopback/subdomain-localhost origins on the same port. */
export function isTrustedFleetOrigin(origin: string, pageOrigin: string): boolean {
	if (origin === pageOrigin) return true;
	try {
		const a = new URL(origin);
		const b = new URL(pageOrigin);
		if (a.protocol !== "http:" || b.protocol !== "http:") return false;
		if ((a.port || "80") !== (b.port || "80")) return false;
		return LOOPBACK_SUBDOMAIN_RE.test(a.hostname) && LOOPBACK_SUBDOMAIN_RE.test(b.hostname);
	} catch {
		return false;
	}
}
