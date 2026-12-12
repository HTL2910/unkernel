// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// What the page does for an idle phone once per wake (a boot's completion; a restore's wake: a set's, a Continue, a
// Load, a received phone), in wakeTweaks' order: the look service's start, then the night mode, and Android's three
// animation scales at 0.5 at once when the visitor has not chosen one (the setting is unset or exactly 1.0). The page
// closes no app: the apps the wake's clock step starts stay cached (closing them set off Android's low-memory report
// and its critical memory state on a guest, and freed no browser memory). Each command goes through the exec path with
// its limit; a failure is a line for the host log, never thrown. WakeWait is what a Save waits for.
import type { KernelHandle } from "../../js/core/instance.ts";
import { execWithin } from "./android-manifest.ts";

export const ANIMATION_SCALES = ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"] as const;
export const SCALE_TO = "0.5";
export const SCALE_INSTANT = "0";
/** The longest wait for one command (ms). */
const EXEC_MS = 10000;

/** True when a scale's `settings get` answer is the image's own (unset, or 1.0 as Android writes it or without the point). */
export const isDefaultScale = (answer: string): boolean => ["null", "1.0", "1"].includes(answer.trim());

/** One command through the exec path within its limit: its stdout, or the line that says why it failed. */
async function run(vm: KernelHandle, file: string, args: string[]): Promise<{ out: string } | { fail: string }> {
	const what = [file, ...args].join(" ");
	try {
		const r = await execWithin(vm, EXEC_MS, file, args);
		if (r.exitCode === 0) return { out: r.stdout };
		return { fail: `${what} failed (${`${r.stdout}${r.stderr}`.trim().split("\n").join("; ") || `exit ${r.exitCode}`})` };
	} catch (e) {
		return { fail: `${what} failed: ${(e as Error)?.message ?? e}` };
	}
}

/** The animation scales at `targetScale` (default `KW_ANIM_SCALE` or 0.5) where the visitor has not chosen one. Resolves to the lines for the host log; never rejects. */
export async function setScales(vm: KernelHandle, targetScale = (globalThis as { KW_ANIM_SCALE?: string }).KW_ANIM_SCALE || SCALE_TO): Promise<string[]> {
	const lines: string[] = [];
	for (const name of ANIMATION_SCALES) {
		const got = await run(vm, "settings", ["get", "global", name]);
		if ("fail" in got) { lines.push(got.fail); continue; }
		if (!isDefaultScale(got.out)) { lines.push(`${name} is ${got.out.trim()}: kept`); continue; }
		const put = await run(vm, "settings", ["put", "global", name, targetScale]);
		lines.push("fail" in put ? put.fail : `${name} set to ${targetScale}`);
	}
	return lines;
}

/** Set Android's timezone property (`persist.sys.timezone`) via execWithin; resolves to a host log line and never rejects. */
export async function setTimezone(vm: KernelHandle, tz: string): Promise<string> {
	const clean = tz.trim();
	if (!clean || !/^[A-Za-z0-9_+\-/]{1,64}$/.test(clean)) return `setprop persist.sys.timezone failed: invalid timezone ${JSON.stringify(tz)}`;
	const put = await run(vm, "setprop", ["persist.sys.timezone", clean]);
	return "fail" in put ? put.fail : `timezone set to ${clean}`;
}

/** A wake's tweaks (android.ts gives the real ones): the look service's start, the night mode, the scales. */
export interface WakeSteps {
	look: () => Promise<unknown>;
	night: () => Promise<unknown>;
	scales: () => Promise<unknown>;
}

/**
 * Once per wake: the look service's start, then the night mode (so the page's switch wakes the new loop); the scales at
 * once (they wait for nothing). Resolves once every step has ended; never rejects.
 */
export async function wakeTweaks(steps: WakeSteps): Promise<void> {
	const look = steps.look().then(() => steps.night(), () => steps.night());
	await Promise.allSettled([look, steps.scales()]);
}

/**
 * What a Save, a Download and a Share wait for before the night chain (android.ts tweaks): the wake's tweaks. A
 * restore's wait begins before its wake (begin), so a Save pressed before the wake's callback waits too; it ends with the
 * tweaks the callback runs (run), or at the wake's own end without them (end), or after `capMs` at most, so a Save never
 * waits for good. `waiting` while it has not ended (the Save's status line says so).
 */
export class WakeWait {
	#done: Promise<void> = Promise.resolve();
	#open: ((then?: Promise<void>) => void) | null = null;
	#waiting = false;
	get done(): Promise<void> { return this.#done; }
	get waiting(): boolean { return this.#waiting; }

	/** A wake begins: what a Save waits for from now on ends at run's tweaks, at end(), or after `capMs`. */
	begin(capMs: number): void {
		this.#open?.();
		let resolve!: (then?: Promise<void>) => void;
		const done = (this.#done = new Promise<void>((r) => (resolve = r as (then?: Promise<void>) => void)));
		this.#waiting = true;
		const cap = setTimeout(() => this.#close(), capMs);
		this.#open = (then) => {
			clearTimeout(cap);
			resolve(then);
			if (!then) this.#waiting = false;
			else void then.then(() => { if (this.#done === done) this.#waiting = false; });
		};
	}

	/** The wake's tweaks run (wakeTweaks' promise, which never rejects): a Save waits for them. */
	run(tweaks: Promise<void>): void {
		if (this.#open) return this.#close(tweaks);
		const done = (this.#done = tweaks);
		this.#waiting = true;
		void done.then(() => { if (this.#done === done) this.#waiting = false; });
	}

	/** The wake ended: a Save stops waiting for it unless its tweaks run. */
	end(): void {
		this.#close();
	}

	#close(then?: Promise<void>): void {
		const open = this.#open;
		this.#open = null;
		open?.(then);
	}
}
