// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// wasmdroid.dev's build of the android page: the site's name and links, what a visit restores and whether Start is
// pressed by itself (siteStart), the boot-fresh link (freshHref), the Worker's routes (isWorkerRoute), and the hint a
// failed download of them gets (limitHintFor): the Worker is on a free plan and stops at its daily limit.

import { RES, type Res } from "./wasmdroid-visit.ts";

/** The screen size the visitor chose (localStorage wasmdroid.res: 1080 or 1440). */
export const RES_KEY = "wasmdroid.res";

/** The path this page's build is served under (KW_BASE, vite.config.ts: a release's folder, /v7/), "/" where nothing defines it. */
export const PAGE_BASE: string = typeof __KW_BASE__ === "string" ? __KW_BASE__ : "/";

/**
 * The site: its name, contact, the project it is built on, where its source is (the wasmdroid repo, then the owner's
 * unkernel fork, branch wasmdroid/v3), its licences page (the build's licenses.md, in the release's folder) and where LineageOS's source and
 * the build the image starts from are (guest/distro/android/pins.sh).
 */
export const SITE = {
	name: "wasmdroid",
	contact: "contact@wasmdroid.dev",
	unkernel: "https://unkernel.dev",
	/** The Turnstile site key of the build (KW_TURNSTILE_SITE_KEY, web/scripts/turnstile.ts); Cloudflare's test key where nothing defines it (the unit tests). */
	turnstileKey: typeof __KW_TURNSTILE__ === "string" ? __KW_TURNSTILE__ : "1x00000000000000000000AA",
	repo: "https://github.com/pithings/unkernel",
	source: [
		{ label: "the wasmdroid project (the site, its Worker, how to build and deploy)", href: "https://github.com/Aditya1404Sal/wasmdroid" },
		{ label: "the private relay program and its scripts", href: "https://github.com/Aditya1404Sal/wasmdroid/tree/main/relay" },
		{ label: "the Android port (kernel patches, Android image recipe, this page)", href: "https://github.com/Aditya1404Sal/unkernel/tree/wasmdroid/v3" },
		{ label: "the Android image recipe", href: "https://github.com/Aditya1404Sal/unkernel/tree/wasmdroid/v3/guest/distro/android" },
	],
	/** The private relay's program and scripts, in the wasmdroid repo (relay/); the relay guide links to it. */
	relaySource: "https://github.com/Aditya1404Sal/wasmdroid/tree/main/relay",
	licenses: `${PAGE_BASE}licenses.md`,
	lineage: {
		source: "https://github.com/LineageOS",
		build: "https://github.com/jqssun/android-lineage-qemu/releases/tag/v2026.11.29",
	},
} as const satisfies {
	name: string; contact: string; unkernel: string; turnstileKey: string; repo: string; source: readonly { label: string; href: string }[];
	relaySource: string; licenses: string; lineage: { source: string; build: string };
};

/** A build of the test site (KW_WASMDROID_TEST=1): ?iphone=1 lets any phone through (phoneDoor) and the circle has a red Boot fresh. */
export const TEST_SITE: boolean = typeof __KW_WASMDROID_TEST__ === "boolean" ? __KW_WASMDROID_TEST__ : false;

/** A build of the local run (KW_WASMDROID_LOCAL=1, scripts/local-build.ts): its relay is on this computer and there is no daily limit. */
export const LOCAL_RUN: boolean = typeof __KW_WASMDROID_LOCAL__ === "boolean" ? __KW_WASMDROID_LOCAL__ : false;

/** The session token Cloudflare's always-passing test key gives; the local server accepts exactly it. */
export const LOCAL_SESSION_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";

/** The host of a local build's first relay; a relative one (or none) is on the page's own host. */
export function localRelayHost(builtIn: readonly string[], pageHost: string): string {
	const first = builtIn[0];
	if (!first || first.startsWith("/")) return pageHost;
	try {
		return new URL(first).host;
	} catch {
		return pageHost;
	}
}

/** Whether a phone or tablet is refused before any request: one that is not Android (`ua`, the user agent; an iPhone or iPad does not run it yet), unless `door` (phoneDoor). */
export function phoneRefused(mobile: boolean, ua: string, door: boolean): boolean {
	return mobile && !/Android/i.test(ua) && !door;
}

/** Whether `ua` is an app's built-in browser (Android WebView, Instagram, X, Facebook, Line, Snapchat, LinkedIn), which is not cross-origin isolated. */
export function inAppBrowser(ua: string): boolean {
	return /; wv\)|Instagram|FBAN|FBAV|TwitterAndroid|Line\/|Snapchat|LinkedInApp/.test(ua);
}

/**
 * Copy link: `href` written with `clipboard` (navigator.clipboard, which an app's built-in browser may lack or refuse);
 * false when it was not, so the page shows the link as text to copy by hand.
 */
export async function copyLink(href: string, clipboard: { writeText(text: string): Promise<void> } | undefined): Promise<boolean> {
	if (!clipboard) return false;
	try {
		await clipboard.writeText(href);
		return true;
	} catch {
		return false;
	}
}

/** The test site's way to try a phone that is not Android: ?iphone=1, only where `testSite`. */
export function phoneDoor(testSite: boolean, search: URLSearchParams): boolean {
	return testSite && search.get("iphone") === "1";
}

/** The snapshot set a visit restores when the link names none, per screen size (on this site's origin). */
export const DEFAULT_SET: Record<Res, string> = { "720": RES["720"].set, "1080": RES["1080"].set, "1440": RES["1440"].set };

/**
 * How a visit starts: `restore` is ?restore= if given, else nothing for ?fresh=1 (a fresh boot), else the default
 * set of the screen size `res`; `auto` is whether Start is pressed by itself once the phone is ready (?start=1).
 */
export function siteStart(q: URLSearchParams, res: Res = "1080"): { restore: string | null; auto: boolean } {
	const restore = q.get("restore") ?? (q.get("fresh") === "1" ? null : DEFAULT_SET[res]);
	return { restore, auto: q.get("start") === "1" };
}

/**
 * The link that boots fresh: this page's URL without ?restore=, with ?fresh=1 (a plain link restores the set here) and
 * ?start=1 (the visitor has pressed Start already, so it is not asked again).
 */
export function freshHref(page: URL): string {
	const u = new URL(page);
	u.searchParams.delete("restore");
	u.searchParams.set("fresh", "1");
	u.searchParams.set("start", "1");
	return u.href;
}

export const DAILY_LIMIT_HINT = "wasmdroid runs on a free plan with a daily limit. When the limit is reached, downloads stop until 00:00 UTC. Try again later.";

/** The path prefixes the site's Worker serves: the snapshot set and the image. */
const WORKER_ROUTES = ["/lineage/", "/files/"];

/** Whether `u` is on the page's origin and one of the Worker's routes (its answers carry `x-wasmdroid: 1`, and the big ones need the cookie). */
export const isWorkerRoute = (u: URL, page: URL): boolean => u.origin === page.origin && WORKER_ROUTES.some((p) => u.pathname.startsWith(p));

/** DAILY_LIMIT_HINT (null on a local run) when `url` (resolved against `page`) is on the page's origin and one of the Worker's routes, else null. */
export function limitHintFor(url: string, page: URL, local = LOCAL_RUN): string | null {
	if (local) return null;
	let u: URL;
	try {
		u = new URL(url, page);
	} catch {
		return null;
	}
	return isWorkerRoute(u, page) ? DAILY_LIMIT_HINT : null;
}

/** limitHintFor for a failure's text: the hint when the text names a path of one of the Worker's routes; null on a local run. */
export function limitHintIn(text: string, page: URL, local = LOCAL_RUN): string | null {
	if (local) return null;
	for (const m of text.matchAll(/(?<![\w.-])\/(?:lineage|files)\/[^\s)"',;]*/g)) {
		const hint = limitHintFor(m[0], page, false);
		if (hint) return hint;
	}
	return null;
}
