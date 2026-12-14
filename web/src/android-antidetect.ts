// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// Guest Android antidetect profile parsing, sanitized POSIX sh provisioning, and live audit helpers.
import type { KernelHandle } from "../../js/core/instance.ts";
import { execWithin } from "./android-manifest.ts";

const EXEC_MS = 45000;
const CHUNK_BYTES = 262144;
export const RESETPROP_GUEST_PATH = "/data/local/tmp/resetprop";
const RESETPROP_FILE_PATH = "/data/local/tmp/antidetect.prop";

export interface AntidetectProfile {
	enabled: boolean;
	hideRootEmu: boolean;
	preset: string;
	fingerprintSeed: string;
	brand: string;
	manufacturer: string;
	model: string;
	device: string;
	product: string;
	board: string;
	hardware: string;
	buildFingerprint: string;
	buildId: string;
	buildDisplay: string;
	securityPatch: string;
	glVendor: string;
	glRenderer: string;
	locale: string;
	carrier: string;
	mccMnc: string;
	countryIso: string;
	androidId: string;
	serialno: string;
	imei: string;
	imsi: string;
	iccid: string;
	btMac: string;
	wifiSsid: string;
	gaid: string;
	batteryLevel: number;
	batteryTemp: number;
	hostname: string;
}

export interface AntidetectResult {
	ok: boolean;
	summary: string;
	audit?: Record<string, string>;
}

const HEX_ID_RE = /^[0-9a-fA-F]{1,64}$/;
const DIGITS_RE = /^[0-9]{1,24}$/;
const MAC_RE = /^(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}$/;
const GAID_RE = /^[0-9a-fA-F-]{1,40}$/;
const PATCH_RE = /^[0-9-]{4,16}$/;
const TZ_RE = /^[A-Za-z0-9_+\-/]{1,64}$/;
const LOCALE_RE = /^[A-Za-z0-9_-]{1,32}$/;
const COUNTRY_RE = /^[A-Za-z]{2,4}$/;
const HOST_RE = /^[A-Za-z0-9][A-Za-z0-9.-]{0,62}$/;
const PROP_RE = /^[A-Za-z0-9._:/+-]{1,160}$/;
const LABEL_RE = /^[A-Za-z0-9 ._,:/+-]{1,160}$/;
const RENDERER_RE = /^[A-Za-z0-9 ._,:/+()-]{1,160}$/;
const CARRIER_RE = /^[A-Za-z0-9 ._,:&/+-]{1,80}$/;
const DISPLAY_RE = /^[A-Za-z0-9 ._,:/+()-]{1,160}$/;

const STRING_KEYS = [
	"preset", "fingerprintSeed", "brand", "manufacturer", "model", "device", "product", "board", "hardware",
	"buildFingerprint", "buildId", "buildDisplay", "securityPatch", "glVendor", "glRenderer", "locale",
	"carrier", "mccMnc", "countryIso", "androidId", "serialno", "imei", "imsi", "iccid", "btMac",
	"wifiSsid", "gaid", "hostname",
] as const;

function allow(value: unknown, re: RegExp): string {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	return re.test(trimmed) ? trimmed : "";
}

function shQuote(value: string): string {
	return `'${value.replace(/'/g, "'\\''")}'`;
}

function clampInt(value: number, min: number, max: number, fallback: number): number {
	if (!Number.isFinite(value)) return fallback;
	return Math.max(min, Math.min(max, Math.round(value)));
}

/** Validates and normalizes a raw antidetect payload; returns `null` when malformed. */
export function parseAntidetectProfile(raw: unknown): AntidetectProfile | null {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
	const r = raw as Record<string, unknown>;
	if (typeof r.enabled !== "boolean") return null;
	if (r.hideRootEmu !== undefined && typeof r.hideRootEmu !== "boolean") return null;

	const strings: Record<string, string> = {};
	for (const key of STRING_KEYS) {
		const val = r[key];
		if (val !== undefined && typeof val !== "string") return null;
		strings[key] = typeof val === "string" ? val.trim() : "";
	}

	let batteryLevel = 75;
	if (r.batteryLevel !== undefined) {
		if (typeof r.batteryLevel !== "number" || !Number.isFinite(r.batteryLevel)) return null;
		batteryLevel = clampInt(r.batteryLevel, 1, 100, 75);
	}

	let batteryTemp = 300;
	if (r.batteryTemp !== undefined) {
		if (typeof r.batteryTemp !== "number" || !Number.isFinite(r.batteryTemp)) return null;
		batteryTemp = clampInt(r.batteryTemp, 0, 600, 300);
	}

	return {
		enabled: r.enabled,
		hideRootEmu: r.hideRootEmu ?? true,
		preset: strings.preset!,
		fingerprintSeed: strings.fingerprintSeed!,
		brand: strings.brand!,
		manufacturer: strings.manufacturer!,
		model: strings.model!,
		device: strings.device!,
		product: strings.product!,
		board: strings.board!,
		hardware: strings.hardware!,
		buildFingerprint: strings.buildFingerprint!,
		buildId: strings.buildId!,
		buildDisplay: strings.buildDisplay!,
		securityPatch: strings.securityPatch!,
		glVendor: strings.glVendor!,
		glRenderer: strings.glRenderer!,
		locale: strings.locale!,
		carrier: strings.carrier!,
		mccMnc: strings.mccMnc!,
		countryIso: strings.countryIso!,
		androidId: strings.androidId!,
		serialno: strings.serialno!,
		imei: strings.imei!,
		imsi: strings.imsi!,
		iccid: strings.iccid!,
		btMac: strings.btMac!,
		wifiSsid: strings.wifiSsid!,
		gaid: strings.gaid!,
		batteryLevel,
		batteryTemp,
		hostname: strings.hostname!,
	};
}

function sanitizeProfile(profile: AntidetectProfile): AntidetectProfile {
	return {
		enabled: Boolean(profile.enabled),
		hideRootEmu: Boolean(profile.hideRootEmu),
		preset: allow(profile.preset, PROP_RE),
		fingerprintSeed: allow(profile.fingerprintSeed, HEX_ID_RE),
		brand: allow(profile.brand, PROP_RE),
		manufacturer: allow(profile.manufacturer, PROP_RE),
		model: allow(profile.model, LABEL_RE),
		device: allow(profile.device, PROP_RE),
		product: allow(profile.product, PROP_RE),
		board: allow(profile.board, PROP_RE),
		hardware: allow(profile.hardware, PROP_RE),
		buildFingerprint: allow(profile.buildFingerprint, PROP_RE),
		buildId: allow(profile.buildId, PROP_RE),
		buildDisplay: allow(profile.buildDisplay, DISPLAY_RE),
		securityPatch: allow(profile.securityPatch, PATCH_RE),
		glVendor: allow(profile.glVendor, LABEL_RE),
		glRenderer: allow(profile.glRenderer, RENDERER_RE),
		locale: allow(profile.locale, LOCALE_RE),
		carrier: allow(profile.carrier, CARRIER_RE),
		mccMnc: allow(profile.mccMnc, DIGITS_RE),
		countryIso: allow(profile.countryIso, COUNTRY_RE),
		androidId: allow(profile.androidId, HEX_ID_RE).toLowerCase(),
		serialno: allow(profile.serialno, PROP_RE),
		imei: allow(profile.imei, DIGITS_RE),
		imsi: allow(profile.imsi, DIGITS_RE),
		iccid: allow(profile.iccid, DIGITS_RE),
		btMac: allow(profile.btMac, MAC_RE).toLowerCase(),
		wifiSsid: allow(profile.wifiSsid, LABEL_RE),
		gaid: allow(profile.gaid, GAID_RE).toLowerCase(),
		batteryLevel: clampInt(profile.batteryLevel, 1, 100, 75),
		batteryTemp: clampInt(profile.batteryTemp, 0, 600, 300),
		hostname: allow(profile.hostname, HOST_RE),
	};
}

/**
 * Builds a single-invocation POSIX `sh` script applying sanitized stealth settings, system properties,
 * optional `resetprop` read-only overrides, battery spoofing, and `/data/local/tmp/antidetect.json`.
 * Returns `""` when `profile.enabled` is false.
 */
export function buildAntidetectScript(profile: AntidetectProfile, timezone?: string): string {
	if (!profile.enabled) return "";
	const p = sanitizeProfile(profile);
	const tz = allow(timezone ?? "", TZ_RE);
	const lines: string[] = [];

	const putSetting = (ns: "secure" | "global", key: string, val: string) => {
		if (val) lines.push(`settings put ${ns} ${key} ${shQuote(val)} || true`);
	};
	const putProp = (key: string, val: string) => {
		if (val) lines.push(`setprop ${key} ${shQuote(val)} || true`);
	};

	putSetting("secure", "android_id", p.androidId);
	putSetting("global", "device_name", p.model);
	putSetting("secure", "bluetooth_name", p.model);
	putSetting("secure", "bluetooth_address", p.btMac);
	if (p.hideRootEmu) {
		putSetting("global", "adb_enabled", "0");
		putSetting("global", "development_settings_enabled", "0");
	}

	if (tz) {
		putSetting("global", "auto_time_zone", "0");
		putProp("persist.sys.timezone", tz);
	}
	putProp("persist.sys.locale", p.locale);
	putProp("persist.sys.country", p.countryIso);
	putProp("net.hostname", p.hostname);

	putProp("gsm.sim.operator.alpha", p.carrier);
	putProp("gsm.operator.alpha", p.carrier);
	putProp("gsm.sim.operator.numeric", p.mccMnc);
	putProp("gsm.operator.numeric", p.mccMnc);
	putProp("gsm.sim.operator.iso-country", p.countryIso);
	putProp("gsm.operator.iso-country", p.countryIso);
	putProp("gsm.sim.state", "READY");

	putProp("persist.sys.antidetect.preset", p.preset);
	putProp("persist.sys.antidetect.imei", p.imei);
	putProp("persist.sys.antidetect.gaid", p.gaid);
	putProp("persist.sys.antidetect.seed", p.fingerprintSeed);
	if (p.hideRootEmu) {
		putProp("init.svc.adbd", "stopped");
		putProp("sys.oem_unlock_allowed", "0");
	}

	const resetProps: Array<[string, string]> = [
		["ro.product.brand", p.brand],
		["ro.product.manufacturer", p.manufacturer],
		["ro.product.model", p.model],
		["ro.product.device", p.device],
		["ro.product.name", p.product],
		["ro.product.board", p.board],
		["ro.hardware", p.hardware],
		["ro.boot.hardware", p.hardware],
		["ro.build.product", p.device],
		["ro.build.fingerprint", p.buildFingerprint],
		["ro.bootimage.build.fingerprint", p.buildFingerprint],
		["ro.build.id", p.buildId],
		["ro.build.display.id", p.buildDisplay],
		["ro.build.version.security_patch", p.securityPatch],
		["ro.serialno", p.serialno],
		["ro.boot.serialno", p.serialno],
		["ro.hardware.egl", p.glVendor],
		["ro.system.build.id", p.buildId],
		["ro.vendor.build.id", p.buildId],
		["ro.product.build.id", p.buildId],
		["ro.product.locale", p.locale],
	];
	for (const part of ["system", "vendor", "product", "odm", "system_ext"]) {
		resetProps.push(
			[`ro.product.${part}.brand`, p.brand],
			[`ro.product.${part}.manufacturer`, p.manufacturer],
			[`ro.product.${part}.model`, p.model],
			[`ro.product.${part}.device`, p.device],
			[`ro.product.${part}.name`, p.product],
			[`ro.${part}.build.fingerprint`, p.buildFingerprint],
		);
	}
	if (p.hideRootEmu) {
		resetProps.push(
			["ro.debuggable", "0"],
			["ro.secure", "1"],
			["ro.build.type", "user"],
			["ro.system.build.type", "user"],
			["ro.vendor.build.type", "user"],
			["ro.product.build.type", "user"],
			["ro.build.tags", "release-keys"],
			["ro.system.build.tags", "release-keys"],
			["ro.vendor.build.tags", "release-keys"],
			["ro.product.build.tags", "release-keys"],
			["ro.boot.verifiedbootstate", "green"],
			["ro.boot.flash.locked", "1"],
			["ro.boot.vbmeta.device_state", "locked"],
			["ro.kernel.qemu", "0"],
			["ro.boot.qemu", "0"],
		);
		if (p.product) resetProps.push(["ro.build.flavor", `${p.product}-user`]);
	}
	const validResetProps = resetProps.filter(([, val]) => val.length > 0 && !/[\r\n]/.test(val));
	const resetBody = validResetProps
		.map(([key, val]) => `    "$RP" -n ${key} ${shQuote(val)} >/dev/null 2>&1 || "$RP" ${key} ${shQuote(val)} >/dev/null 2>&1 || true`);
	lines.push(
		"mkdir -p /data/local/tmp 2>/dev/null || true",
		'RP="$(command -v resetprop 2>/dev/null || true)"',
		`if [ -z "$RP" ] && [ -x ${RESETPROP_GUEST_PATH} ]; then RP=${RESETPROP_GUEST_PATH}; fi`,
	);
	if (validResetProps.length > 0) {
		const propLines = validResetProps.map(([key, val]) => `${key}=${val}`);
		lines.push(
			`cat <<'__WD_PROPS__' > ${RESETPROP_FILE_PATH} 2>/dev/null || true`,
			...propLines,
			"__WD_PROPS__",
			'if [ -n "$RP" ]; then',
			`  if ! "$RP" -n --file ${RESETPROP_FILE_PATH} >/dev/null 2>&1 && ! "$RP" --file ${RESETPROP_FILE_PATH} >/dev/null 2>&1; then`,
			...resetBody,
			"  fi",
			"fi",
		);
	}

	lines.push(
		"dumpsys battery set ac 0 >/dev/null 2>&1 || true",
		"dumpsys battery set usb 0 >/dev/null 2>&1 || true",
		`dumpsys battery set level ${p.batteryLevel} >/dev/null 2>&1 || true`,
		`dumpsys battery set temp ${p.batteryTemp} >/dev/null 2>&1 || true`,
	);

	const persistedJson = JSON.stringify({ ...p, ...(tz ? { timezone: tz } : {}) }).replace(/'/g, "\\u0027");
	lines.push(
		"mkdir -p /data/local/tmp 2>/dev/null || true",
		`printf '%s\\n' '${persistedJson}' > /data/local/tmp/antidetect.json 2>/dev/null && chmod 644 /data/local/tmp/antidetect.json 2>/dev/null || true`,
		`printf 'antidetect applied: preset=%s model=%s aid=%s carrier=%s host=%s resetprop=%s\\n' ${shQuote(p.preset || "-")} ${shQuote(p.model || "-")} ${shQuote(p.androidId || "-")} ${shQuote(p.carrier || "-")} ${shQuote(p.hostname || "-")} "\${RP:-MISSING}"`,
	);

	return lines.join("\n");
}

async function readStreamText(stream: ReadableStream<Uint8Array>): Promise<string> {
	const reader = stream.getReader();
	const dec = new TextDecoder();
	let out = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return out + dec.decode();
		out += dec.decode(value, { stream: true });
	}
}

/** Ensures `resetprop` exists inside the guest (fetching from `/api/antidetect/resetprop` when absent). Never rejects. */
export async function ensureGuestResetprop(
	vm: KernelHandle,
	opts: { baseUrl?: string; fetchImpl?: typeof fetch } = {},
): Promise<{ ok: boolean; path?: string; error?: string }> {
	try {
		const probe = await execWithin(vm, 5000, "sh", [
			"-c",
			`if command -v resetprop >/dev/null 2>&1; then command -v resetprop; elif [ -x ${RESETPROP_GUEST_PATH} ]; then echo ${RESETPROP_GUEST_PATH}; fi`,
		]);
		const existing = probe.exitCode === 0 ? probe.stdout.trim() : "";
		if (existing) return { ok: true, path: existing };

		const base = (opts.baseUrl ?? (typeof location !== "undefined" ? location.origin : "")).replace(/\/+$/, "");
		if (!base && !opts.fetchImpl) {
			return { ok: false, error: "resetprop endpoint unavailable" };
		}
		const fetchFn = opts.fetchImpl ?? fetch;
		const res = await fetchFn(`${base}/api/antidetect/resetprop`, { cache: "force-cache" });
		if (!res.ok) {
			return { ok: false, error: `resetprop fetch failed (HTTP ${res.status})` };
		}
		const bytes = new Uint8Array(await res.arrayBuffer());
		if (bytes.byteLength < 64 || bytes[0] !== 0x7f || bytes[1] !== 0x45 || bytes[2] !== 0x4c || bytes[3] !== 0x46 || bytes[4] !== 2) {
			return { ok: false, error: "invalid resetprop ELF binary" };
		}
		const proc = await vm.spawn(
			"sh",
			["-c", `mkdir -p /data/local/tmp && cat > ${RESETPROP_GUEST_PATH}.part && chmod 755 ${RESETPROP_GUEST_PATH}.part && mv ${RESETPROP_GUEST_PATH}.part ${RESETPROP_GUEST_PATH}`],
			{ pty: false },
		);
		const outP = readStreamText(proc.stdout);
		const errP = readStreamText(proc.stderr);
		const writer = proc.stdin.getWriter();
		try {
			for (let offset = 0; offset < bytes.byteLength; offset += CHUNK_BYTES) {
				await writer.write(bytes.subarray(offset, Math.min(bytes.byteLength, offset + CHUNK_BYTES)));
			}
			await writer.close();
		} catch (err) {
			await writer.abort().catch(() => {});
			return { ok: false, error: `resetprop stream failed: ${(err as Error)?.message ?? err}` };
		}
		const [stdout, stderr, end] = await Promise.all([outP, errP, proc.ended]);
		if (end.type !== "exit" || end.code !== 0) {
			return { ok: false, error: `${stdout} ${stderr}`.trim() || `exit ${end.type === "exit" ? end.code : "signal"}` };
		}
		return { ok: true, path: RESETPROP_GUEST_PATH };
	} catch (err) {
		return { ok: false, error: (err as Error)?.message ?? String(err) };
	}
}

/** Read-only `sh -c` audit snippet reading live guest identity settings, props, and persisted profile. */
export const ANTIDETECT_AUDIT_CMD = [
	`printf 'android_id=%s\\n' "$(settings get secure android_id 2>/dev/null)"`,
	`printf 'model=%s\\n' "$(getprop ro.product.model 2>/dev/null)"`,
	`printf 'brand=%s\\n' "$(getprop ro.product.brand 2>/dev/null)"`,
	`printf 'hardware=%s\\n' "$(getprop ro.hardware 2>/dev/null)"`,
	`printf 'tags=%s\\n' "$(getprop ro.build.tags 2>/dev/null)"`,
	`printf 'fingerprint=%s\\n' "$(getprop ro.build.fingerprint 2>/dev/null)"`,
	`printf 'build_display=%s\\n' "$(getprop ro.build.display.id 2>/dev/null)"`,
	`printf 'timezone=%s\\n' "$(getprop persist.sys.timezone 2>/dev/null)"`,
	`printf 'locale=%s\\n' "$(getprop persist.sys.locale 2>/dev/null)"`,
	`printf 'carrier=%s\\n' "$(getprop gsm.sim.operator.alpha 2>/dev/null)"`,
	`printf 'mcc_mnc=%s\\n' "$(getprop gsm.sim.operator.numeric 2>/dev/null)"`,
	`printf 'country_iso=%s\\n' "$(getprop gsm.sim.operator.iso-country 2>/dev/null)"`,
	`printf 'hostname=%s\\n' "$(getprop net.hostname 2>/dev/null)"`,
	`printf 'preset=%s\\n' "$(getprop persist.sys.antidetect.preset 2>/dev/null)"`,
	`printf 'imei=%s\\n' "$(getprop persist.sys.antidetect.imei 2>/dev/null)"`,
	`printf 'adb_enabled=%s\\n' "$(settings get global adb_enabled 2>/dev/null)"`,
	`printf 'qemu=%s\\n' "$(getprop ro.kernel.qemu 2>/dev/null)"`,
	`printf 'debuggable=%s\\n' "$(getprop ro.debuggable 2>/dev/null)"`,
	`dumpsys battery 2>/dev/null | tr -d '\\r' | { set -f; ac=""; usb=""; lvl=""; while IFS=: read -r k v; do set -- $k; k="$*"; set -- $v; v="\${1:-}"; case "$k" in "AC powered") ac="$v" ;; "USB powered") usb="$v" ;; "level") lvl="$v" ;; esac; done; printf 'battery_ac=%s\\nbattery_usb=%s\\nbattery_level=%s\\n' "$ac" "$usb" "$lvl"; }`,
	`printf 'resetprop=%s\\n' "$(command -v resetprop 2>/dev/null || ([ -x ${RESETPROP_GUEST_PATH} ] && echo ${RESETPROP_GUEST_PATH}) || echo MISSING)"`,
	`if [ -r /data/local/tmp/antidetect.json ]; then printf 'antidetect_json=%s\\n' "$(tr -d '\\n\\r' </data/local/tmp/antidetect.json 2>/dev/null)"; else printf 'antidetect_json=\\n'; fi`,
].join("\n");

function parseAuditStdout(stdout: string): Record<string, string> {
	const audit: Record<string, string> = {};
	for (const rawLine of stdout.split(/\r?\n/)) {
		const idx = rawLine.indexOf("=");
		if (idx <= 0) continue;
		const key = rawLine.slice(0, idx).trim();
		const val = rawLine.slice(idx + 1).trim();
		if (key) audit[key] = val;
	}
	return audit;
}

/** Applies an `AntidetectProfile` inside the guest via `vm.exec("sh", ["-c", ...])`. Never rejects. */
export async function applyAntidetect(
	vm: KernelHandle,
	profile: AntidetectProfile,
	timezone?: string,
	opts: { baseUrl?: string; fetchImpl?: typeof fetch } = {},
): Promise<AntidetectResult> {
	if (!profile.enabled) return { ok: true, summary: "antidetect disabled (skipped)" };
	const script = buildAntidetectScript(profile, timezone);
	if (!script) return { ok: false, summary: "antidetect skipped: empty script" };
	if (opts.baseUrl || opts.fetchImpl || (typeof location !== "undefined" && location.origin)) {
		await ensureGuestResetprop(vm, opts).catch(() => {});
	}
	try {
		const r = await execWithin(vm, EXEC_MS, "sh", ["-c", script]);
		if (r.exitCode !== 0) {
			const msg = `${r.stderr}${r.stdout}`.trim().split(/\r?\n/).join("; ") || `exit ${r.exitCode}`;
			return { ok: false, summary: `antidetect failed (${msg})` };
		}
		const line = r.stdout.trim().split(/\r?\n/).pop()?.trim();
		return {
			ok: true,
			summary: line || `antidetect applied: preset=${profile.preset || "-"} model=${profile.model || "-"}`,
		};
	} catch (e) {
		return { ok: false, summary: `antidetect failed: ${(e as Error)?.message ?? e}` };
	}
}

/** Audits current guest stealth state via `ANTIDETECT_AUDIT_CMD`. Never rejects. */
export async function auditAntidetect(vm: KernelHandle): Promise<AntidetectResult> {
	try {
		const r = await execWithin(vm, EXEC_MS, "sh", ["-c", ANTIDETECT_AUDIT_CMD]);
		if (r.exitCode !== 0) {
			const msg = `${r.stderr}${r.stdout}`.trim().split(/\r?\n/).join("; ") || `exit ${r.exitCode}`;
			return { ok: false, summary: `audit failed (${msg})` };
		}
		const audit = parseAuditStdout(r.stdout);
		const summary = `model=${audit.model || "-"} brand=${audit.brand || "-"} hw=${audit.hardware || "-"} tags=${audit.tags || "-"} resetprop=${audit.resetprop || "-"} aid=${audit.android_id || "-"} tz=${audit.timezone || "-"} loc=${audit.locale || "-"} carrier=${audit.carrier || "-"} host=${audit.hostname || "-"} display=${audit.build_display || "-"} mcc=${audit.mcc_mnc || "-"}`;
		return { ok: true, summary, audit };
	} catch (e) {
		return { ok: false, summary: `audit failed: ${(e as Error)?.message ?? e}` };
	}
}
