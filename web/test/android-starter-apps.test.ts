// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { KernelHandle } from "../../js/core/instance.ts";
import { installApkBytes, installStarterApps, installedPackages } from "../src/android-starter-apps.ts";
import { parseSyncMessage } from "../src/fleet-sync.ts";

function fakeApkVm(alreadyInstalled: string[], failPkgs: Set<string> = new Set()) {
	const spawns: Array<{ args: string[]; bytes: number }> = [];
	const vm = {
		async exec(file: string, args: string[]) {
			if (file === "cmd" && args[0] === "package" && args[1] === "list") {
				return {
					stdout: alreadyInstalled.map((p) => `package:${p}`).join("\n") + "\n",
					stderr: "",
					exitCode: 0,
					signal: null,
				};
			}
			return { stdout: "", stderr: "", exitCode: 0, signal: null };
		},
		async spawn(_file: string, args: string[]) {
			const chunks: Uint8Array[] = [];
			const stdin = new WritableStream<Uint8Array>({
				write(chunk) {
					chunks.push(new Uint8Array(chunk));
				},
			});
			const total = () => chunks.reduce((n, c) => n + c.byteLength, 0);
			const shouldFail = [...failPkgs].some((k) => chunks.some(() => false) || args.includes(k));
			let closed = false;
			const ended = new Promise<{ type: "exit"; code: number }>((resolve) => {
				const check = () => {
					if (closed) resolve({ type: "exit", code: shouldFail ? 1 : 0 });
					else setTimeout(check, 2);
				};
				setTimeout(check, 2);
			});
			const origClose = stdin.getWriter.bind(stdin);
			return {
				stdin: new WritableStream<Uint8Array>({
					write(c) {
						chunks.push(new Uint8Array(c));
					},
					close() {
						closed = true;
						const payload = Buffer.concat(chunks).toString("utf8");
						spawns.push({ args, bytes: total() });
						void payload;
					},
				}),
				stdout: new ReadableStream<Uint8Array>({
					start(ctl) {
						setTimeout(() => {
							const payload = Buffer.concat(chunks).toString("utf8");
							const fail = [...failPkgs].some((f) => payload.includes(f));
							ctl.enqueue(new TextEncoder().encode(fail ? "Failure [INSTALL_FAILED_TEST]\n" : "Success\n"));
							ctl.close();
						}, 4);
					},
				}),
				stderr: new ReadableStream<Uint8Array>({
					start(ctl) {
						ctl.close();
					},
				}),
				ended,
				kill() {},
				get orig() {
					return origClose;
				},
			};
		},
	} as unknown as KernelHandle;
	return { vm, spawns };
}

test("installedPackages parses package: lines cleanly", async () => {
	const { vm } = fakeApkVm(["org.fossify.phone", "org.fdroid.fdroid"]);
	const set = await installedPackages(vm);
	assert.deepEqual([...set], ["org.fossify.phone", "org.fdroid.fdroid"]);
});

test("installApkBytes streams bytes to cmd package install -g -S <size>", async () => {
	const { vm, spawns } = fakeApkVm([]);
	const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
	const r = await installApkBytes(vm, bytes, "Phone");
	assert.equal(r.ok, true);
	assert.equal(spawns.length, 1);
	assert.deepEqual(spawns[0]!.args, ["package", "install", "-g", "-S", "8"]);
	assert.equal(spawns[0]!.bytes, 8);
});

test("installStarterApps skips existing packages, installs missing, and reports failures without throwing", async () => {
	const { vm, spawns } = fakeApkVm(["org.fossify.contacts"], new Set(["FAIL_CAMERA"]));
	const manifest = [
		{ id: "phone", name: "Phone", pkg: "org.fossify.phone", file: "org.fossify.phone_22.apk", cached: true },
		{ id: "contacts", name: "Contacts", pkg: "org.fossify.contacts", file: "org.fossify.contacts_13.apk", cached: true },
		{ id: "camera", name: "Camera", pkg: "org.fossify.camera", file: "org.fossify.camera_11.apk", cached: true },
	];
	const fakeFetch: typeof fetch = async (url) => {
		const u = String(url);
		if (u.endsWith("/api/starter-apps")) {
			return new Response(JSON.stringify({ ok: true, apps: manifest }), { status: 200 });
		}
		if (u.endsWith("/org.fossify.phone_22.apk")) {
			return new Response(Buffer.from("PK\x03\x04PHONE"), { status: 200 });
		}
		if (u.endsWith("/org.fossify.camera_11.apk")) {
			return new Response(Buffer.from("PK\x03\x04FAIL_CAMERA"), { status: 200 });
		}
		return new Response("not found", { status: 404 });
	};

	const res = await installStarterApps(vm, { baseUrl: "http://127.0.0.1:8497", fetchImpl: fakeFetch });
	assert.equal(res.ok, false);
	assert.deepEqual(res.installed, ["Phone"]);
	assert.deepEqual(res.skipped, ["Contacts"]);
	assert.equal(res.failed.length, 1);
	assert.match(res.failed[0] ?? "", /Camera/);
	assert.equal(spawns.length, 2);
});

test("fleet-sync parses wasmdroid:starter-apps-install and result, and android.ts wires starterApps", () => {
	const m1 = parseSyncMessage({ type: "wasmdroid:starter-apps-install", id: "sa-1", files: ["org.fossify.phone_22.apk"] });
	assert.deepEqual(m1, { type: "wasmdroid:starter-apps-install", id: "sa-1", files: ["org.fossify.phone_22.apk"] });
	assert.equal(parseSyncMessage({ type: "wasmdroid:starter-apps-install", files: [""] }), null);

	const m2 = parseSyncMessage({
		type: "wasmdroid:starter-apps-result",
		id: "sa-1",
		source: "phone1",
		ok: true,
		summary: "installed 7, skipped 0, failed 0",
		installed: ["Phone"],
		skipped: [],
		failed: [],
	});
	assert.equal(m2?.type, "wasmdroid:starter-apps-result");

	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	assert.ok(src.includes("starterAppsParam"));
	assert.ok(src.includes("installStarterAppsMessage"));
	assert.ok(src.includes("wasmdroid:starter-apps-install"));
});
