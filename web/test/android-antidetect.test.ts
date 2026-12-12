// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { KernelHandle } from "../../js/core/instance.ts";
import type { ExecResult } from "../../js/core/tty.ts";
import {
	ANTIDETECT_AUDIT_CMD,
	applyAntidetect,
	auditAntidetect,
	buildAntidetectScript,
	parseAntidetectProfile,
	type AntidetectProfile,
} from "../src/android-antidetect.ts";
import { parseSyncMessage } from "../src/fleet-sync.ts";

function sampleProfile(overrides: Partial<AntidetectProfile> = {}): AntidetectProfile {
	return {
		enabled: true,
		hideRootEmu: true,
		preset: "pixel-9-pro",
		fingerprintSeed: "a1b2c3d4e5f60718",
		brand: "google",
		manufacturer: "Google",
		model: "Pixel 9 Pro",
		device: "caiman",
		product: "caiman",
		board: "caiman",
		hardware: "caiman",
		buildFingerprint: "google/caiman/caiman:15/AP4A.250205.002/12824020:user/release-keys",
		buildId: "AP4A.250205.002",
		buildDisplay: "AP4A.250205.002",
		securityPatch: "2025-02-05",
		glVendor: "ARM",
		glRenderer: "Mali-G715-Immortalis MC7",
		locale: "en-US",
		carrier: "T-Mobile",
		mccMnc: "310260",
		countryIso: "US",
		androidId: "0123456789abcdef",
		serialno: "48291FQHN0012A",
		imei: "354612345678901",
		imsi: "310260123456789",
		iccid: "8901260123456789012",
		btMac: "02:aa:bb:cc:dd:ee",
		wifiSsid: "Home-WiFi-5G",
		gaid: "11111111-2222-4333-8444-555555555555",
		batteryLevel: 82,
		batteryTemp: 295,
		hostname: "pixel-9-pro-a1b2",
		...overrides,
	};
}

function fakeVm(answer: (file: string, args: string[]) => Partial<ExecResult> | Error) {
	const calls: Array<{ file: string; args: string[] }> = [];
	const vm = {
		exec(file: string, args: string[]) {
			calls.push({ file, args });
			const a = answer(file, args);
			return a instanceof Error
				? Promise.reject(a)
				: Promise.resolve({ stdout: "", stderr: "", exitCode: 0, signal: null, ...a });
		},
	};
	return { vm: vm as unknown as KernelHandle, calls };
}

test("parseAntidetectProfile validates, normalizes, and rejects malformed payloads", () => {
	const parsed = parseAntidetectProfile({
		enabled: true,
		model: "  Pixel 9 Pro  ",
		batteryLevel: 88.6,
		batteryTemp: 312.2,
	});
	assert.ok(parsed);
	assert.equal(parsed.enabled, true);
	assert.equal(parsed.hideRootEmu, true);
	assert.equal(parsed.model, "Pixel 9 Pro");
	assert.equal(parsed.batteryLevel, 89);
	assert.equal(parsed.batteryTemp, 312);

	assert.equal(parseAntidetectProfile(null), null);
	assert.equal(parseAntidetectProfile([]), null);
	assert.equal(parseAntidetectProfile({}), null);
	assert.equal(parseAntidetectProfile({ enabled: "true" }), null);
	assert.equal(parseAntidetectProfile({ enabled: true, hideRootEmu: "no" }), null);
	assert.equal(parseAntidetectProfile({ enabled: true, model: 123 }), null);
	assert.equal(parseAntidetectProfile({ enabled: true, batteryLevel: Number.NaN }), null);
});

test("buildAntidetectScript emits settings, setprop, resetprop guard, battery, and persisted json when enabled", () => {
	const script = buildAntidetectScript(sampleProfile(), "America/New_York");
	assert.ok(script.includes("settings put secure android_id '0123456789abcdef' || true"));
	assert.ok(script.includes("settings put global device_name 'Pixel 9 Pro' || true"));
	assert.ok(script.includes("settings put secure bluetooth_name 'Pixel 9 Pro' || true"));
	assert.ok(script.includes("settings put secure bluetooth_address '02:aa:bb:cc:dd:ee' || true"));
	assert.ok(script.includes("settings put global adb_enabled '0' || true"));
	assert.ok(script.includes("settings put global development_settings_enabled '0' || true"));

	assert.ok(script.includes("setprop persist.sys.timezone 'America/New_York' || true"));
	assert.ok(script.includes("setprop persist.sys.locale 'en-US' || true"));
	assert.ok(script.includes("setprop persist.sys.country 'US' || true"));
	assert.ok(script.includes("setprop net.hostname 'pixel-9-pro-a1b2' || true"));
	assert.ok(script.includes("setprop gsm.sim.operator.alpha 'T-Mobile' || true"));
	assert.ok(script.includes("setprop gsm.operator.numeric '310260' || true"));
	assert.ok(script.includes("setprop gsm.sim.state 'READY' || true"));
	assert.ok(script.includes("setprop persist.sys.antidetect.imei '354612345678901' || true"));
	assert.ok(script.includes("setprop init.svc.adbd 'stopped' || true"));
	assert.ok(script.includes("setprop sys.oem_unlock_allowed '0' || true"));

	assert.ok(script.includes("if command -v resetprop >/dev/null 2>&1; then"));
	assert.ok(script.includes("resetprop ro.product.model 'Pixel 9 Pro' || true"));
	assert.ok(script.includes("resetprop ro.build.fingerprint 'google/caiman/caiman:15/AP4A.250205.002/12824020:user/release-keys' || true"));
	assert.ok(script.includes("resetprop ro.debuggable '0' || true"));
	assert.ok(script.includes("resetprop ro.kernel.qemu '0' || true"));
	assert.ok(script.includes("resetprop ro.boot.qemu '0' || true"));
	assert.ok(script.includes("dumpsys battery set level 82"));
	assert.ok(script.includes("dumpsys battery set temp 295"));
	assert.ok(script.includes("/data/local/tmp/antidetect.json"));
	assert.ok(script.includes("chmod 644 /data/local/tmp/antidetect.json"));

	assert.equal(buildAntidetectScript(sampleProfile({ enabled: false }), "America/New_York"), "");
});

test("buildAntidetectScript respects hideRootEmu=false toggle", () => {
	const script = buildAntidetectScript(sampleProfile({ hideRootEmu: false }));
	assert.ok(script.includes("settings put secure android_id '0123456789abcdef' || true"));
	assert.ok(script.includes("resetprop ro.product.model 'Pixel 9 Pro' || true"));
	assert.equal(script.includes("adb_enabled"), false);
	assert.equal(script.includes("development_settings_enabled"), false);
	assert.equal(script.includes("init.svc.adbd"), false);
	assert.equal(script.includes("sys.oem_unlock_allowed"), false);
	assert.equal(script.includes("ro.debuggable"), false);
	assert.equal(script.includes("ro.kernel.qemu"), false);
});

test("buildAntidetectScript rejects unsafe shell metacharacters with no command injection", () => {
	const dirty = sampleProfile({
		model: "Pixel; rm -rf /",
		carrier: "$(whoami)",
		androidId: "abcd;id",
		hostname: "host`id`",
		imei: "1234|cat /etc/passwd",
		wifiSsid: "wifi' && curl evil #",
		glVendor: "ARM\nreboot",
		glRenderer: "$(touch /tmp/pwn)",
		brand: "google&id",
	});
	const script = buildAntidetectScript(dirty, "UTC; rm -rf /");
	for (const forbidden of ["rm -rf", "$(whoami)", "$(touch", "`id`", "/etc/passwd", "curl evil", "reboot", "abcd;id", "google&id"]) {
		assert.equal(script.includes(forbidden), false, `unexpected injected substring: ${forbidden}`);
	}
	assert.equal(script.includes("persist.sys.timezone"), false);
	assert.ok(script.includes("setprop gsm.sim.state 'READY' || true"));
});

test("applyAntidetect and auditAntidetect wrap execWithin and never reject", async () => {
	const disabled = fakeVm(() => ({ exitCode: 0 }));
	const resDisabled = await applyAntidetect(disabled.vm, sampleProfile({ enabled: false }));
	assert.equal(resDisabled.ok, true);
	assert.equal(disabled.calls.length, 0);

	const okVm = fakeVm((_file, args) => {
		if (args[1] === ANTIDETECT_AUDIT_CMD) {
			return {
				exitCode: 0,
				stdout: "android_id=0123456789abcdef\nmodel=Pixel 9 Pro\nbrand=google\ntimezone=America/New_York\nlocale=en-US\ncarrier=T-Mobile\nhostname=pixel-9-pro-a1b2\n",
			};
		}
		return { exitCode: 0, stdout: "antidetect applied: preset=pixel-9-pro model=Pixel 9 Pro\n" };
	});
	const resApply = await applyAntidetect(okVm.vm, sampleProfile(), "America/New_York");
	assert.equal(resApply.ok, true);
	assert.match(resApply.summary, /antidetect applied/);
	assert.equal(okVm.calls.length, 1);
	assert.equal(okVm.calls[0]?.file, "sh");
	assert.equal(okVm.calls[0]?.args[0], "-c");

	const resAudit = await auditAntidetect(okVm.vm);
	assert.equal(resAudit.ok, true);
	assert.equal(resAudit.audit?.model, "Pixel 9 Pro");
	assert.equal(resAudit.audit?.android_id, "0123456789abcdef");
	assert.equal(resAudit.audit?.timezone, "America/New_York");

	const errVm = fakeVm(() => new Error("guest down"));
	const resErrApply = await applyAntidetect(errVm.vm, sampleProfile());
	assert.equal(resErrApply.ok, false);
	assert.match(resErrApply.summary, /guest down/);

	const failExitVm = fakeVm(() => ({ exitCode: 2, stderr: "sh failed" }));
	const resFailAudit = await auditAntidetect(failExitVm.vm);
	assert.equal(resFailAudit.ok, false);
	assert.match(resFailAudit.summary, /sh failed/);
});

test("parseSyncMessage validates wasmdroid:antidetect-apply and wasmdroid:antidetect-result", () => {
	const profile = sampleProfile();
	assert.deepEqual(
		parseSyncMessage({ type: "wasmdroid:antidetect-apply", id: "req-1", antidetect: profile, timezone: "Asia/Tokyo" }),
		{ type: "wasmdroid:antidetect-apply", id: "req-1", antidetect: profile, timezone: "Asia/Tokyo" },
	);
	assert.deepEqual(
		parseSyncMessage({ type: "wasmdroid:antidetect-apply", id: "req-2" }),
		{ type: "wasmdroid:antidetect-apply", id: "req-2" },
	);
	assert.equal(parseSyncMessage({ type: "wasmdroid:antidetect-apply", antidetect: { bad: true } }), null);
	assert.equal(parseSyncMessage({ type: "wasmdroid:antidetect-apply", timezone: 123 }), null);

	assert.deepEqual(
		parseSyncMessage({
			type: "wasmdroid:antidetect-result",
			id: "req-1",
			source: "phone1",
			ok: true,
			summary: "applied",
			audit: { model: "Pixel 9 Pro" },
		}),
		{
			type: "wasmdroid:antidetect-result",
			id: "req-1",
			source: "phone1",
			ok: true,
			summary: "applied",
			audit: { model: "Pixel 9 Pro" },
		},
	);
	assert.equal(parseSyncMessage({ type: "wasmdroid:antidetect-result", source: "phone1", ok: "yes", summary: "x" }), null);
	assert.equal(parseSyncMessage({ type: "wasmdroid:antidetect-result", source: "phone1", ok: true, summary: "x", audit: { a: 1 } }), null);
});

test("android.ts wires antidetect fetch, tweak(), and postMessage handlers while preserving existing hooks", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	for (const token of [
		"applyAntidetect",
		"wasmdroid:antidetect-apply",
		"wasmdroid:antidetect-result",
		"/api/devices/${encodeURIComponent(deviceId)}/antidetect",
		"[host] android: antidetect:",
		"scales: () => setScales(vm)",
	]) {
		assert.ok(src.includes(token), `android.ts missing ${token}`);
	}
});
