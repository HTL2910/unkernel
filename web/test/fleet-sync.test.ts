import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseSyncEvent, parseSyncMessage, shellEscapeInputText } from "../src/fleet-sync.ts";

test("parseSyncEvent validates touch, key, and action events and rejects malformed payloads", () => {
	assert.deepEqual(parseSyncEvent({ kind: "touch", input: { kind: "down", x: 0.25, y: 0.75 } }), {
		kind: "touch",
		input: { kind: "down", x: 0.25, y: 0.75 },
	});
	assert.deepEqual(parseSyncEvent({ kind: "touch", input: { kind: "wheel", x: 0.5, y: 0.5, deltaY: 120 } }), {
		kind: "touch",
		input: { kind: "wheel", x: 0.5, y: 0.5, deltaY: 120 },
	});
	assert.deepEqual(parseSyncEvent({ kind: "key", code: 30, down: true }), { kind: "key", code: 30, down: true });
	assert.deepEqual(parseSyncEvent({ kind: "action", action: "home" }), { kind: "action", action: "home" });

	assert.equal(parseSyncEvent(null), null);
	assert.equal(parseSyncEvent({ kind: "touch", input: { kind: "down", x: Number.NaN, y: 0.5 } }), null);
	assert.equal(parseSyncEvent({ kind: "touch", input: { kind: "hover", x: 0.5, y: 0.5 } }), null);
	assert.equal(parseSyncEvent({ kind: "key", code: -1, down: true }), null);
	assert.equal(parseSyncEvent({ kind: "action", action: "reboot" }), null);
});

test("parseSyncMessage validates fleet sync messages", () => {
	assert.deepEqual(parseSyncMessage({ type: "wasmdroid:sync-role", emit: true }), {
		type: "wasmdroid:sync-role",
		emit: true,
	});
	assert.deepEqual(parseSyncMessage({ type: "wasmdroid:sync-apply", event: { kind: "action", action: "back" } }), {
		type: "wasmdroid:sync-apply",
		event: { kind: "action", action: "back" },
	});
	assert.deepEqual(parseSyncMessage({ type: "wasmdroid:sync-exec", id: "req1", text: "hello world" }), {
		type: "wasmdroid:sync-exec",
		id: "req1",
		text: "hello world",
	});
	assert.deepEqual(parseSyncMessage({ type: "wasmdroid:sync-exec", shell: "getprop ro.product.model" }), {
		type: "wasmdroid:sync-exec",
		shell: "getprop ro.product.model",
	});
	assert.equal(parseSyncMessage({ type: "wasmdroid:sync-exec", text: "" }), null);
	assert.equal(parseSyncMessage({ type: "wasmdroid:unknown" }), null);
});

test("shellEscapeInputText encodes spaces as %s for Android input text", () => {
	assert.equal(shellEscapeInputText("hello world 100%"), "hello%sworld%s100%%");
});

test("android.ts wires fleet-sync messages without breaking existing hooks", () => {
	const src = readFileSync(new URL("../src/android.ts", import.meta.url), "utf8");
	for (const token of [
		"parseSyncMessage",
		"wasmdroid:sync-role",
		"wasmdroid:sync-apply",
		"wasmdroid:sync-event",
		"wasmdroid:sync-exec",
		"wasmdroid:sync-exec-result",
	]) {
		assert.ok(src.includes(token), `android.ts missing ${token}`);
	}
});
