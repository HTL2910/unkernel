// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Aditya Salunkhe
// The android page (/android.html): LineageOS 24 (Android 17) on the kernel's android variant, in GPU mode, with the
// internet (Wisp), sound, six F-Droid apps and microG in its image and the APKs a visitor drops on it. What it runs is
// what the page serves (virtual:unkernel-android, web/scripts/kernel.ts androidSource(): the variant's bundle, the
// LineageOS image read lazily with Range requests, and the SHA-256s of the GL renderer, virtual:unkernel-kernel's
// glUrl). Android's Mesa draws with its virgl driver, which the renderer runs on this page's WebGL2, and the page
// draws the virtio-gpu scanout as the renderer presents it (android-gpu.ts). Without WebGL2 nothing runs and the page
// says so (startOf); a page that serves no Android says why.
//
// wasmdroid.dev (wasmdroid.ts): a visit goes phone refusal -> browser checks -> the one-tab lock -> the human check
// (Turnstile, then POST /session: the cookie the big files need; a local run posts the local token instead) -> the download into the browser's storage (the
// circle: wasmdroid-store.ts, wasmdroid-flow.ts) -> Start -> the restore from the stored files. ?start=1 presses Start
// by itself (a change of the CPUs or of the running phone's screen reloads with the same press, Next "start"; Restart
// Android with Next "restart", the same unless there is a saved phone; the Delete button reloads to a load that removes
// the stored files, the data disk, the page's keys and the saved phone, and stops there, and Advanced's Delete download
// to one that removes the files, the data disk and the start mark and keeps the saved phone, the Theme, CPUs and screen: wasmdroid-delete.ts) (a dev server, import.meta.env.DEV, skips the human check and
// the session, and presses Start by itself unless ?start=0). A visit that finds a saved phone of this page's build
// (saved-phone.ts readSaved, under the one-tab lock; saveBuildMismatch) shows the welcome card and the Start ring reads
// Continue (autoStart: no load continues by itself): Continue my phone continues it from the browser's pieces
// (continueTo: its CPUs and screen, its GPU check, continuePhone, then the restore's wake and checks as a set's), Start
// a new phone starts as Start does and keeps the save, Delete save removes it after a question. A Continue that fails
// keeps the save and brings the landing back, the card saying why. Load from file (the landing's save slot), or a
// .wasmdroid file dropped on the page, makes a downloaded copy the browser's saved phone (wasmdroid-file.ts loadFile:
// the file is untrusted, so its manifest, build and every part's SHA-256 are checked before anything is replaced, and
// another save is replaced only after the replace question) and continues it as Continue does.
// Releases (releases.ts): this page is one release, frozen at its own path (/v7/; wasmdroid.dev/ is a copy of the latest's
// page), and every kept release's page runs on. A saved phone of another build is looked up in the site's list
// (/releases.json, read only then): when a kept release runs it, the update card offers Continue on that release (its
// page, with Next "continue": that page continues it at once) and Start a new phone on the latest (here, or on its page
// with Next "start"); when none does, the gone card says so and offers Delete save. A loaded file of another kept
// release's build is not loaded here: the save slot links to that release's page, which loads it.
// No ?restore= restores the site's set of the chosen screen size, RES[res].set (wasmdroid.ts DEFAULT_SET; ?fresh=1:
// boot fresh; localStorage wasmdroid.res: 1080 or 1440, which the switch under the circle sets). The cookie is renewed
// every 11 h 30 min (?renew=SECONDS: another period, for a check).
// Query: none (on a page that restores no set) boots LineageOS fresh on a new data disk (the launcher at 53 to 57 s, its icons 6 to 8 s later,
// 2026-12-04); ?restore=URL restores the snapshot that manifest names (the Save button's three files, in one folder on
// this site), or, of a snapshot set (SET_FORMAT_2: per CPU count, the manifests of a snapshot saved in Android's dark
// look and of one saved in its light look; SET_FORMAT: count 4's), the one of the visit's CPU count and the visitor's
// look (the other look when the set lacks it or it cannot be fetched).
// The snapshot must have been saved on what this page serves: a manifest of another kernel build, image or GL
// renderer, or one whose network is not this page's (?wisp= exactly when the snapshot has a network), is refused
// before anything is downloaded (planOf), and the page boots fresh instead. Any other failure of the restore boots
// fresh too, the status line `snapshot` saying why; memory the browser could not allocate and the failures of kind
// "failed" (a download of the snapshot or the data disk, the SDK's checks) only after a second try, RETRY_PAUSE_MS
// after the first if that one started a kernel worker. After a restore, Android is woken (its still screen made to
// present once, its network renewed: wakeAfterRestore), and for SCREEN_CHECK_MS the renderer must refuse no command
// and a new picture must reach the page (screenCheck); else the status line `snapshot` says so, with a link that boots
// fresh. ?cpus=N picks the CPU count (4 or 8; else the stored choice, localStorage kw.android-cpus, else 4), at most
// this machine's cores (navigator.hardwareConcurrency): a fresh boot runs on it, and a set's restore on its snapshot
// of that count, which must be one (cpusMismatch); a count not offered (more than the cores, or no snapshot of it)
// gives the nearest one below it, the status line `cpus` saying why (cpusChosen). A plain manifest restores on its own
// count, 4 or 8. The CPUs selector changes the count (android-cpus.ts: a question in the page's dialog, askCpus, then
// ?cpus=N stored and loaded), from the moment the counts are known (before a boot, or once a restore's manifest is
// read).
// ?snapshots=0 boots without the snapshot session (no Save). ?wisp=URL[,URL...] picks the Wisp servers (the
// network is the SDK's NetStack in the worker; without it, the build's KW_WISP servers when it has some, else none;
// ?wisp=0: none). The relay the person typed under Internet in the settings (wasmdroid-relay.ts relayFor) is the only
// server and wins over ?wisp=, except a link whose servers are all on this computer (for that visit); its address is
// kept out of the log, the status lines, the facts and the report (hideRelay). The snapshot keeps the Wisp server's
// fake addresses (NetBackend.saveState()), so the restored guest's cached DNS answers name the same hosts.
// Save my phone (a snapshot session's, a fresh boot's, a restore's or a continued phone's, from the home screen on, once
// the image's look service has the look of Android's night mode in place: NightMode.saveWaits) saves the phone into
// this browser (savePhone: saved-phone.ts) and the phone runs on; a new phone gets a new id (phoneId), a continued one
// keeps its save's, and a save over another phone's asks first. The Download tile saves the same way, then downloads
// that save as one .wasmdroid file (wasmdroid-file.ts fileOfSave, of the stored files); the saved card's Download a copy
// and Delete's Download a copy first download the saved phone as it is; a browser with too little room for a save makes
// it into Blobs instead, for the download only (the room line's Download a copy). Whatever reads or writes the saved
// phone does so under the one-tab lock (withSavedLock): another tab's says so and changes nothing. Advanced's Save
// snapshot saves the machine and ends the session: the page downloads home.kwsnap.gz, data.kwsparse.gz and
// manifest.json (android-gpu.ts), which names that look.
// Share (#row-share, after its warning) saves the phone, then sends that save over a one-time link (share.ts; browser
// to browser, no relay) while the phone runs on, the tab keeping the saved phone's lock until the share ends. A link opened here
// (#get=) receives the shared phone, as a loaded file loads, with no download of the set beside it, and continues it
// once written (once per browser: a used link is refused); a receive that brings no phone, or a Continue that fails,
// downloads the set as a plain visit does. A tab whose phone runs asks first, then reloads with the link's secret kept
// for that reload only.
// The look: Android's night mode follows the page's theme (android-theme.ts: unkernel.dev's kw.theme, dark, light or
// auto, which follows this computer's colour scheme; dark: the image's dark look, light: its light one; ?dark=1 or
// ?dark=0 picks one), set after a boot completes, after a restore's wake (unless the snapshot's manifest names the
// visitor's look: nightToSet) and whenever the shown theme changes (`cmd uimode night`, setNight), one command after
// another; a fresh boot also names it on the kernel command line (lineageCmdline), so Android starts in it. The
// image's look service is put on its 20 s check before the first night mode is set (after a boot completes, after a
// restore's wake: android-look-loop.ts startLookLoop), and woken after each night mode the page sets (wakeLookLoop).
// An APK dropped on the phone, or picked with "Install APK", is installed and opened (android-apk.ts); it lasts until
// the page is reloaded.
// The root terminal (Terminal, beside the phone): a root shell in the phone through kwtty (android-term.ts termSession,
// one session per page), a pty in the column's panel on a wide page (wterm, android-wterm.ts, loaded with import() on
// the first wide open) and the line console's sheet on a stacked one. Its shell can start once the exec path serves
// (term.ready, where Install APK's does), not after the machine ended. Every snapshot ends it first, after the save's
// look check (GpuSaveContext.beforeSnapshot: Save my phone, Download, the room line's copy, Share, Save snapshot), so
// the shell and the processes of its session are in no save; Off and Stop end it with the machine (machineEnded, no
// wait), and so does the machine's own end; a restore or a reload starts with none. What is typed and printed goes to
// the terminal only: window.android.term holds its runs, the status line `term` its states.
// Input: the screen is Android's touchscreen (kwinput's tablet, kwinput.touch=1 on LINEAGE_CMDLINE): a press, a drag
// and a release of the mouse, a finger or a pen are one finger (android-input.ts), a right click is Back, the wheel
// scrolls (a short swipe at the pointer; Ctrl and the wheel zoom the page); no pointer lock. Keys go to Android while
// the screen has focus. While a Save runs (Save my phone: until the phone goes on), no new input reaches Android, and a
// dropped APK is refused.
// Sound: Android plays through kwsnd's card (ALSA hw:0,0, which its audio HAL finds) to this page's Web Audio, one
// AudioOut (createAudioOut) for the page's life: a boot gets the card, a restore exactly when its snapshot has one
// (soundOf). Nothing is heard until the first tap, click or key on the page starts the output, and what Android played
// before that is not kept (holdSeconds 0). ?sound=0 leaves the card out of a boot (a snapshot that has one keeps it,
// its output dropped); ?soundtap=1 keeps what the card plays for a check (page.soundTap.take(): each state change and
// chunk with its page time; page.soundTap.pcm(from, n): up to 60 s of its PCM, in base64 pieces); page.audio gives the
// output's state and stats. window.android (state, marks, facts, taps) is what the page saw, for a check driving it.
// The page's UI (android-main.tsx, components/android/) is React, fed through the store of android-ui.ts: the status
// lines, the toasts, what runs, the card of a visit that cannot run, the saved files, the CPU question. This module
// takes the elements it drives by id (#fb, #log, #android, #row-back, #row-home, #row-apps, #row-apk, #row-off, #apkfile,
// #start, #retry, #copy-link, #save, #row-save, #row-download, #sync, #stop, #cpus, #load-file and #loadfile, the
// welcome card's #continue-saved, #start-new and #delete-saved, the update and gone cards' #continue-old, #start-latest
// and #delete-gone, and the downloads' #saved-download, #room-download and
// #download-first), which the page renders before this module runs (android.html), and alone sets their .disabled,
// .hidden and #cpus's options. The share's buttons (#row-share's cards: #share-*; the receiver's #receive-*) come and go
// with their cards, so a click on the page is matched to them. The terminal's panel mounts its terminal in #term-host
// (TermPanel.tsx renders it on a wide page) when its first shell opens.
// Files (files-flow.ts, the portal beside the phone): Add files (a drop on the portal, a click to choose, a file of a
// drop on the phone that is not an app) sends files into the phone's Download folder, and Files' Get files saves one
// file, or a tab's as a .zip, to the computer. One transfer runs at a time, in either direction; it holds a Save and a
// change of CPUs back (files.transferring()), and a running Save or an ended session refuses it (filesFlow's busy).
// A Save also waits while Android lists the files that went in (files.indexing()): a saved phone would keep them hidden.
// A file drag opens the portal on a wide page while the phone runs. The status lines `files`, `files room` and
// `files index` are its.
import { android, androidWhy } from "virtual:unkernel-android";
import { glUrl } from "virtual:unkernel-kernel";
import type { NetSpec } from "../../js/core/devices.ts";
import { probeWebGl2 } from "../../js/core/gl.ts";
import { createKernelOn, type KernelHandle } from "../../js/core/instance.ts";
import { BTN_LEFT, domCodeToLinux } from "../../js/core/input.ts";
import { decodeSnapshotStream, type KernelSnapshot } from "../../js/core/snapshot.ts";
import type { SoundEvent, SoundSink, SoundState } from "../../js/core/sound.ts";
import { checkSupport } from "../../js/core/support.ts";
import type { WorkerKernel } from "../../js/core/worker-host.ts";
import { createAudioOut, type AudioOut, type AudioOutState } from "../../js/web/audio.ts";
import { webCpuBlocker } from "../../js/web/cpu.ts";
import { importDataDisk, resetDataDisk } from "../../js/web/disk.ts";
import { isMobile } from "../../js/web/memory.ts";
import { webPlatform } from "../../js/web/platform.ts";
import { apkInstall } from "./android-apk.ts";
import { SAVE_RUNS, cpusBusy, cpusSelect, percpuStatus, saveBlocker, type SaveState } from "./android-cpus.ts";
import { NoRoom, continuePhone, gpuGl, gpuRefusal, gpuStatus, guestGles, lineageCmdline, saveGpuSnapshot, savePhone, scanoutPainter, type AndroidGpuFacts, type GpuSaveContext, type GpuSaveFacts } from "./android-gpu.ts";
import { applyAntidetect, auditAntidetect, parseAntidetectProfile, type AntidetectProfile } from "./android-antidetect.ts";
import { KEY_CAPSLOCK, TouchScreen, WHEEL_PIXELS, keyEvents, type TouchInput } from "./android-input.ts";
import { installStarterApps, type StarterAppsResult } from "./android-starter-apps.ts";
import { isTrustedFleetOrigin, parseSyncMessage, shellEscapeInputText, type FleetSyncMessage, type SyncEvent } from "./fleet-sync.ts";
import { nightThenWake, startLookLoop, wakeLookLoop } from "./android-look-loop.ts";
import { LookPrefetch, lanesFor } from "./android-look-prefetch.ts";
import { lookRangesFor } from "./android-look-ranges.ts";
import { WakeWait, setScales, setTimezone, wakeTweaks } from "./android-idle.ts";
import { termSession } from "./android-term.ts";
import {
	androidUi, answerReceiveRunning, answerReplace, askCpus, askDeleteSave, askReceiveRunning, askReplace, askShare, onTheme, openMore, pageTheme, setCircle, setDownloadTotal, setHas1440, setKept, setNet, setPhase,
	setRan, setRes, setRunningSince, setTermApi, shareRuns, uiApkBusy, uiApkPanel, uiCanSave, uiCpus, uiEnded, uiError, uiFresh, uiLastStopped, uiLoad, uiMachineRan, uiOldSave, uiReceive, uiRelay,
	closePortal, openPortal, setFilesApi, uiReport, uiSaveRoom, uiSaved, uiSavedCard, uiSavedPhone, uiSaving, uiShare, uiCopyFile, uiStatus, uiTerm, uiToast, uiUnreadable, uiWelcome, uiWhat, writesSaved, type AndroidUi,
} from "./android-ui.ts";
import { netOfLog, toastFor } from "./android-view.ts";
import { filesFlow } from "./files-flow.ts";
import { reducedMotion } from "./hooks.ts";
import {
	CPU_COUNTS, CPUS_KEY, DEVICE_ID_RE, MiB, NightMode, NotRestored, SCREEN_CHECK_MS, alongside, cpusChosen, cpusOffered, fetchOk, firstLine, gpuDataFor, lookLine, memoryRefusal, nightOf, notRestored, parseMemoryMiB, planOf,
	restoreManifest, restoreTwice, saveBuildMismatch, saveRefusalText, savedCpus, schemeNight, screenCheck, screenFailStatus, screenSample, setNight, sha256Hex, shaMismatch,
	sizeMismatch, snapshotMismatch, soundOf, startOf, storedCpus, visibleFor, wakeAfterRestore,
	type CpuCounts, type CpuWish, type GpuManifestPart, type Night, type Plan, type Restore, type SaveManifest, type ScreenSample, type Served,
} from "./android-manifest.ts";
import { LOCAL_RUN, PAGE_BASE, RES_KEY, SITE, TEST_SITE, copyLink, freshHref, isWorkerRoute, limitHintIn, inAppBrowser, phoneDoor, phoneRefused, siteStart } from "./wasmdroid.ts";
import { RELEASE, fetchReleases, releaseHref, saveChoice, type Release, type SaveChoice } from "./releases.ts";
import { OURS, RELAY_KEY, hideRelay, readRelay, relayFact, relayFor, relayLabel, relayReport, type RelayAt, type RelayChoice } from "./wasmdroid-relay.ts";
import { FILES_ENDED } from "./wasmdroid-text.ts";
import { piecesFor, runPieces, storedRun, waitIdle } from "./android-pieces.ts";
import { Refused, captchaIn, downloadItems } from "./wasmdroid-flow.ts";
import { ShareCame, startPhone, type StartChoice } from "./wasmdroid-start.ts";
import { fetchGated, refusalHandler, renewSession, renewalDue, sessionTiming, sessionTokens, startSession } from "./wasmdroid-session.ts";
import {
	DELETE_OTHER_TAB, LINK_COPIED, LOAD_NOT_NOW, LOAD_NOT_READY, LOAD_RUNS, NO_SAVED_PHONE, OTHER_TAB_SAVED, RECEIVE_OTHER_TAB, RECEIVE_WAITS, SAVED_CHANGED, SAVED_UNREADABLE, SAVE_HOLDS, SAVE_NOT_HOME, SAVE_WAITS_WAKE, SHARE_HOLDS,
	SHARE_JOINED, SHARE_RUNS, SHARE_SAVED_CHANGED, clock, continueFailed, coresNote, deleteFailed, fileRefused, savedWhen, shareEndText, sizeText,
} from "./wasmdroid-text.ts";
import { OnRelease, askToReplace, blobSave, fileName, fileOfSave, loadFile } from "./wasmdroid-file.ts";
import { NEXT_KEY, autoStart, deletePathOutcome, deleteStored, forgetChoices, reloadFor, takeNext } from "./wasmdroid-delete.ts";
import { checkGpuAgainst, keptRead, phoneGpuFacts, readSavedGpu, savedGpuOf } from "./wasmdroid-gpu-check.ts";
import { START_MARK, gpuOk, isBrave, reportLinks, staleStart, type GpuCheck, type ReportFacts, type SavedGpu } from "./wasmdroid-report.ts";
import { memoryStore, openStore, askPersist, type Store, type StoreItem } from "./wasmdroid-store.ts";
import { beginSave, deleteSaved, isSaved, isUnreadable, readSaved, replaceNeeded, savedFile, savedIdle, withSavedLock, type Saved, type Unreadable } from "./saved-phone.ts";
import { RES, answerKind, kernelItem, pieceItems, resOf, resOfDisplay, restingUntil, totalBytes, visitItems, type Answer, type Res } from "./wasmdroid-visit.ts";
import { keepForReload, secretOf, takeShareSecret, usedRooms } from "./share-key.ts";
import { browserEnv, shareReceive, shareSend, type GetOutcome, type GetState, type SendOutcome, type SendState, type Via } from "./share.ts";

// A share link's secret, which android.html's first script took out of the address bar: taken here first, before
// anything of another origin loads (the human check), and kept in this variable only.
let shareSecret: string | null = takeShareSecret(globalThis);

const q = new URLSearchParams(location.search);
const deviceRaw = q.get("device");
const deviceId = deviceRaw && DEVICE_ID_RE.test(deviceRaw) ? deviceRaw : null;
const deviceDisk = gpuDataFor(deviceId);
const LOCK_KEY = deviceId ? `kwdisk:android-${deviceId}` : "kwdisk:android";
if (q.get("anim") === "0") (globalThis as { KW_ANIM_SCALE?: string }).KW_ANIM_SCALE = "0";
if (q.get("jitv2") === "1") (globalThis as { KW_JIT_V2?: string }).KW_JIT_V2 = "1";
const tzParam = q.get("tz")?.trim() ?? "";
const starterAppsParam = q.get("starterApps") === "1";
type PresentMode = "active" | "background" | "headless";
const parsePresent = (v: unknown): PresentMode | null => (v === "active" || v === "background" || v === "headless" ? v : null);
let fleetPresent: PresentMode | null = parsePresent(q.get("present"));
let presentVm: WorkerKernel | null = null;
let syncEmit = false;
let fleetParentOrigin = (() => {
	try {
		const pOrigin = q.get("parent")?.trim();
		if (pOrigin && isTrustedFleetOrigin(pOrigin, location.origin)) return pOrigin;
		if (document.referrer) {
			const refOrigin = new URL(document.referrer).origin;
			if (isTrustedFleetOrigin(refOrigin, location.origin)) return refOrigin;
		}
	} catch {}
	return location.origin;
})();
function emitSync(event: SyncEvent) {
	if (!syncEmit || typeof window === "undefined" || !window.parent || window.parent === window) return;
	window.parent.postMessage({ type: "wasmdroid:sync-event", source: deviceId ?? "", event }, fleetParentOrigin);
}
function applySyncEvent(event: SyncEvent) {
	if (event.kind === "touch") {
		const lift = event.input.kind === "up" || event.input.kind === "cancel";
		if (touch.saving && !lift) return;
		touch.input(event.input);
	} else if (event.kind === "key") {
		if (touch.saving && event.down) return;
		inputVm?.evdev?.key(event.code, event.down);
	} else if (event.kind === "action") {
		if (event.action === "releaseAll") {
			touch.input({ kind: "cancel", x: 0, y: 0 });
			inputVm?.evdev?.releaseAll();
			return;
		}
		if (touch.saving) return;
		if (event.action === "back") keyTap(KEY_BACK);
		else if (event.action === "home") keyTap(KEY_HOMEPAGE);
		else if (event.action === "apps") void inputVm?.exec("input", ["keyevent", "KEYCODE_ALL_APPS"]).catch(() => {});
	}
}
function execSyncCommand(id: string | undefined, text: string | undefined, shell: string | undefined) {
	const vm = inputVm;
	const reply = (ok: boolean, stdout: string, stderr: string) => {
		if (typeof window !== "undefined" && window.parent && window.parent !== window) {
			window.parent.postMessage({ type: "wasmdroid:sync-exec-result", ...(id ? { id } : {}), source: deviceId ?? "", ok, stdout, stderr }, fleetParentOrigin);
		}
	};
	if (!vm) return reply(false, "", "machine not ready");
	const p = text ? vm.exec("input", ["text", shellEscapeInputText(text)]) : vm.exec("sh", ["-c", shell ?? ""]);
	void p.then(
		(r) => reply(r.exitCode === 0, r.stdout, r.stderr),
		(err: unknown) => reply(false, "", (err as Error)?.message ?? String(err)),
	);
}
interface FetchedAntidetect {
	profile: AntidetectProfile;
	timezone: string;
}
let cachedAntidetect: FetchedAntidetect | null = null;
let antidetectFetchPromise: Promise<FetchedAntidetect | null> | null = null;
function canFetchLocalAntidetect(): boolean {
	return Boolean(deviceId && (LOCAL_RUN || location.protocol === "http:"));
}
async function fetchDeviceAntidetect(force = false): Promise<FetchedAntidetect | null> {
	if (!canFetchLocalAntidetect() || !deviceId) return null;
	if (!force && antidetectFetchPromise) return antidetectFetchPromise;
	const p = (async (): Promise<FetchedAntidetect | null> => {
		try {
			const res = await fetch(`/api/devices/${encodeURIComponent(deviceId)}/antidetect`, { cache: "no-store" });
			if (!res.ok) return null;
			const data = (await res.json()) as { ok?: unknown; antidetect?: unknown; timezone?: unknown } | null;
			if (!data || data.ok !== true) return null;
			const profile = parseAntidetectProfile(data.antidetect);
			if (!profile) return null;
			const timezone = typeof data.timezone === "string" ? data.timezone.trim() : "";
			cachedAntidetect = { profile, timezone };
			return cachedAntidetect;
		} catch {
			return null;
		}
	})();
	antidetectFetchPromise = p;
	return p;
}
if (canFetchLocalAntidetect()) void fetchDeviceAntidetect();
function postAntidetectResult(id: string | undefined, ok: boolean, summary: string, audit?: Record<string, string>) {
	if (typeof window !== "undefined" && window.parent && window.parent !== window) {
		window.parent.postMessage(
			{
				type: "wasmdroid:antidetect-result",
				...(id ? { id } : {}),
				source: deviceId ?? "",
				ok,
				summary,
				...(audit ? { audit } : {}),
			},
			fleetParentOrigin,
		);
	}
}
async function applyAntidetectMessage(msg: Extract<FleetSyncMessage, { type: "wasmdroid:antidetect-apply" }>) {
	const vm = inputVm;
	if (!vm) return postAntidetectResult(msg.id, false, "machine not ready");
	let profile: AntidetectProfile | undefined = msg.antidetect;
	let fetchedTz = "";
	if (!profile) {
		const fetched = await fetchDeviceAntidetect(true);
		if (!fetched) return postAntidetectResult(msg.id, false, "antidetect profile unavailable");
		profile = fetched.profile;
		fetchedTz = fetched.timezone;
	} else {
		cachedAntidetect = { profile, timezone: msg.timezone ?? (cachedAntidetect?.timezone ?? "") };
	}
	const tz = msg.timezone ?? (tzParam || fetchedTz || cachedAntidetect?.timezone || undefined);
	const res = await applyAntidetect(vm, profile, tz);
	log(`[host] android: antidetect: ${res.summary}`);
	const auditRes = res.ok ? await auditAntidetect(vm) : null;
	postAntidetectResult(msg.id, res.ok, res.summary, auditRes?.ok ? auditRes.audit : res.audit);
}
async function auditAntidetectMessage(msg: Extract<FleetSyncMessage, { type: "wasmdroid:antidetect-audit" }>) {
	const vm = inputVm;
	if (!vm) return postAntidetectResult(msg.id, false, "machine not ready");
	const res = await auditAntidetect(vm);
	postAntidetectResult(msg.id, res.ok, res.summary, res.audit);
}
let starterAppsRunning = false;
async function runStarterApps(vm: KernelHandle, files?: string[]): Promise<StarterAppsResult> {
	if (starterAppsRunning) {
		return { ok: false, summary: "starter apps install already running", installed: [], skipped: [], failed: [] };
	}
	starterAppsRunning = true;
	try {
		const res = await installStarterApps(vm, { files, log });
		log(`[host] android: starter-apps: ${res.summary}`);
		return res;
	} finally {
		starterAppsRunning = false;
	}
}
async function installStarterAppsMessage(msg: Extract<FleetSyncMessage, { type: "wasmdroid:starter-apps-install" }>) {
	const vm = inputVm;
	const reply = (ok: boolean, summary: string, extra?: Partial<StarterAppsResult>) => {
		if (typeof window !== "undefined" && window.parent && window.parent !== window) {
			window.parent.postMessage(
				{
					type: "wasmdroid:starter-apps-result",
					...(msg.id ? { id: msg.id } : {}),
					source: deviceId ?? "",
					ok,
					summary,
					...(extra?.installed ? { installed: extra.installed } : {}),
					...(extra?.skipped ? { skipped: extra.skipped } : {}),
					...(extra?.failed ? { failed: extra.failed } : {}),
				},
				fleetParentOrigin,
			);
		}
	};
	if (!vm) return reply(false, "machine not ready");
	const res = await runStarterApps(vm, msg.files);
	reply(res.ok, res.summary, res);
}
function applyPresentMode(vm: WorkerKernel | null = presentVm) {
	const gpu = vm?.gl?.gpu as { setPresentMode?: (m: PresentMode, throttleMs?: number) => void } | undefined;
	if (!gpu?.setPresentMode) return;
	const mode: PresentMode = fleetPresent === "headless" ? "headless" : document.hidden ? "background" : (fleetPresent ?? "active");
	gpu.setPresentMode(mode);
}
window.addEventListener("message", (e) => {
	if (e.origin && !isTrustedFleetOrigin(e.origin, location.origin)) return;
	if (e.source === window.parent && e.origin) fleetParentOrigin = e.origin;
	const d = e.data as { type?: unknown; mode?: unknown } | null;
	if (d && typeof d === "object" && d.type === "wasmdroid:present") {
		const mode = parsePresent(d.mode);
		if (!mode) return;
		fleetPresent = mode;
		applyPresentMode();
		return;
	}
	const msg = parseSyncMessage(e.data);
	if (!msg) return;
	if (msg.type === "wasmdroid:sync-role") syncEmit = msg.emit;
	else if (msg.type === "wasmdroid:sync-apply") applySyncEvent(msg.event);
	else if (msg.type === "wasmdroid:sync-exec") execSyncCommand(msg.id, msg.text, msg.shell);
	else if (msg.type === "wasmdroid:antidetect-apply") void applyAntidetectMessage(msg);
	else if (msg.type === "wasmdroid:antidetect-audit") void auditAntidetectMessage(msg);
	else if (msg.type === "wasmdroid:starter-apps-install") void installStarterAppsMessage(msg);
});
if (typeof window !== "undefined" && window.parent && window.parent !== window) {
	window.parent.postMessage({ type: "wasmdroid:ready", source: deviceId ?? "" }, fleetParentOrigin);
}
document.addEventListener("visibilitychange", () => applyPresentMode());
/** This page's URL: a restore link's manifest and its files must be on its origin (manifestUrlOf, planOf). */
const PAGE = new URL(location.href);
/** A failure's text, with the daily-limit hint (wasmdroid.ts) when it names a download of the site's Worker. */
const withLimitHint = (text: string) => {
	const hint = limitHintIn(text, PAGE);
	return hint ? `${text} ${hint}` : text;
};
/** What the page serves; the renderer's URL is the page's GL renderer (null: none, and so no Android). */
const served: Served | null = android && glUrl ? android : null;
const unserved = android ? "this page has no GL renderer (virgl.mjs and virgl.wasm: gl/wasm/build.sh, or KW_GL=<dir>)" : androidWhy;
const gpuSnapshots = q.get("snapshots") !== "0";
const soundParam = q.get("sound") !== "0";
const soundTapParam = q.get("soundtap") === "1";
const darkParam = q.get("dark");
const wispParam = q.get("wisp");
/** The relay choice stored in this browser; ours on a local build (it never reads one) or where storage throws. */
const relayChoice = ((): RelayChoice => {
	if (LOCAL_RUN) return OURS;
	try {
		return readRelay(localStorage.getItem(RELAY_KEY));
	} catch {
		return OURS;
	}
})();
// A typed relay is the only server, with no fallback; a ?wisp= server is honoured only from the page's own host or a
// loopback host (any, on a test or dev build).
const relayAt: RelayAt = { param: wispParam, builtIn: __KW_WISP__, pageHost: location.host, open: TEST_SITE || import.meta.env.DEV, local: LOCAL_RUN };
const relay = relayFor({ ...relayAt, choice: relayChoice });
const wispServers = relay.servers;
if (deviceId && wispParam === null && (LOCAL_RUN || wispServers.length === 0)) {
	const proto = location.protocol === "https:" ? "wss:" : "ws:";
	wispServers.splice(0, wispServers.length, `${proto}//${location.host}/wisp/${deviceId}/`);
}
uiRelay(relay.use, relayChoice, relayAt);
// browserNetSpec() of src/net.ts without its fetch() routes, and with no Wisp server of the project's own by default.
const net: NetSpec | undefined = wispServers.length ? { kind: "net", backend: { kind: "wisp", servers: wispServers } } : undefined;
// The panel's "internet": off without a Wisp server; with one, on once it answers and off while it is down (probeWisp),
// then as the guest's Wisp client says (netOfLog): on when it connects, off when it cannot, unknown once it closed.
if (!net) setNet("off");
const storedRes = (): Res => {
	try {
		return resOf(localStorage.getItem(RES_KEY));
	} catch {
		return "1080";
	}
};
const resParam = q.get("res");
const initialRes = (): Res => (resParam === "720" || resParam === "1080" || resParam === "1440" ? resParam : storedRes());
/** LineageOS's screen (the chosen size's: useScreen at Start), and the machine a fresh boot gets: bootCpus and MEMORY_MIB (a restore gets its snapshot's CPUs and memory). */
let W: number = RES["1080"].width, H: number = RES["1080"].height, DPI: number = RES["1080"].dpi;
const MEMORY_MIB = parseMemoryMiB(q.get("mem"));
const DEV = import.meta.env.DEV;
/** The visit's wish for a CPU count (cpusChosen): ?cpus=, else the stored choice, and this machine's cores. */
const cpuWish: CpuWish = { param: q.get("cpus"), stored: storedCpus(() => localStorage.getItem(CPUS_KEY)), cores: navigator.hardwareConcurrency };
/** A fresh boot's CPU count (`why` when lowered), and the counts it may change to: CPU_COUNTS, as the cores allow. */
const bootOffered = cpusOffered(CPU_COUNTS, cpuWish.cores);
const bootCpus: CpuCounts = { ...cpusChosen(cpuWish.param, cpuWish.stored, bootOffered, cpuWish.cores), offered: bootOffered };
const KEY_BACK = 158, KEY_HOMEPAGE = 172;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>("fb");
const logEl = $("log");
// Times are ms since the navigation started (performance.now()'s origin): link to home.
const secs = () => (performance.now() / 1000).toFixed(1);
const state: Record<string, string> = { stage: "starting" };
const marks: Record<string, number> = {};
const facts: Record<string, unknown> = {};
const taps: number[] = [];
const page: Record<string, unknown> = { state, marks, facts, taps };
(globalThis as { android?: unknown }).android = page;
/** One more entry of the list facts[key]. */
const record = (key: string, entry: unknown) => ((facts[key] ??= []) as unknown[]).push(entry);
facts.relay = relayFact(relay.use);
if (deviceId) facts.device = deviceId;
if (relay.linkIgnored) status("relay", "the link's ?wisp= is not used: your private relay is chosen in the settings");
/**
 * A status line set (null: removed), a typed relay's address hidden: `state`, for the page (the top bar, Details:
 * uiStatus, at the next frame), and the toast it gives (toastFor). android-view.ts reads the texts of these lines (the
 * stage, snapshot, save, sync, kernel, apk and refusal lines): a line written in other words changes what the page shows.
 */
function status(k: string, v: string | null) {
	const line = v === null ? null : hideRelay(v, relay.use, location.host);
	if (line === null) delete state[k];
	else state[k] = line;
	uiStatus(state);
	const t = toastFor(k, line);
	if (t) uiToast(t);
}
function mark(name: string) {
	if (marks[name] === undefined) marks[name] = Math.round(performance.now());
}
/** The session's Save: it ended the session (marks.saved; touch.saving stays set after it), it runs, or none runs. */
const saveState = (): SaveState => (marks.saved !== undefined ? "saved" : touch.saving ? "running" : "none");
/** Save my phone runs, from its press to its end (the input waits only until the phone goes on: touch.saving). */
let phoneSaving = false;
/** The phone's id (SaveManifest.phoneId): a new one for each new phone (a fresh boot or a set's restore), kept by its saves. */
let phoneId = "";
/** A continued save's GPU facts (its manifest's gpuSaved), which the phone's next saves name again; null for a new phone. */
let sessionGpu: SavedGpu | null = null;
/** The saved phone this visit offers (the welcome card's: its build is this page's), until Delete save; and its GPU check, started with the visit. */
let offered: Saved | null = null;
let offeredGpu: Promise<GpuCheck | null> | null = null;
/** The site's releases list (releases.ts fetchReleases), read once it is needed (a save or a file of another build); a failed read is tried again next time. */
let releaseList: Promise<Release[]> | null = null;
const releases = () => (releaseList ??= fetchReleases().catch((e: unknown) => { releaseList = null; throw e; }));
/** The site's GPU facts (gpu.json), read once for the visit's GPU check and kept for a set restore's first save (phoneGpuFacts). */
const siteGpu = keptRead(() => readSavedGpu());
/** This tab holds the phone's one-tab lock (oneTab, kwdisk:android): the saved phone's reads and writes (withSavedLock) run at once then. */
let holdsLock = false;
const holds = () => holdsLock;
/** A file may load (loadSaveFile): main() has read the saved phone under the lock, and the visit goes on to Start. */
let loadOpen = false;
// Set up before the machine runs, so that an early drop gets a message instead of opening the file in the tab.
// While a Save runs (and after it ends the session), a dropped APK is refused: no new input reaches Android then.
// Install APK opens the file picker, and is disabled while an install runs (its label, "Installing…", the page's).
/** The latest stats of the data disk's overlay (at most about 500 ms old); zeroed blocks count too, so this errs on the early side. */
const filesDataBlocks = (v: KernelHandle) => (v as WorkerKernel).disks.find((d) => d.index === 0 && d.kind === "data")?.overlayBlocks;
const apkButton = $<HTMLButtonElement>("row-apk"), apkFile = $<HTMLInputElement>("apkfile");
apkButton.addEventListener("click", () => apkFile.click());
const apk = apkInstall({
	zone: $("android"), input: apkFile, status, log: (m) => log(m), explain: () => uiApkPanel(true),
	setBusy: (busy, label) => {
		apkButton.disabled = busy;
		uiApkBusy(busy, label);
	},
	busy: () => {
		const save = saveState();
		return save === "saved" ? "this session ended with its Save; reload the page to install" : save === "running" ? SAVE_RUNS : undefined;
	},
	saveFile: (f) => void loadSaveFile(f),
	dataBlocks: filesDataBlocks,
	// A drop on the files portal, or any other file than an app, goes to the files flow (see `files` below).
	onPortal: (t) => t instanceof Element && !!t.closest("#files-portal"),
	files: (fs, folders, onPortal) => files.take(fs, folders, onPortal ? "portal" : "drop"),
	// A file drag opens the portal while the phone runs on a wide page and no save runs (a drop would be refused then);
	// it closes when the drag leaves or ends.
	drag: (over) => {
		if (!over) return closePortal("drag");
		const ui = androidUi.get();
		if (ui.layout === "wide" && ui.runningSince !== null && !ui.ended && !ui.saving) openPortal("drag", over === "portal");
	},
});
page.apk = apk.runs;
/**
 * The files portal's transfers (files-flow.ts): files into the phone's Download folder and the phone's files out. A
 * Save my phone or a snapshot save holds them back (SAVE_RUNS), and so does a session that ended (FILES_ENDED). A
 * Save's Blob URL is kept until the next Save starts (the flow revokes it then), not for a minute after each.
 */
const files = filesFlow({
	status, log: (m) => log(m), toast: uiToast,
	busy: () => (androidUi.get().ended || saveState() === "saved" ? FILES_ENDED : phoneSaving || saveState() === "running" ? SAVE_RUNS : undefined),
	dataBlocks: filesDataBlocks,
	download: (blob, name) => {
		const url = downloadBlob(blob, name, true, false);
		return () => URL.revokeObjectURL(url);
	},
	reduced: reducedMotion,
});
setFilesApi(files);
page.files = files.runs;
// The root terminal (android-term.ts termSession): one session per page, the panel's pty on a wide page (its terminal,
// android-wterm.ts, loaded on the first wide open) or the line console on a stacked one. Its shell starts once the exec
// path serves (term.ready, where Install APK's does). What is typed and printed stays in the terminal: window.android
// gets its runs, the status line `term` its states.
const term = termSession({ ui: uiTerm, status: (v) => status("term", v), sink: async () => (await import("./android-wterm.ts")).mountTerm(document.getElementById("term-host")!) });
setTermApi(term);
page.term = term.runs;
// Load from file (the landing's save slot): its hidden file input; a .wasmdroid file dropped on the page goes the same way.
const loadInput = $<HTMLInputElement>("loadfile");
$<HTMLButtonElement>("load-file").addEventListener("click", () => loadInput.click());
loadInput.addEventListener("change", () => {
	const f = loadInput.files?.[0];
	loadInput.value = "";
	if (f) void loadSaveFile(f);
});
// The CPUs selector, wired before the machine runs and filled (cpusShown) as soon as the visit's counts are known: a
// fresh boot's before it boots, a restore's once its manifest is read (before the download), a fresh boot's again if
// the restore fails. A change reloads at the new count, ?restore= kept; not while a Save, a share or an APK install runs.
// The question is the page's dialog (askCpus), for the count the selector shows while it is open.
const cpusEl = $<HTMLSelectElement>("cpus");
const cpusFill = cpusSelect({
	select: cpusEl, status, busy: () => cpusBusy(phoneSaving ? "running" : saveState(), apk.installing(), shareRuns(), files.transferring()),
	saved: () => saveState() === "saved",
	confirm: (text) => askCpus(text, Number(cpusEl.value)), store: (n) => localStorage.setItem(CPUS_KEY, String(n)),
	href: () => location.href, go: (href) => {
		// A new phone at the new count at once (Next "start", also with a saved phone); without the flag the load waits.
		let ok = false;
		try {
			ok = reloadFor("start", sessionStorage, localStorage, () => location.assign(href));
		} catch {
			// no session storage: the plain load
		}
		if (!ok) location.assign(href);
	},
});
/** The session's CPU count and the counts the selector offers (facts.cpus): a fresh boot's, or the restored link's. */
function cpusShown(c: CpuCounts) {
	facts.cpus = c;
	uiCpus(c.cpus);
	cpusFill(c.offered, c.cpus);
}

// The console: the last 400 lines, and the milestones from the guest's boot, home watcher and look lines.
const lines: string[] = [];
let partial = "";
const dec = new TextDecoder();
function onOutput(bytes: Uint8Array) {
	const parts = (partial + dec.decode(bytes, { stream: true })).split("\n");
	partial = parts.pop()!;
	for (const l of parts) {
		lines.push(l.replace(/\r$/, ""));
		milestone(l);
	}
	if (lines.length > 400) lines.splice(0, lines.length - 400);
	scheduleLog();
}
// A typed relay's address never reaches the log (the SDK's "[net] wisp connected: <url>" included).
const log = (raw: string) => {
	const m = hideRelay(raw, relay.use, location.host);
	const on = netOfLog(m);
	if (on !== undefined) {
		if (on === "on") mark("wisp_connected");
		setNet(on);
		netState.server = m.replace(/^.*\[net\] /, "");
		netStatus();
	}
	onOutput(new TextEncoder().encode(`${m}\n`));
};
let logQueued = false;
function scheduleLog() {
	if (logQueued) return;
	logQueued = true;
	requestAnimationFrame(() => {
		logQueued = false;
		const atEnd = logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 20;
		logEl.textContent = lines.join("\n");
		if (atEnd) logEl.scrollTop = logEl.scrollHeight;
	});
}

// The sound card's output, one for the page's life: soundOf gives it to each machine the page runs (a second try, a
// fresh boot instead). The first tap, click or key on the page starts it; holdSeconds 0 keeps nothing from before.
let audioWhy = "";
const audioOut: AudioOut | null = soundParam ? createAudioOut({
	holdSeconds: 0,
	log: (m) => {
		audioWhy = /^\[audio\] (.*): no sound$/.exec(m)?.[1] ?? audioWhy;
		log(m);
	},
	onChange: (s) => status("sound", soundText(s)),
}) : null;
if (audioOut) page.audio = { stats: () => audioOut.stats(), state: () => audioOut.state };
function soundText(s: AudioOutState): string {
	if (s === "waiting") return "tap the phone to hear it";
	if (s === "running") return "on";
	if (s === "unavailable") return `unavailable: ${audioWhy || "no Web Audio here"}`;
	// "idle" also comes back after sound has played: the guest plays nothing now, and the browser may suspend the output.
	return s === "closed" ? "off" : "idle: nothing playing";
}
// ?soundtap=1: what the card plays, kept for a check (page.soundTap.take()), in front of the AudioOut.
const TAP_KEEP_S = 60;
const soundSink: SoundSink | null = audioOut && soundTapParam ? soundTap(audioOut) : audioOut;
/**
 * A sink in front of `out` that keeps each state change and chunk with its time on the page's clock (when the main
 * thread got it; a chunk's `seg` counts the card's opens, so an xrun's prepare stays in its stream), and a copy of up
 * to TAP_KEEP_S of the PCM. take() returns them with the PCM's byte count and starts over; pcm(from, n) gives the
 * taken PCM in base64, a piece at a time (a DevTools client may refuse one large answer).
 */
function soundTap(out: AudioOut): SoundSink {
	let events: Array<{ t: number; event: SoundEvent; state: SoundState }> = [];
	let chunks: Array<{ t: number; seg: number; frames: number; rate: number; channels: number; format: number; kept: boolean }> = [];
	let pcm: Uint8Array[] = [];
	let keptS = 0, seg = 0;
	let taken = new Uint8Array(0);
	page.soundTap = {
		take() {
			taken = new Uint8Array(pcm.reduce((n, b) => n + b.length, 0));
			let o = 0;
			for (const b of pcm) {
				taken.set(b, o);
				o += b.length;
			}
			const t = { events, chunks, keptS, bytes: taken.length };
			events = [];
			chunks = [];
			pcm = [];
			keptS = 0;
			return t;
		},
		pcm(from: number, n: number) {
			const piece = taken.subarray(from, from + n);
			let bin = "";
			for (let i = 0; i < piece.length; i += 0x8000) bin += String.fromCharCode(...piece.subarray(i, i + 0x8000));
			return btoa(bin);
		},
	};
	return {
		rate: out.rate,
		onState(s, ev) {
			if (ev === "open") seg++;
			events.push({ t: performance.now(), event: ev, state: { ...s, format: s.format && { ...s.format } } });
			out.onState?.(s, ev);
		},
		onChunk(c) {
			const kept = keptS < TAP_KEEP_S;
			chunks.push({ t: performance.now(), seg, frames: c.frames, rate: c.format.rate, channels: c.format.channels, format: c.format.format, kept });
			if (kept) {
				pcm.push(c.data.slice());
				keptS += c.frames / c.format.rate;
			}
			return out.onChunk?.(c);
		},
	};
}
/** The status line `sound` for a machine given `sound` (soundOf), from `restore` or booted. */
function soundStatus(sound: SoundSink | boolean, restore: KernelSnapshot | undefined) {
	if (sound === true) status("sound", "off (?sound=0): the snapshot's sound card plays to nothing");
	else if (sound && audioOut) status("sound", soundText(audioOut.state));
	else status("sound", !soundParam ? "off (?sound=0)" : restore ? "none: this snapshot has no sound card" : "none");
}

// Android's night mode for the visitor (nightOf): ?dark=, else the theme the page shows (android-theme.ts: kw.theme,
// auto following this computer's colour scheme; a Look of Dark or Light is the reason then), followed while the page
// is open. Set once the machine answers commands (nightVm: after a boot completes, after a restore's wake), unless
// Android has it already (nightToSet: a restored snapshot whose manifest names the visitor's look), one command after
// another (NightMode). While a Save runs, a change waits for its end, so the look the save read from the guest is the
// snapshot's. The page always shows a theme (dark where a browser has no matchMedia), so this always names a mode:
// NightMode's "none" and setPicked's text for no scheme do not happen on this page.
const visitorNight = () => nightOf(darkParam, pageTheme.shown() === "dark", pageTheme.pref() !== "auto");
let nightVm: KernelHandle | null = null;
/**
 * Android's night mode as the page knows it, the look service's reports (milestone), and a Save's hold. Each mode set
 * wakes the look service's 20 s loop (lookWake), so the look follows at once.
 */
const night = new NightMode(nightThenWake((mode) => setNight(nightVm!, mode), () => lookWake(nightVm!)));
/**
 * The image's look service on its 20 s check (android-look-loop.ts startLookLoop), once per machine before its first
 * night mode: its outcome in the host log and facts.lookLoop; a failure leaves the service as it was (its 2 s check).
 */
async function lookLoop(vm: KernelHandle) {
	const t = performance.now();
	const r = await startLookLoop(vm);
	facts.lookLoop = { ...r, ms: Math.round(performance.now() - t) };
	log(`[host] android: the look service: ${r.line}`);
}
/**
 * The machine's wake tweaks (tweak), until they have all ended: a Save, a Download and a Share wait for them first
 * (waitForTweaks). A restore's wait begins before its wake (running), so a Save pressed before the wake's callback
 * waits too; WAKE_WAIT_CAP_MS bounds a wake that never calls back.
 */
const tweaks = new WakeWait();
const WAKE_WAIT_CAP_MS = 60000;
/** A save's wait for the wake's tweaks, its status line `save` saying so while it waits. */
async function waitForTweaks() {
	if (tweaks.waiting) status("save", `${SAVE_WAITS_WAKE} (${secs()} s)`);
	await tweaks.done;
}
/**
 * Once per wake (android-idle.ts wakeTweaks): the look service on its 20 s check, then Android's night mode; the
 * animation scales at once. Outcomes in the host log.
 */
function tweak(vm: KernelHandle) {
	const say = (lines: string[]) => { for (const l of lines) log(`[host] android: the idle phone: ${l}`); };
	tweaks.run(wakeTweaks({
		look: () => lookLoop(vm),
		night: () => applyNight(vm),
		scales: () => setScales(vm).then(say),
	}));
	if (tzParam) void setTimezone(vm, tzParam).then((l) => say([l]));
	if (canFetchLocalAntidetect()) {
		void (cachedAntidetect ? Promise.resolve(cachedAntidetect) : fetchDeviceAntidetect()).then(async (entry) => {
			if (!entry) return;
			const r = await applyAntidetect(vm, entry.profile, tzParam || entry.timezone);
			log(`[host] android: antidetect: ${r.summary}`);
		});
	}
	if (starterAppsParam && (LOCAL_RUN || location.protocol === "http:")) {
		void runStarterApps(vm);
	}
}
/** The look service's 20 s loop woken after a night mode the page set (wakeLookLoop): its outcome in the host log. */
async function lookWake(vm: KernelHandle) {
	log(`[host] android: the look service: ${(await wakeLookLoop(vm)).line}`);
}
/**
 * The running machine's look prefetch (LookPrefetch): each look's switch ranges, at the first switch to it (the page's
 * send that changes a mode it knew, or the look service's begin line), stopped once the look is in place, when the
 * machine ends or when another one runs; four lanes over HTTP/1.1, else eight. The status line `look prefetch`,
 * facts.lookPrefetch and facts.lookLanes.
 */
let lookPrefetch: { vm: KernelHandle; p: LookPrefetch; stop: AbortController } | null = null;
function prefetchFor(vm: WorkerKernel, s: Served) {
	lookPrefetch?.stop.abort();
	const stop = new AbortController();
	void vm.exited.then(() => stop.abort());
	const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
	const lanes = lanesFor(nav?.nextHopProtocol ?? "");
	facts.lookLanes = lanes;
	const p = new LookPrefetch({
		lists: lookRangesFor(s.distro.sha256), fetch: (start, end) => vm.fetchRange(start, end), signal: stop.signal,
		status: (line) => status("look prefetch", line), atOnce: lanes,
	});
	lookPrefetch = { vm, p, stop };
}
/** The night mode asked for, or the look service's report, changed: the Save button's state follows (saveButton). */
let lookChanged = () => {};
const lookOf = (n: Night) => (n.mode === "yes" ? "dark" : "light");
async function applyNight(vm: KernelHandle) {
	nightVm = vm;
	const want = visitorNight(), t = performance.now(), was = night.android;
	const a = night.ask(want);
	// A switch sent from a known mode: its look's image ranges come in before the look service reads them
	// (android-look-prefetch.ts).
	if (lookPrefetch?.vm === vm) void lookPrefetch.p.asked(a, was)?.then((o) => record("lookPrefetch", o));
	lookChanged();
	if (a.kind === "held") return status("look", "a change of the colour scheme waits for the save to end");
	if (a.kind === "none") return status("look", "Android's own (this browser names no colour scheme)");
	if (a.kind === "kept") {
		record("night", { mode: a.night.mode, why: a.night.why, at: Math.round(t), kept: true });
		return status("look", `${lookOf(a.night)} (${a.night.why}): Android's night mode is ${a.night.mode} already, so no switch`);
	}
	const n = a.night;
	status("look", `${lookOf(n)} (${n.why}): setting Android's night mode ${n.mode}`);
	const why = await a.done;
	record("night", { mode: n.mode, why: n.why, at: Math.round(t), ms: Math.round(performance.now() - t), ...(why ? { error: why } : {}) });
	lookChanged();
	if (!a.latest()) return; // a newer change has its own line
	if (why) return status("look", `${lookOf(n)} (${n.why}) not set: ${why}`);
	mark("night_set");
	status("look", `${lookOf(n)} (${n.why}): Android's night mode ${n.mode} at ${secs()} s; the image's look follows it`);
}
onTheme(() => {
	if (nightVm && darkParam !== "1" && darkParam !== "0") void applyNight(nightVm);
});
/**
 * A snapshot set's entry for this visit (restoreManifest, at `cpus` CPUs): facts.set and the console; gives the status
 * line `look` until applyNight's, for once the restore's plan is made. `night` is the look the entry's manifest names
 * (null: none), which may not be its key's.
 */
function setPicked(set: NonNullable<Restore["set"]>, cpus: number, manifest: URL, night: Night["mode"] | null, want: Night | null): string {
	const { look, fallback, why } = set;
	const other = look === "dark" ? "light" : "dark";
	const saved = night === null ? null : night === "yes" ? "dark" : "light";
	facts.set = { set: set.url.pathname, cpus, look, manifest: manifest.pathname, fallback, scheme: saved, ...(why ? { why } : {}) };
	const which = !fallback ? `the set's ${look} snapshot` : why ? `the set's ${other} snapshot could not be fetched (${why}), so its ${look} one` : `the set has no ${other} snapshot, so its ${look} one`;
	const holds = saved ? `, saved in the ${saved} look` : ", whose manifest names no look";
	log(`[host] android: the snapshot set ${set.url.pathname} gives its ${cpus}-CPU ${look} snapshot ${manifest.pathname}${fallback ? ` (${why ? `its ${other} one could not be fetched: ${why}` : `it has no ${other} one`})` : ""}` +
		`${saved && saved !== look ? `; its manifest says it was saved in the ${saved} look` : ""}`);
	return `${want ? lookOf(want) : look} (${want?.why ?? "this browser names no colour scheme"}): ${which}${holds}`;
}

let bootCompleted: (() => void) | null = null;
const onBoot: Array<() => void> = [];
const onHome: Array<() => void> = [];
function milestone(l: string) {
	const ev = /I (boot_progress_\w+)/.exec(l);
	if (ev) status("android", `${ev[1]} (${secs()} s)`);
	if (/processing action \(sys\.boot_completed=1/.test(l)) {
		status("boot completed", `${secs()} s`);
		for (const f of onBoot.splice(0)) f();
		const f = bootCompleted;
		bootCompleted = null;
		if (f) setTimeout(f, 20000);
	}
	if (/unkwatch: home screen/.test(l)) {
		status("home screen", `${secs()} s`);
		mark("home_screen_line");
		for (const f of onHome.splice(0)) f();
	}
	// The image's look service (provision.sh, look.sh; lookLine): the look in place at its start, a switch begun, and
	// `kwlook: dark set in 9 s` once a look is on (facts.looks).
	const seen = lookLine(l);
	if (seen) {
		night.seen(seen);
		// A switch's begin line (Android's own, or the page's just sent: started once): its look's image ranges come too.
		void lookPrefetch?.p.begun(seen)?.then((o) => record("lookPrefetch", o));
		// A look in place: the rest of its ranges are not needed.
		lookPrefetch?.p.placed(seen);
		const set = /kwlook: (\w+) set in (\d+) s/.exec(l);
		if (set) {
			mark("look_set");
			record("looks", { look: set[1], s: Number(set[2]), at: Math.round(performance.now()) });
			status("look applied", `${set[1]} in ${set[2]} s (at ${secs()} s)`);
		} else status("look applied", seen.applied ? `${seen.look}, in place at the look service's start (${secs()} s)` : `not yet: applying ${seen.look} (from ${secs()} s)`);
		lookChanged();
	}
	if (/Kernel panic/.test(l)) status("stage", "kernel panic (see the log)");
	// The kernel ran out of per-CPU memory (said once): Android lacks services until a reload.
	const percpu = marks.percpu_failed === undefined ? percpuStatus(l) : null;
	if (percpu) {
		mark("percpu_failed");
		status("kernel", percpu);
	}
}

// The network's status line: the Wisp server (a handshake from this page: its first CONTINUE packet; named by
// `label`, relayLabel's), the guest's DNS answers and TCP connections (stats, from the worker's NetStack), and once
// whether Android validated the network (dumpsys connectivity through vm.exec).
const netState = { server: "", android: "", traffic: "" };
function netStatus() {
	if (!net) return status("network", "none (no ?wisp=URL, or ?wisp=0)");
	status("network", [netState.server, netState.android, netState.traffic].filter(Boolean).join("; "));
}
function probeWisp(url: string, label: string) {
	const t = performance.now();
	netState.server = `Wisp ${label}: connecting`;
	netStatus();
	let ws: WebSocket;
	try {
		ws = new WebSocket(url);
	} catch (e) {
		netState.server = `Wisp ${label}: DOWN (${(e as Error).message})`;
		setNet("off");
		return netStatus();
	}
	ws.binaryType = "arraybuffer";
	const timer = setTimeout(() => ws.close(), 10000);
	ws.onmessage = () => {
		const handshakeMs = Math.round(performance.now() - t);
		netState.server = `Wisp ${label}: up (${handshakeMs} ms)`;
		facts.wisp = relay.use.kind === "own" && relay.use.typed ? { ...relayFact(relay.use), handshakeMs } : { url, handshakeMs };
		setNet("on");
		clearTimeout(timer);
		ws.close();
		netStatus();
	};
	ws.onclose = () => {
		if (netState.server.endsWith("connecting")) {
			netState.server = `Wisp ${label}: DOWN (no answer)`;
			setNet("off");
			netStatus();
		}
	};
}
// A snapshot is taken with Android's network probes refused (no session of a real site in it), so a restore starts
// unvalidated until Android probes again; the wake renews the network (wakeRestored), and Android validates in
// seconds: ask every 20 s, 3 minutes at most.
async function androidNet(vm: KernelHandle, tries = 10) {
	try {
		const r = await vm.exec("sh", ["-c", "dumpsys connectivity | grep -m1 -oE 'NetworkAgentInfo.*(VALIDATED|PARTIAL_CONNECTIVITY)' | grep -oE 'VALIDATED|PARTIAL_CONNECTIVITY' | head -n 1"]);
		const v = `${r.stdout}`.trim();
		const again = v !== "VALIDATED" && tries > 1;
		const last = v !== "VALIDATED" && !again ? " (the page asked for about 3 minutes and asks no more)" : "";
		netState.android = v === "VALIDATED" ? "Android: online (validated)" : `Android: ${v || "not validated"}${again ? " yet" : ""}${last}`;
		facts.androidNet = v || "none";
		if (again) setTimeout(() => void androidNet(vm, tries - 1), 20000);
	} catch (e) {
		netState.android = `Android: unknown (${(e as Error).message})`;
	}
	netStatus();
}

/** The visit's files in the browser's storage (the circle put them there), by key; and the store itself. */
const stored = new Map<string, StoreItem>();
let vstore: Store = memoryStore();
/** The image's front in OPFS (HttpDiskSpec.front), once the visit has stored it. */
let distroFront: { opfs: string; bytes: number } | undefined;
/** The image's pieces after the front that an earlier visit stored, in order (HttpDiskSpec.parts). */
let distroParts: Array<{ opfs: string; offset: number; bytes: number }> = [];
/** The pieces to download once the phone runs, in order (the ones after the stored run). */
let piecesToFetch: StoreItem[] = [];
/** A file of the visit, from the store; one the store lost (the browser evicted it) is fetched again. */
async function storedFile(key: string, url: URL, what: string, signal?: AbortSignal): Promise<Response> {
	const item = stored.get(key);
	const r = item ? await vstore.response(item).catch(() => null) : null;
	return r ?? fetchOk(url, what, signal);
}

// The data disk: the snapshot's, checked against the manifest's SHA-256, then seeded into the plan's store (never a
// name a manifest picks: planOf) with the uid and generation the snapshot recorded.
async function seedData(p: Plan) {
	const { m } = p;
	const r = await storedFile("data", p.dataUrl, "data disk");
	const bytes = new Uint8Array(await r.arrayBuffer());
	mark("data_downloaded");
	const bad = shaMismatch("data disk", p.dataUrl, await sha256Hex(bytes), m.data.sha256);
	if (bad) throw bad;
	const disk = deviceId ? deviceDisk : p.disk;
	const res = await importDataDisk(bytes, { ...disk, size: m.data.diskSize, uid: m.data.uid, gen: m.data.gen, log });
	mark("data_seeded");
	facts.data = { bytes: bytes.length, blocks: res.blocks, uid: res.uid };
	status("data disk", `kwdisk:${disk.name}-${disk.version}: ${res.blocks} blocks (${MiB(res.blocks * 4096)} MiB) from ${MiB(bytes.length)} MiB (${secs()} s)`);
}

// The kernel this page serves, checked against the SHA-256 the page was built with (a dev server's bundle rebuilt
// since the page loaded is another kernel), once: a restore's second try and a fresh boot instead reuse it
// (createKernel copies the bytes it is given).
let kernel: Promise<Uint8Array<ArrayBuffer>> | undefined;
function kernelBytes(s: Served): Promise<Uint8Array<ArrayBuffer>> {
	return kernel ??= (async () => {
		const url = new URL(s.kernel.url, PAGE);
		const bytes = new Uint8Array(await (await storedFile("kernel", url, "")).arrayBuffer());
		const got = await sha256Hex(bytes);
		if (got !== s.kernel.sha256) throw new Error(`the kernel this page serves (${url.pathname}) has sha256 ${got.slice(0, 12)}…, the page was made for ${s.kernel.sha256.slice(0, 12)}… (rebuilt since?): reload the page`);
		mark("kernel_downloaded");
		return bytes;
	})().catch((e: unknown) => {
		kernel = undefined;
		throw e;
	});
}

// The snapshot, decoded as it arrives (gzip through DecompressionStream); `say` puts its progress on the status line
// `snapshot`; `signal` stops the download.
async function loadSnapshot(p: Plan, say: (s: string) => void, signal: AbortSignal): Promise<KernelSnapshot> {
	const { m } = p;
	const r = await storedFile("snapshot", p.snapshotUrl, "snapshot", signal);
	let got = 0;
	const counted = r.body!.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
		transform(c, ctl) {
			got += c.length;
			ctl.enqueue(c);
		},
	}));
	const body = m.snapshot.encoding === "gzip" ? counted.pipeThrough(new DecompressionStream("gzip") as unknown as TransformStream<Uint8Array, Uint8Array>) : counted;
	let shown = 0;
	// From 2 GiB the memory is shared (newSnapshotMemory): the worker gets it by reference.
	const snap = await decodeSnapshotStream(body, {
		onBytes: (n) => {
			if (n - shown < 32 << 20) return;
			shown = n;
			say(`${MiB(got)} of ${MiB(m.snapshot.size)} MiB downloaded, ${MiB(n)} MiB decoded (${secs()} s)`);
		},
	});
	mark("snapshot_decoded");
	facts.snapshot = { bytes: got, raw: m.snapshot.rawSize };
	say(`${MiB(got)} MiB downloaded, ${MiB(m.snapshot.rawSize)} MiB decoded: ${snap.memory.byteLength / 1048576} MiB, ${snap.cpus} CPUs (${secs()} s)`);
	return snap;
}

// The guest's GLES line (dumpsys SurfaceFlinger, through the exec path), once at the home screen.
async function readGles(vm: KernelHandle, gpu: AndroidGpuFacts, tries = 6) {
	try {
		gpu.guestGles = await guestGles(vm);
		status("gles", gpu.guestGles || "dumpsys SurfaceFlinger has no GLES line");
	} catch (e) {
		if (tries > 1) setTimeout(() => void readGles(vm, gpu, tries - 1), 10000);
		else status("gles", `unknown (${(e as Error).message})`);
	}
}

/** The machines create() has started (each in a kernel worker of its own), for the pause before a second try. */
let started = 0;

/**
 * The machine, booted (no `restore`: bootCpus and MEMORY_MIB) or restored from a snapshot (a set's or the saved
 * phone's: its CPUs and memory, which snapshotMismatch or savedSnapshotMismatch has checked against its manifest), in
 * worker mode in GPU mode, on the page's kernel, image and GL renderer, with the sound card when soundOf says so.
 */
async function create(s: Served, restore?: KernelSnapshot): Promise<WorkerKernel> {
	mark("create");
	started++;
	const sound = soundOf(restore, soundSink);
	soundStatus(sound, restore);
	const kernelUrl = new URL(s.kernel.url, PAGE);
	// worker: true makes a WorkerKernel (the overloads give KernelHandle once WorkerOption's transferRestore is passed).
	return await createKernelOn(webPlatform(kernelUrl, { module: glUrl! }), {
		worker: true, cpus: restore ? restore.cpus ?? 1 : bootCpus.cpus, kernel: await kernelBytes(s),
		memoryMiB: restore ? restore.memory.byteLength / 1048576 : MEMORY_MIB,
		vsock: true, cmdline: lineageCmdline(restore ? null : visitorNight(), DPI), restore, transferRestore: true, sound,
		distro: { kind: "http", url: new URL(s.distro.url, PAGE).href, readOnly: true, prefetch: false, httpCache: false, sha256: s.distro.imageSha256, remap: s.distro.remap ?? undefined, readAhead: s.distro.trace ? false : undefined, ...(distroFront ? { front: distroFront } : {}), ...(distroFront && distroParts.length ? { parts: distroParts } : {}) },
		disks: [{ kind: "data", template: "bundled", ...deviceDisk }],
		...(net ? { net } : {}),
		gpu: true, gl: gpuGl(glUrl!, restore ? true : gpuSnapshots),
		display: { width: W, height: H, dpi: DPI },
		onOutput, log: kernelLog, onRefused,
		onProgress: (pr) => {
			status("stage", `${pr.stage} (${secs()} s)`);
			mark(`p_${pr.stage}`);
		},
		onDisplay: (d) => status("display", d ? `${d.width}x${d.height} open` : "closed"),
		onInput: (st) => {
			status("input", `keyboard ${st.keyboard ? "open" : "-"}, touchscreen ${st.tablet ? "open" : "-"}, mouse ${st.mouse ? "open" : "-"}`);
			if (st.mouse) mark("mouse_open");
			if (st.tablet) mark("touch_open");
		},
	}) as WorkerKernel;
}

/** A fresh boot on a reset data disk: the plain link, or instead of a restore (`instead`: why). */
async function boot(s: Served, instead = ""): Promise<WorkerKernel> {
	const session = gpuSnapshots ? "" : ", no snapshot session";
	// A failed restore's line gives way to the boot's (or goes), and its counts to the boot's.
	status("cpus", bootCpus.why);
	cpusShown(bootCpus);
	uiWhat(`LineageOS 24 (Android 17) booting on a fresh data disk (the status line home screen shows when its home screen is up; ` +
		`Mesa's virgl driver on this browser's WebGL2, the screen drawn from the GPU's scanout${session})${instead ? `, instead of the restore: ${instead}` : ""}`);
	// The image is read lazily, so one served cut short would show only as the guest's read errors: its size first.
	const distroUrl = new URL(s.distro.url, PAGE);
	const head = await fetch(distroUrl, { method: "HEAD" }).catch(() => null);
	const length = head?.ok ? head.headers.get("content-length") : null;
	const cut = sizeMismatch("image", distroUrl, length === null ? null : Number(length), s.distro.size);
	if (cut) throw cut;
	await resetDataDisk(deviceDisk);
	status("stage", `booting: ${bootCpus.cpus} CPUs, ${MEMORY_MIB} MiB, a fresh data disk (kwdisk:${deviceDisk.name}-${deviceDisk.version})`);
	return create(s);
}

/**
 * A restore of the plan's snapshot (planOf has refused a manifest of another build or network before this). A failure
 * leaves nothing that runs or that the page refers to: before create() only unreferenced bytes (the snapshot's
 * download cancelled), and createKernel ends a worker it started and drops a renderer it made (dropGl). A second try
 * (`again`: why the first failed, said before each of its status lines `snapshot`) downloads the snapshot and the data
 * disk again and seeds the data disk again, which replaces it whole.
 */
async function restoreFrom(s: Served, p: Plan, again = ""): Promise<WorkerKernel> {
	const { m } = p;
	const say = (x: string) => status("snapshot", again ? `${again}: ${x}` : x);
	uiWhat("A pre-booted LineageOS 24 (Android 17) at its home screen, restored with no boot (Mesa's virgl driver on this browser's WebGL2)");
	say(`saved on ${m.gpu.renderer || "an unnamed WebGL2"}, of this page's kernel, image and renderer: downloading (${secs()} s)`);
	status("stage", `restoring${again ? ", second try" : ""}: ${m.cpus} CPUs, ${m.memoryMiB} MiB, snapshot ${MiB(m.snapshot.size)} MiB, data ${MiB(m.data.size)} MiB`);
	// The kernel downloads while the snapshot and the data disk do. All settle before anything goes on: a fresh boot
	// after a failure resets the disk this seeds. A failed kernel or data disk stops the snapshot's download.
	const snap = await alongside([kernelBytes(s), seedData(p)], (signal) => loadSnapshot(p, say, signal));
	const mismatch = snapshotMismatch(m, snap, !!net);
	if (mismatch) throw mismatch;
	return create(s, snap);
}

/**
 * The saved phone's continue (continuePhone, under the phone's lock), as restoreFrom is a set's: the GPU check against
 * its own GPU facts (offeredGpu: checkGpuAgainst, started with the visit), its head, its memory from its pieces on the
 * pool, its data disk seeded with the uid and generation it recorded (importDataDisk, as seedData does), then the
 * machine (create). A failure leaves nothing that runs, as restoreFrom's; the saved phone is only read. `again`: why a
 * first try failed, said before each of a second try's status lines `snapshot`.
 */
async function continueSaved(s: Served, saved: Saved, again = ""): Promise<WorkerKernel> {
	const m = saved.manifest;
	const say = (x: string) => status("snapshot", again ? `${again}: ${x}` : x);
	uiWhat("Your saved LineageOS 24 (Android 17) phone, continued from this browser with no boot (Mesa's virgl driver on this browser's WebGL2)");
	status("stage", `continuing the saved phone${again ? ", second try" : ""}: ${m.cpus} CPUs, ${m.memoryMiB} MiB in ${m.pieces.length} pieces, ${MiB(m.bytes)} MiB in this browser`);
	// The kernel is read and checked while the pieces unpack.
	void kernelBytes(s).catch(() => {});
	const vm = await withSavedLock(() => continuePhone(saved, {
		net: !!net,
		gpu: () => gpuCheckOf(offeredGpu ??= checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null), "the saved phone"),
		seed: async (bytes, d) => {
			const res = await importDataDisk(bytes, { ...deviceDisk, size: d.diskSize, uid: d.uid, gen: d.gen, log });
			mark("data_seeded");
			facts.data = { bytes: bytes.length, blocks: res.blocks, uid: res.uid };
			status("data disk", `kwdisk:${deviceDisk.name}-${deviceDisk.version}: ${res.blocks} blocks (${MiB(res.blocks * 4096)} MiB) from the saved phone's ${MiB(bytes.length)} MiB (${secs()} s)`);
		},
		start: (snap) => {
			mark("continue_unpacked");
			return create(s, snap);
		},
		stage: (x) => say(`${x} (${secs()} s)`),
	}), holds);
	if (vm === "other-tab") throw new NotRestored("manifest", OTHER_TAB_SAVED);
	return vm;
}

/**
 * One tab at a time owns the Android data disk (the Web Lock kwdisk:android), until this page's machine ends:
 * resolves to the lock's release. It asks up to five times, 250 ms apart, so that a reload does not depend on the
 * old document's lock being gone first; a request the browser rejects fails the page with its reason.
 */
async function oneTab(): Promise<() => void> {
	if (!navigator.locks) return () => {};
	for (let tries = 1; ; tries++) {
		let release = () => {};
		const held = await new Promise<boolean>((resolve, reject) => {
			navigator.locks.request(LOCK_KEY, { ifAvailable: true }, (l) => {
				resolve(!!l);
				return l ? new Promise<void>((r) => { release = r; }) : undefined;
			}).catch(reject);
		}).catch((e: unknown) => {
			throw new Error(`the one-tab lock (Web Locks, ${LOCK_KEY}) was refused: ${firstLine(e)}`, { cause: e });
		});
		if (held) return release;
		if (tries >= 5) throw new Error(`another tab runs Android (${LOCK_KEY} is in use)`);
		await new Promise((r) => setTimeout(r, 250));
	}
}

/** oneTab(), and holdsLock while this tab holds the lock; the release it gives clears holdsLock. */
async function takeLock(): Promise<() => void> {
	const release = await oneTab();
	holdsLock = true;
	return () => {
		holdsLock = false;
		release();
	};
}

/**
 * The pause before a restore's second try (retriesOf): a first try that failed in the kernel worker has it ended
 * (terminate()), which the browser does asynchronously, and the worker's memory is free only once it has gone. Chrome
 * 158 tore such a worker down 2 ms after terminate() (its Web Locks released, 2026-12-02); this is far more than that
 * and little against the second try's seconds.
 */
const RETRY_PAUSE_MS = 500;

/**
 * A visit that cannot run Android here (startOf: no WebGL2, or nothing served): the reason, on a card among the page's
 * notices, the buttons that need a machine disabled, and nothing started.
 */
function cannotRun(kind: "no-webgl2" | "unserved", text: string) {
	facts.start = kind;
	const why = kind === "no-webgl2" ? "this browser gives the page no WebGL2" : "this page serves no Android";
	status("stage", `not started: ${why} (the card on the page says more)`);
	apk.never(why);
	files.never(why);
	term.never(why);
	uiWhat("LineageOS 24 (Android 17), not started on this visit (the card on the page says why)");
	uiError(kind === "no-webgl2" ? "This browser has no WebGL2" : "This page serves no Android", text);
	for (const id of NEEDS_MACHINE) $<HTMLButtonElement>(id).disabled = true;
}

/** The buttons that need a machine. */
const NEEDS_MACHINE = ["row-back", "row-home", "row-apps", "row-apk", "row-off", "sync", "stop"];

/** The screen of the visit's size: the display the machine is made with, the painter's and the canvas's size. */
function useScreen(res: Res) {
	({ width: W, height: H, dpi: DPI } = RES[res]);
	canvas.width = W;
	canvas.height = H;
}

// The visitor's session with the Worker: the human check's token is posted to /session (a cookie the big files need),
// renewed before it ends and, in a request that meets its end, once more (fetchGated). A dev server has neither;
// a local run posts the local token (sessionTokens).
const SESSION = sessionTiming(Number(q.get("renew")));
/** When the cookie ends by the wall clock (ms; 0: no session yet). */
let expiresAt = 0;
let captcha: ReturnType<typeof sessionTokens> | undefined;
let renewing: Promise<Answer> | null = null;
let lastRenew: Answer = "ok";
/** A new session, one at a time (the downloads that meet the cookie's end share it). */
function renew(): Promise<Answer> {
	if (DEV || !captcha) return Promise.resolve("ok");
	return renewing ??= renewSession(() => captcha!.token()).catch((): Answer => "failed").then((a) => {
		lastRenew = a;
		if (a === "ok") expiresAt = Date.now() + SESSION.lifeMs;
		renewing = null;
		return a;
	});
}

/** Renews the session when the wall clock says it is near its end (a laptop that slept, a hidden tab: a timer alone would not know). */
function checkSession() {
	if (DEV || !captcha || !expiresAt || !renewalDue(expiresAt, Date.now(), SESSION.marginMs)) return;
	void renew().then((a) => { if (a !== "ok") status("session", `its renewal answered ${a}`); });
}

/** The kernel worker found the stored front is not this image's (HttpBase): the visit adds nothing more to it. */
let frontRefused = false;
function kernelLog(m: string) {
	if (!frontRefused && m.includes("front refused: not this image")) {
		frontRefused = true;
		const v = facts.visit as { front?: boolean; pieces?: { refused?: boolean } };
		v.front = false;
		if (v.pieces) v.pieces.refused = true;
		status("front", "the stored part of the image is not this image's: the phone reads the image from the server");
	}
	log(m);
}

/** The phone's reads of the image that the Worker refused (403: renew and ask again; 429: the daily limit, said once). */
let restingSaid = false;
const onRefused = refusalHandler({
	renew,
	resting: () => {
		if (restingSaid) return;
		restingSaid = true;
		status("resting", `wasmdroid is resting: new reads from the server stop until ${clock(restingUntil(new Date()))}`);
	},
});

/** What a visit's download of `item` answered: the Worker's marker only counts on the Worker's routes (the kernel is a static file). */
const judgeOf = (r: Response, item: StoreItem): Answer => (DEV || !isWorkerRoute(new URL(item.url), PAGE) ? (r.ok ? "ok" : "failed") : answerKind(r));
const getItem = (item: StoreItem, signal: AbortSignal, cache?: RequestCache) =>
	fetchGated(new URL(item.url), { signal, ...(cache ? { cache } : {}), ...(item.range ? { headers: { Range: `bytes=${item.range.start}-${item.range.end - 1}` } } : {}) }, renew);

/** The set this visit restores (for the report), once main() knows it. */
let reportSet: string | undefined;
/** What a report says about this visit: the page, the build, the relay (whose, never its address), the GPU check, the browser and the machine. */
function reportFacts(what: string): ReportFacts {
	const gpu = facts.gpuCheck as GpuCheck | null | undefined;
	const mem = (navigator as { deviceMemory?: number }).deviceMemory;
	return {
		what: hideRelay(what, relay.use, location.host), page: PAGE.origin + PAGE.pathname, kernel: served?.kernel.buildId, renderer: gpu?.build, set: reportSet,
		relay: relayReport(relay.use), gpu,
		ua: navigator.userAgent, cores: navigator.hardwareConcurrency, memory: mem,
		screen: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, cpus: (facts.cpus as CpuCounts | undefined)?.cpus ?? bootCpus.cpus, time: new Date().toISOString(),
	};
}
/** A visit that cannot run: the report to the site's contact as two links (the mail app, Gmail), `what` saying why. */
function report(what: string) {
	try {
		uiReport(reportLinks(reportFacts(what), SITE.contact));
	} catch (e) {
		status("stage", `the report links could not be made: ${firstLine(e)}`);
	}
}
/** The mark of a start that has not finished: written at Start, removed when the phone is touchable or the start fails. Storage that throws is ignored. */
function startMark(on: boolean) {
	try {
		if (on) localStorage.setItem(START_MARK, JSON.stringify({ time: Date.now(), stage: "restore" }));
		else localStorage.removeItem(START_MARK);
	} catch { /* no storage: the visit goes on without the mark */ }
}

/** The circle for a download that stopped (Refused), in the words of its kind. */
function refuse(e: Refused) {
	const kind = e.kind === "forbidden" && lastRenew === "resting" ? "resting" : e.kind;
	status("stage", `download stopped: ${e.message}`);
	if (kind === "resting") return setCircle({ kind: "resting", until: restingUntil(new Date()) });
	const text = kind === "forbidden" ? "The human check has expired. Retry to check again." : `The download stopped (${e.message}). Check your connection, then retry.`;
	report(text);
	setCircle({ kind: "failed", text });
}

/** What the visit holds once its files are stored: the plan of the snapshot it restores (none: a fresh boot, `fallback` why not), the look it was saved in. */
interface Visit { res: Res; plan?: Plan; saved: Restore["night"]; fallback?: NotRestored }
/** The visit ends and starts again at another screen size. */
class ResSwitched extends Error {}
let current: AbortController | null = null;
let resWake: (() => void) | null = null;
/** The switch under the circle: the choice is kept for the next visit; before Start it stops the download and starts the other size's. */
function onResChosen(res: Res) {
	try {
		localStorage.setItem(RES_KEY, res);
	} catch {
		// Not kept: the next visit asks again.
	}
	if (androidUi.get().phase === "phone") return status("resolution", `${RES[res].width}x${RES[res].height} for the next start: this phone keeps its size until it is restarted`);
	current?.abort(new ResSwitched());
	resWake?.();
}

/** Whether the site has the 1440p set (the screen switch shows then), asked once: at a load, a visit or a running phone. */
let probed1440 = false;
function probe1440(): void {
	if (probed1440) return;
	probed1440 = true;
	void fetch(RES["1440"].set).then((r) => r.ok && /json/.test(r.headers.get("content-type") ?? ""))
		.then(setHas1440, () => {});
}

/**
 * The visit's files at the screen size `res`: the set's manifest and plan (a link or set that is refused leaves a fresh
 * boot, with its reason), then what the circle downloads into the store (visitItems: the kernel, the snapshot, the data
 * disk, the image's front; a fresh boot needs the kernel only), at most three at a time, in one progress. Only this
 * size's files stay in the store. A store that fails to write (a full disk) is replaced by memory for this visit.
 */
async function visitFor(s: Served, res: Res, signal: AbortSignal): Promise<Visit> {
	probe1440();
	setCircle({ kind: "downloading", got: 0, total: 0 });
	// A visit at another screen size fetches other files: the Download row is unknown again until this one knows.
	setKept(null);
	setDownloadTotal(null);
	const site = siteStart(q, res);
	const start = startOf(site.restore, "", s, "", PAGE);
	let items: StoreItem[] = [kernelItem(s, PAGE)];
	let plan: Plan | undefined, saved: Restore["night"] = null, fallback: NotRestored | undefined;
	if (start.kind === "boot") fallback = start.instead;
	else if (start.kind === "restore") {
		try {
			// The link's manifest: http(s) on this site, never a redirect; its files are beside the URL it came from; of a
			// snapshot set, its entry of the visit's CPU count and the visitor's look, a snapshot of that count. Its
			// plan refuses another kernel build, image, renderer or network before anything is downloaded.
			const want = visitorNight();
			const r = await restoreManifest(start.manifest, PAGE, want, {
				cpus: cpuWish, fetching: (u) => status("snapshot", `fetching the manifest ${u.pathname} (${secs()} s)`),
			});
			signal.throwIfAborted();
			mark("manifest");
			status("cpus", r.cpus.why);
			cpusShown(r.cpus);
			const picked = r.set ? setPicked(r.set, r.cpus.cpus, r.url, r.night, want) : "";
			const p = planOf(r.m, r.url, PAGE, s, !!net, RES[res]);
			items = visitItems(s, r.m, r.url, PAGE);
			if (picked) status("look", picked);
			plan = p;
			saved = r.night;
			mark("planned");
		} catch (e) {
			signal.throwIfAborted();
			fallback = notRestored(e);
		}
	}
	const total = totalBytes(items);
	setDownloadTotal(total);
	// The pieces stay in the store while they belong to this image; they are not in the circle's total.
	const allPieces = plan ? pieceItems(s, PAGE) : [];
	const keep = [...items, ...allPieces];
	if (plan) await vstore.prune(keep);
	let shown = 0;
	const progress = (got: number) => {
		const now = performance.now();
		if (got < total && now - shown < 100) return;
		shown = now;
		setCircle({ kind: "downloading", got, total });
	};
	void askPersist().then((on) => (facts.persist = on));
	for (;;) {
		try {
			await downloadItems(items, vstore, getItem, judgeOf, progress, signal);
			break;
		} catch (e) {
			if (e instanceof Refused || signal.aborted || !vstore.persistent) throw e;
			// OPFS refused a write (disk full): this visit keeps its files in memory, and the next downloads again.
			log(`[host] android: the browser's storage failed (${firstLine(e)}); keeping the files in memory for this visit`);
			status("storage", `the browser's storage failed (${firstLine(e)}): the files are kept in memory for this visit, and the next visit downloads again`);
			vstore = memoryStore();
			progress(0);
		}
	}
	if (plan) await vstore.prune(keep);
	stored.clear();
	for (const it of items) stored.set(it.key, it);
	const front = items.find((i) => i.key === "front");
	const opfs = front ? vstore.opfsPath(front) : null;
	distroFront = front && opfs ? { opfs, bytes: front.bytes } : undefined;
	const pieces = piecesFor(!!distroFront, allPieces);
	const run = await storedRun(pieces, (it) => vstore.has(it));
	distroParts = pieces.slice(0, run).map((it) => ({ opfs: vstore.opfsPath(it)!, offset: it.range!.start, bytes: it.bytes }));
	piecesToFetch = pieces.slice(run);
	setKept({ bytes: total, ...(vstore.persistent ? {} : { memory: true }) });
	facts.visit = { res, items: items.map((i) => i.key), bytes: total, persistent: vstore.persistent, front: !!distroFront, pieces: { total: pieces.length, stored: run, fetched: 0 } };
	return { res, ...(plan ? { plan } : {}), saved, ...(fallback ? { fallback } : {}) };
}

let choose: (c: StartChoice) => void = () => {};
let startChoice: Promise<StartChoice> = Promise.resolve("new");
/** A new press to wait for: at the load, and after a Continue that failed. The first press after it counts. */
const armStart = () => {
	startChoice = new Promise((resolve) => { choose = resolve; });
};
armStart();
/** The Start ring continues the saved phone while the welcome card offers it. */
const ringContinues = () => !!androidUi.get().welcome && !!offered;
// The circle's buttons (Circle.tsx renders them when they apply; Delete's Download a copy first), the welcome card's and
// the save cards' (SaveCards.tsx: the downloads), and the panel's Report a problem, whose links are made at the click
// (this moment's time and window), unless a failure's card already holds its own.
document.addEventListener("click", (e) => {
	const t = e.target instanceof Element ? e.target : null;
	if (t?.closest("#android-report-open")) { if (!androidUi.get().error) report("a problem with the running phone"); }
	else if (t?.closest("#start")) choose(ringContinues() ? "continue" : "new");
	else if (t?.closest("#continue-saved")) choose("continue");
	else if (t?.closest("#start-new")) choose("new");
	else if (t?.closest("#delete-saved") || t?.closest("#delete-gone") || t?.closest("#delete-unreadable")) void deleteSavePressed();
	else if (t?.closest("#continue-old")) continueOld();
	else if (t?.closest("#start-latest")) startLatest();
	else if (t?.closest("#saved-download")) void downloadSaved(androidUi.get().savedCard?.made);
	else if (t?.closest("#room-download")) void phoneSave?.("copy");
	else if (t?.closest("#download-first")) void downloadSaved();
	else if (t?.closest("#retry")) reloadKeepingShare();
	else if (t?.closest("#copy-link")) void copyLink(PAGE.href, navigator.clipboard).then((ok) => androidUi.set({ copyText: ok ? null : PAGE.href }));
	else if (t?.closest("#boot-fresh")) location.href = freshHref(PAGE);
	// The sender's card (ShareCards.tsx), the receiver's, and the question when a link comes to a running phone.
	else if (t?.closest("#share-send")) sending?.approve();
	else if (t?.closest("#share-cancel")) sending?.cancel();
	else if (t?.closest("#share-copy")) copyShareLink();
	else if (t?.closest("#share-download")) { const s = androidUi.get().share; if (s?.stage === "ended" && s.copy) void downloadSaved(s.copy); }
	else if (t?.closest("#share-close")) uiShare(null);
	else if (t?.closest("#receive-cancel")) receiving?.cancel();
	else if (t?.closest("#receive-download")) answerReceiveRunning("download");
	else if (t?.closest("#receive-nosave")) answerReceiveRunning("nosave");
	else if (t?.closest("#receive-cancel-ask")) answerReceiveRunning(null);
});
setRes(initialRes());
let chosen = androidUi.get().res;
androidUi.subscribe(() => {
	const { res } = androidUi.get();
	if (res === chosen) return;
	chosen = res;
	onResChosen(res);
});

/**
 * Delete save (the welcome card's, or the gone card's): after its question, the saved phone removed under the phone's
 * lock; the card and the ring's Continue go. Another tab's lock, a removal that fails or a share that sends keeps it.
 */
async function deleteSavePressed() {
	const sends = shareRuns();
	if (!sends && !(await askDeleteSave())) return;
	const why = sends ? SHARE_RUNS : await withSavedLock(() => deleteSaved(), holds).then((r) => (r === "other-tab" ? OTHER_TAB_SAVED : ""), (e: unknown) => deleteFailed(firstLine(e)));
	if (why) {
		status("saved phone", `not deleted: ${why}`);
		const old = androidUi.get().oldSave;
		return old ? uiOldSave({ ...old, note: why }) : uiWelcome({ note: why });
	}
	offered = null;
	status("saved phone", `deleted at ${secs()} s`);
	uiWelcome(null);
	uiOldSave(null);
	uiSavedPhone(null);
	uiUnreadable(null);
}

/** Goes to another release's page (`path`, on this site), whose load does `next` at once; without session storage it just goes there, where its card waits. */
function toRelease(next: "continue" | "start", path: string) {
	status("saved phone", `to ${path} (${next})`);
	const go = () => location.assign(releaseHref(path, location.search));
	try {
		if (reloadFor(next, sessionStorage, localStorage, go)) return;
	} catch { /* no storage: the plain visit */ }
	go();
}
/** The update card's Continue on the save's release: that release's page continues it at once. */
function continueOld() {
	const c = androidUi.get().oldSave?.choice;
	if (c?.kind === "update") toRelease("continue", c.old.path);
}
/** The update card's Start a new phone on the latest release: here when this page is it (the save stays), else on its page. */
function startLatest() {
	const old = androidUi.get().oldSave;
	if (old?.choice.kind !== "update") return;
	if (old.here) choose("new");
	else toRelease("start", old.choice.latest.path);
}

/**
 * Visits until one stands at Start (a switch of the screen size starts the visit again at the new size), and what Start
 * does there; `auto` is pressed by itself there ("new" unless a file loaded meanwhile, "continue" while a save is offered).
 * A share link's receive that starts during the visit stops it (ShareCame, to startPhone).
 */
async function settle(s: Served, auto: StartChoice | null): Promise<{ visit: Visit; choice: StartChoice }> {
	for (;;) {
		const res = androidUi.get().res;
		const ac = (current = new AbortController());
		let v: Visit;
		try {
			v = await visitFor(s, res, ac.signal);
		} catch (e) {
			if (ac.signal.reason instanceof ResSwitched) continue;
			if (ac.signal.reason instanceof ShareCame) throw ac.signal.reason;
			throw e;
		}
		setCircle({ kind: "ready" });
		mark("ready");
		// A file loaded meanwhile is continued (its Continue is already chosen), not a new phone.
		if (auto === "new" && !offered) return { visit: v, choice: "new" };
		if (auto === "continue" && offered) return { visit: v, choice: "continue" };
		const switched = new Promise<"res">((resolve) => { resWake = () => resolve("res"); });
		if (androidUi.get().res !== res) continue;
		const picked = await Promise.race([startChoice, switched]);
		if (picked !== "res") return { visit: v, choice: picked };
	}
}

/**
 * A GPU check (checkGpu's against the set's gpu.json, or checkGpuAgainst's against the saved phone's facts: `what` it
 * checks against), given at most 15 s: facts.gpuCheck and the status line `gpucheck`; null when it ran out of time or
 * had nothing to check against (gpuOk: the visit goes on).
 */
async function gpuCheckOf(check: Promise<GpuCheck | null>, what: string): Promise<GpuCheck | null> {
	const timedOut = Symbol("timeout");
	const raced = await Promise.race([check, new Promise<typeof timedOut>((r) => setTimeout(() => r(timedOut), 15000))]);
	const gpu = raced === timedOut ? null : raced;
	facts.gpuCheck = gpu;
	status("gpucheck", raced === timedOut ? "not checked: the check took over 15 s" : gpu === null ? "not checked: no saved GPU file" : gpuOk(gpu) ? `fits ${what} (${gpu.build ?? gpu.renderer})` : `cannot run ${what}: ${gpu.error ?? gpu.diffs?.join("; ") ?? "its capsets differ"} (${gpu.renderer})`);
	return gpu;
}

/**
 * The saved phone `m` of another build than this page's: which kept release runs it (saveChoice against the site's
 * releases list), or null when the list cannot be read (no card then: the save stays, and the status line says why).
 */
async function choiceOf(m: SaveManifest, s: Served): Promise<SaveChoice | null> {
	try {
		const c = saveChoice(m, s, await releases());
		status("saved phone", c.kind === "update" ? `of ${c.old.id}'s build: the update card offers it there (latest ${c.latest.id})` : c.kind === "gone" ? `of ${c.old}, which no kept release runs` : "of this page's build");
		return c;
	} catch (e) {
		status("saved phone", `of another build; the releases list was not read: ${firstLine(e)}`);
		return null;
	}
}

async function main() {
	// The Delete, Restart and CPU or screen change buttons reload the page with this one-shot flag; the load acts on it
	// before anything else (a delete), or at Start (autoStart).
	const next = (() => { try { return takeNext(sessionStorage); } catch { return null; } })();
	if (next === "delete" || next === "delete-download") {
		// The circle's Delete removes the saved phone too; Advanced's Delete download keeps it.
		const all = next === "delete";
		const again = () => { try { sessionStorage.setItem(NEXT_KEY, next); } catch { /* the retry then loads normally */ } };
		// Delete runs before the phone and support checks: it needs only the one-tab lock, and no request goes to the Worker.
		let releaseLock: () => void;
		try {
			releaseLock = await takeLock();
		} catch (e) {
			status("stage", `not started: ${firstLine(e)}`);
			again();
			return setCircle({ kind: "failed", text: DELETE_OTHER_TAB });
		}
		const removal = await withSavedLock(() => deleteStored(localStorage, { saved: all }), holds)
			.then((r) => (r === "other-tab" ? { ok: false as const, why: OTHER_TAB_SAVED } : { ok: true as const }), (e) => ({ ok: false as const, why: firstLine(e) }));
		const out = deletePathOutcome("held", removal);
		// A saved phone that stays (Delete download): the circle says so.
		const kept = !all && out.kind === "deleted" ? await withSavedLock(() => readSaved(), holds) : null;
		const stays = kept !== null && kept !== "other-tab";
		releaseLock();
		// No saved phone left: nothing stays, so the picks go too (the circle says so).
		if (!all && out.kind === "deleted" && kept === null) forgetChoices(localStorage);
		if (stays && isSaved(kept)) {
			// The deleted page offers no Continue (Download again reloads), so `mine` and `slower` are the next load's.
			const m = kept.manifest;
			uiSavedPhone({ made: m.made, bytes: m.bytes, cpus: m.cpus, width: m.display.width, height: m.display.height, mine: false, slower: null });
			facts.saved = { made: m.made, bytes: m.bytes, release: m.release, offered: false };
		}
		if (out.kind === "deleted") {
			setKept(null);
			status("stage", all ? "deleted what wasmdroid kept in this browser" : `deleted the download${stays ? "; the saved phone stays" : ""}`);
			return setCircle({ kind: "deleted", ...(stays ? { saved: true } : {}) });
		}
		again();
		status("stage", `delete failed: ${out.kind === "failed" ? out.why : "other tab"}`);
		return setCircle({ kind: "failed", text: out.kind === "failed" ? deleteFailed(out.why) : DELETE_OTHER_TAB });
	}
	// A phone or tablet that is not Android is refused before any request to the site's Worker (the test site's ?iphone=1 lets it through).
	if (phoneRefused(isMobile(), navigator.userAgent, phoneDoor(TEST_SITE, q))) {
		status("stage", "not started: a phone or tablet that is not Android");
		return setCircle({ kind: "phone" });
	}
	// An app's built-in browser is not cross-origin isolated: say to open the link in Chrome (not a site fault, so no report).
	if (inAppBrowser(navigator.userAgent) && !crossOriginIsolated) {
		status("stage", "not started: an in-app browser");
		return setCircle({ kind: "inapp" });
	}
	const unsupported = (why: string) => {
		status("stage", `not started: ${why}`);
		report(`not supported: ${why}`);
		setCircle({ kind: "unsupported", why });
	};
	const support = await checkSupport();
	if (!support.ok) return unsupported(support.problems.join("; "));
	const webgl2 = probeWebGl2();
	const first = startOf(null, webgl2, served, unserved, PAGE);
	facts.start = first.kind;
	if (first.kind === "no-webgl2") return unsupported("it gives pages no WebGL2 (is hardware acceleration on?)");
	if (first.kind === "unserved") {
		report(first.text);
		return cannotRun(first.kind, first.text);
	}
	const s = served!;
	// A visit that restores a set checks the GPU against the one the set was saved on, while the human check runs; a
	// fresh boot saves nothing to compare, so it skips the check. A load with a share link asks nothing of the set:
	// the shared phone's own check decides.
	const shareAtLoad = !!shareSecret;
	reportSet = siteStart(q, androidUi.get().res).restore ?? undefined;
	const gpuCheck = reportSet && !shareAtLoad ? siteGpu().then((g) => (g ? checkGpuAgainst(glUrl!, g) : null)).catch(() => null) : null;
	facts.served = { kernel: s.kernel.buildId, image: s.distro.imageId ?? s.distro.imageSha256 };
	status("android", `kernel #${s.kernel.buildId}, image ${s.distro.imageId ?? `sha256 ${s.distro.imageSha256.slice(0, 12)}…`}`);
	// A restore's count is known only once its manifest is read.
	const blocker = webCpuBlocker({ worker: true });
	if (blocker) return unsupported(`${bootCpus.cpus} CPUs: ${blocker}`);
	// One tab owns the Android data disk and the stored files: before any request to the Worker, so a second tab
	// stops here and writes nothing.
	let releaseLock: () => void;
	try {
		releaseLock = await takeLock();
	} catch (e) {
		status("stage", `not started: ${firstLine(e)}`);
		// A share link opened beside the tab that runs the phone: that tab may save it first; Retry keeps the link.
		if (shareSecret) return setCircle({ kind: "failed", text: RECEIVE_OTHER_TAB });
		const text = `${firstLine(e)}. Close the other tab, then retry.`;
		report(text);
		return setCircle({ kind: "failed", text });
	}
	// The last visit's start that never finished (a crashed tab): a notice with the report links, once; read only now that this tab owns the lock, so a second tab never sees
	// another tab's live mark.
	try {
		const last = staleStart(localStorage.getItem(START_MARK), Date.now());
		if (last) {
			startMark(false);
			uiLastStopped(reportLinks(reportFacts(`last visit stopped while Android was starting (stage ${last.stage}, at ${new Date(last.time).toISOString()})`), SITE.contact));
		}
	} catch { /* no storage: no notice */ }
	vstore = await openStore();
	// The browser's saved phone, read now that this tab holds the phone's lock. One of this page's build is offered on
	// the welcome card (unless the load starts a new phone by itself: autoStart; Next "continue" continues it at once),
	// its GPU check run beside the visit; one of another build is kept (Delete's question names it), and the update or
	// gone card says which kept release runs it (choiceOf).
	const found = await withSavedLock(() => readSaved(), holds);
	if (found === "other-tab") status("saved phone", OTHER_TAB_SAVED);
	if (isUnreadable(found)) unreadableFound(found);
	const saved = isSaved(found) ? found : null;
	const how = autoStart(next, q, !!saved && !saveBuildMismatch(saved.manifest, s));
	if (saved) {
		const m = saved.manifest, other = saveBuildMismatch(m, s), offers = !other && (how === "card" || how === "continue");
		uiSavedPhone({ made: m.made, bytes: m.bytes, cpus: m.cpus, width: m.display.width, height: m.display.height, mine: !other, slower: coresNote(m.cpus, cpuWish.cores) });
		const savedRecord: Record<string, unknown> = { made: m.made, bytes: m.bytes, release: m.release, offered: offers, ...(other ? { other: other.message } : {}) };
		facts.saved = savedRecord;
		if (offers) {
			offered = saved;
			offeredGpu = checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null);
			uiWelcome({ note: null });
		} else if (other && how !== "new") {
			// The site's releases list is read beside the human check, not before it: the card comes when the list does.
			void choiceOf(m, s).then((c) => {
				if (!c || c.kind === "continue" || facts.saved !== savedRecord || androidUi.get().phase !== "landing") return;
				Object.assign(savedRecord, { choice: c.kind, old: c.kind === "update" ? c.old.id : c.old, ...(c.kind === "update" ? { latest: c.latest.id } : {}) });
				const card = { choice: c, here: c.kind === "update" && c.latest.id === RELEASE, note: null };
				// While a share is received the card waits with the others (heldCards).
				if (heldCards) heldCards.oldSave = card;
				else uiOldSave(card);
			});
		}
	}
	// From here a saved phone's file may load, and its Continue waits for Start as the welcome card's does.
	loadOpen = true;
	uiLoad({ canLoad: true });
	if (!shareAtLoad) probe1440();
	// The human check, then the session; a dev server fetches directly.
	if (!DEV) {
		setCircle({ kind: "checking" });
		captcha = sessionTokens(LOCAL_RUN, () => captchaIn($("ts"), SITE.turnstileKey));
		let answer: Answer;
		try {
			answer = await startSession(await captcha.token());
		} catch (e) {
			status("stage", `the human check failed: ${firstLine(e)}`);
			report(`the human check failed: ${firstLine(e)}`);
			return stopsLanding({ kind: "captcha-failed" });
		}
		if (answer === "resting") return stopsLanding({ kind: "resting", until: restingUntil(new Date()) });
		if (answer === "network" || answer === "failed") {
			const text = answer === "network" ? "Could not reach wasmdroid. Check your connection, then retry." : "wasmdroid's server answered with an error. Try again in a few minutes.";
			report(text);
			return stopsLanding({ kind: "failed", text });
		}
		if (answer !== "ok") {
			report(`the human check answered ${answer}`);
			return stopsLanding({ kind: "captcha-failed" });
		}
		expiresAt = Date.now() + SESSION.lifeMs;
		for (const ev of ["focus", "online"]) addEventListener(ev, checkSession);
		document.addEventListener("visibilitychange", () => { if (!document.hidden) checkSession(); });
		setInterval(checkSession, Math.min(60000, Math.max(1000, SESSION.marginMs / 2)));
	}
	sessionOk();
	// A share link's phone is received first, with no visit (startPhone awaits its end), so nothing presses Start by
	// itself then.
	const receives = startReceive();
	// A new phone at once ("start", or ?start=1 / Restart without a save; a dev server unless ?start=0); with a saved
	// phone to offer, the welcome card waits for the visitor, unless Next "continue" pressed Continue already.
	const auto: StartChoice | null = receives ? null : how === "new" || (how === "none" && DEV && q.get("start") !== "0") ? "new" : how === "continue" ? "continue" : null;
	if (gpuCheck) {
		const gpu = await gpuCheckOf(gpuCheck, "the set");
		// A saved phone whose own GPU facts this device covers still continues (a new phone falls back to a fresh boot);
		// with a share to receive, the shared phone's own check decides.
		if (!gpuOk(gpu) && !receives && !(offered && offeredGpu && gpuOk(await gpuCheckOf(offeredGpu, "the saved phone")))) {
			report("gpu check");
			return stopsLanding({ kind: "gpu", ...(isBrave(navigator as { brave?: unknown }, gpu?.renderer) ? { brave: true } : {}) });
		}
	}
	// Start (startPhone); a refused download of the visit stops the landing.
	try {
		await startPhone({
			receipt: () => shareEnd,
			settle: (a) => settle(s, a),
			continues: async () => (offered ? continueTo(s, offered, releaseLock) : false),
			rearm: armStart,
			fresh: (v) => newPhone(s, v, releaseLock),
		}, auto);
	} catch (e) {
		if (e instanceof Refused) {
			closeLoad();
			return refuse(e);
		}
		throw e;
	}
}

/** Load from file is offered no more: the visit has stopped before Start (a refused or failed check, the daily limit). */
function closeLoad() {
	loadOpen = false;
	uiLoad({ canLoad: false });
}
/** The visit stops at the circle `c`, and no file loads after it. */
function stopsLanding(c: Parameters<typeof setCircle>[0]) {
	closeLoad();
	setCircle(c);
}

/** The browser holds a saved phone this page cannot read (`u`): its card, facts.saved, and the line why. */
function unreadableFound(u: Unreadable) {
	facts.saved = { unreadable: u.unreadable, ...(u.release ? { release: u.release } : {}), ...(u.made ? { made: u.made } : {}), ...(u.bytes !== undefined ? { bytes: u.bytes } : {}) };
	status("saved phone", `this page cannot read it (${u.unreadable}); a save or a loaded file asks before replacing it`);
	uiUnreadable({ release: u.release ?? null, made: u.made ?? null });
}

/** When the browser's saved phone (readSaved's) was made, for the replace question; null when there is none to name. */
function savedWhenOf(saved: Saved | Unreadable): string | null {
	const made = isSaved(saved) ? saved.manifest.made : saved.made;
	return made ? savedWhen(new Date(made), new Date()) : null;
}

/** The network's first status (probeWisp), at the first Start. */
let netProbed = false;
/** Start: the circle goes and the phone's screen, of size `res` (with a saved phone's own density, `dpi`), takes the stage; the start's mark is set. */
function enterPhone(res: Res, dpi?: number) {
	setCircle({ kind: "starting" });
	uiLastStopped(null);
	startMark(true);
	setPhase("phone");
	setRan(res);
	useScreen(res);
	if (dpi) DPI = dpi;
	if (netProbed) return;
	netProbed = true;
	if (net) probeWisp(wispServers[0]!, relayLabel(relay.use, wispServers[0]!));
	else netStatus();
}

/** A new phone (Start, or Start a new phone): the visit's set restored, or LineageOS booted fresh; the saved phone stays as it is. */
async function newPhone(s: Served, visit: Visit, releaseLock: () => void) {
	enterPhone(visit.res);
	let vm: WorkerKernel, plan = visit.plan, tries = 1;
	// A restore that failed (`tries` times), or a link that was refused, boots LineageOS fresh instead, with the
	// reason on the status line `snapshot`.
	const fallBack = async (why: NotRestored): Promise<WorkerKernel> => {
		// A set's look line named a snapshot that is not restored.
		status("look", null);
		mark("fallback");
		const twice = tries > 1 ? " after two tries" : "";
		facts.restore = { outcome: "fallback", kind: why.kind, why: why.message, ...(tries > 1 ? { tries } : {}) };
		status("snapshot", withLimitHint(`not restored${twice}: ${why.message}; booting LineageOS fresh instead (the status line home screen shows when it is up)`));
		log(`[host] android: the snapshot was not restored (${why.kind}): ${why.message}; booting fresh`);
		try {
			return await boot(s, "the snapshot could not be restored here (the status line snapshot says why)");
		} catch (e) {
			throw new Error(`the snapshot was not restored${twice} (${why.message}), and the fresh boot failed too: ${firstLine(e)}`, { cause: e });
		}
	};
	if (!plan) vm = visit.fallback ? await fallBack(visit.fallback) : await boot(s);
	else {
		const p = plan;
		// A failure that may pass a second time (retriesOf) is tried once more, from nothing the first try left
		// (restoreFrom): RETRY_PAUSE_MS later if the first try started a kernel worker, else at once.
		const r = await restoreTwice((again) => restoreFrom(s, p, again), {
			started: () => started, pauseMs: RETRY_PAUSE_MS,
			again: (why, pause) => {
				// The first try's end. A mark keeps its first time, so the stages both tries pass keep the first try's.
				mark("retry");
				const again = `not restored: ${why.message}; trying the restore once more`;
				status("snapshot", pause ? `${again} in ${pause / 1000} s` : again);
				log(`[host] android: the snapshot was not restored (${why.kind}): ${why.message}; trying the restore once more${pause ? ` in ${pause} ms` : ""}`);
				return again;
			},
		});
		tries = r.tries;
		if ("vm" in r) vm = r.vm;
		else {
			// Every failure boots fresh, with its reason. The failed restore's renderer is gone already: createKernel
			// drops it (dropGl) on any failure after it made one, and none is made before.
			plan = undefined;
			vm = await fallBack(r.why);
		}
	}
	// A new phone (a fresh boot, or a set's restore): its saves carry a new id.
	phoneRuns(vm, s, plan ? { m: plan.m, night: visit.saved, tries } : undefined, crypto.randomUUID(), releaseLock);
}

/** The screen size a saved phone runs at (its own), refused when this page does not run it. */
function savedRes(m: SaveManifest): Res {
	const r = resOfDisplay(m.display);
	if (!r) throw new NotRestored("manifest", `the saved phone's screen is ${m.display.width}x${m.display.height}, which this page does not run`);
	return r;
}

/**
 * Continue my phone (the welcome card's, or the Start ring while the card offers the save): the saved phone's machine
 * as it was saved (its CPUs, savedCpus, and its screen, savedRes: the page's CPUs and screen show them, and a
 * change of either starts a new phone), continued (continueSaved), tried as a set's restore is (restoreTwice). It then
 * runs as that phone: its id and its GPU facts, which its next saves name. A failure keeps the saved phone as it is and
 * brings the landing back, the welcome card saying why (continue again, start a new phone or delete it); false then.
 */
async function continueTo(s: Served, saved: Saved, releaseLock: () => void): Promise<boolean> {
	const m = saved.manifest;
	mark("continue");
	let cpus: CpuCounts, res: Res;
	try {
		cpus = savedCpus(m, bootOffered, cpuWish.cores);
		res = savedRes(m);
		const memory = memoryRefusal(m, MEMORY_MIB);
		if (memory) throw memory;
	} catch (e) {
		notContinued(notRestored(e), 1);
		return false;
	}
	enterPhone(res, m.display.dpi);
	status("cpus", cpus.why);
	cpusShown(cpus);
	const r = await restoreTwice((again) => continueSaved(s, saved, again), {
		started: () => started, pauseMs: RETRY_PAUSE_MS,
		again: (why, pause) => {
			mark("continue_retry");
			const again = `not continued: ${why.message}; trying once more`;
			status("snapshot", pause ? `${again} in ${pause / 1000} s` : again);
			log(`[host] android: the saved phone was not continued (${why.kind}): ${why.message}; trying once more${pause ? ` in ${pause} ms` : ""}`);
			return again;
		},
	});
	if ("why" in r) {
		notContinued(r.why, r.tries);
		startMark(false);
		setPhase("landing");
		setRan(null);
		useScreen(androidUi.get().res);
		return false;
	}
	mark("continued");
	facts.continue = { outcome: "continued", ...(r.tries > 1 ? { tries: r.tries } : {}) };
	sessionGpu = m.gpuSaved;
	phoneRuns(r.vm, s, { m, night: schemeNight(m.scheme), tries: r.tries }, m.phoneId, releaseLock);
	return true;
}

/** A Continue that failed (`why`, after `tries`): the status line `snapshot` and the welcome card say why; the saved phone stays. */
function notContinued(why: NotRestored, tries: number) {
	facts.continue = { outcome: "failed", kind: why.kind, why: why.message, ...(tries > 1 ? { tries } : {}) };
	status("snapshot", `not continued${tries > 1 ? " after two tries" : ""}: ${why.message}; the saved phone stays in this browser`);
	log(`[host] android: the saved phone was not continued (${why.kind}): ${why.message}`);
	uiWelcome({ note: continueFailed(why.message) });
}

/** What a running phone was restored from: a set's snapshot or the saved phone (its manifest's gpu part), the look it holds, and the restore's tries. */
interface Restored { m: { gpu: GpuManifestPart }; night: Night["mode"] | null; tries: number }

/**
 * The phone runs (a new one, or the continued saved phone; `from`: what it was restored from, none for a fresh boot):
 * Android's night mode as its snapshot holds it, the one-tab lock released when the machine ends, the phone's id (`id`:
 * a new one for a new phone, the save's for a continued one), then running().
 */
function phoneRuns(vm: WorkerKernel, s: Served, from: Restored | undefined, id: string, releaseLock: () => void) {
	// A restored snapshot is in the look its manifest names (null: none named, or a fresh boot).
	night.android = from ? from.night : null;
	// The machine ended (a save stops it): its data disk is free for another tab once no save still writes the browser's
	// saved phone and no share still sends it (savedIdle: the saved-phone tasks).
	void vm.exited.then(() => savedIdle()).then(() => {
		releaseLock();
		log("[host] android: the machine has ended; another tab may run Android now");
	});
	phoneId = id;
	running(vm, s, from);
}

/**
 * After the restore's wake and screen check: the pieces of the image after its front come in one at a time, each once
 * the disk is idle, stored (the same store, SHA-256 check and cookie renewal as the visit's files) and given to the
 * running disk. Any failure (the daily limit, a full disk, a refused piece) leaves the phone reading the rest on
 * demand; there is no retry.
 */
async function fetchPieces(vm: WorkerKernel) {
	if (frontRefused || !piecesToFetch.length) return;
	const stop = new AbortController();
	void vm.exited.then(() => stop.abort());
	const visit = facts.visit as { pieces: { total: number; stored: number; fetched: number; stopped?: string } };
	mark("pieces_start");
	const r = await runPieces(piecesToFetch, {
		waitIdle: () => waitIdle(() => vm.stats().block.async),
		download: async (it) => {
			const had = await vstore.has(it);
			await downloadItems([it], vstore, (i, s) => getItem(i, s, "no-store"), judgeOf, () => {}, stop.signal);
			if (!had) visit.pieces.fetched++;
		},
		extend: async (it) => {
			const opfs = vstore.opfsPath(it);
			return !!opfs && (await vm.extendFront(opfs, it.range!.start, it.bytes));
		},
	});
	if (r.stopped) visit.pieces.stopped = r.stopped;
	if (r.stopped) log(`[host] android: the image's pieces stopped after ${r.stored} (${r.stopped}); the phone reads the rest on demand`);
	else mark("pieces_stored");
}

/**
 * The machine runs: the screen, the inputs, the status lines; a restore's wake and screen check (`from`: what it
 * restored, a set's snapshot or the saved phone; its `tries` 2 after a second try); a fresh boot's Save button.
 */
function running(vm: WorkerKernel, s: Served, from: Restored | undefined) {
	// A received phone's panel needs it for its Screen switch.
	probe1440();
	const booted = !from;
	mark("running");
	setCircle({ kind: "running" });
	status("stage", `${booted ? "booting" : "restored"}, running (${vm.stats().cpus} CPUs, ${vm.transport}) at ${secs()} s`);
	(globalThis as { vm?: KernelHandle }).vm = vm;
	presentVm = vm;
	applyPresentMode(vm);
	prefetchFor(vm, s);
	facts.display = "scanout";
	// APK installs, the files portal, the terminal's shell and the night mode need the exec path, which the guest serves
	// once Android's boot completed (at once after a restore).
	if (booted) onBoot.push(() => apk.ready(vm), () => files.ready(vm), () => term.ready(vm), () => tweak(vm));
	else {
		apk.ready(vm);
		files.ready(vm);
		term.ready(vm);
	}
	void vm.exited.then((r) => {
		status("stage", `exited: ${r.reason} (code ${r.code})`);
		// The panel's state line says Ended; Back, Home, Apps, Install APK and Terminal dim, as after a Save; the
		// terminal's session ended with the machine.
		setRunningSince(null);
		uiEnded();
		term.machineEnded();
	});
	paint(vm);
	inputs(vm);
	// The host renderer (WebGL2's implementation, once loaded), the capset profile, and the guest's GLES line at the
	// home screen (at once after a restore).
	const gpu: AndroidGpuFacts = { renderer: "", guestGles: "", profile: vm.gl?.gpu?.snapshots ? 1 : 0 };
	facts.gpu = gpu;
	void vm.gl?.loaded.then(() => { gpu.renderer = vm.gl?.status.webgl ?? ""; }, () => {});
	status("gpu", gpuStatus(vm, gpu));
	if (!booted || marks.home_screen_line !== undefined) void readGles(vm, gpu);
	else onHome.push(() => void readGles(vm, gpu));
	if (from) {
		const start = screenSample(vm);
		// A Save waits from now on, until the wake's tweaks have ended (or the wake ends without them).
		tweaks.begin(WAKE_WAIT_CAP_MS);
		void wakeRestored(vm, from).finally(() => tweaks.end()).then(() => checkScreen(vm, start)).then(() => fetchPieces(vm))
			.catch((e) => log(`[host] android: the start-up chain failed: ${(e as Error)?.message ?? e}`));
	}
	// A snapshot session saves from its home screen on: a restored phone is there already, and the look its manifest
	// names counts as in place (a restored guest prints no look-service line).
	if (gpu.profile) {
		if (!booted) {
			facts.lookAtRestore = night.look ? { ...night.look } : null;
			if (!night.look && night.android) night.look = { look: night.android === "yes" ? "dark" : "light", applied: true };
		}
		const home = new Promise<void>((resolve) => (!booted || marks.home_screen_line !== undefined ? resolve() : onHome.push(resolve)));
		saveButton(vm, s, gpu, home);
		phoneSaves(vm, s, gpu, home, !booted);
	}
	let losses = 0;
	setInterval(() => {
		const st = vm.stats();
		status("disk", `${st.block.reads} reads (${MiB(st.block.bytesRead)} MiB), ${st.block.writes} writes (${MiB(st.block.bytesWritten)} MiB)`);
		status("uptime", `${(st.uptimeMs / 1000).toFixed(0)} s`);
		status("gpu", gpuStatus(vm, gpu));
		// A lost WebGL2 context takes every GPU object of the guest's with it (GpuRenderer's #loseContext).
		const g = vm.gl?.stats.gpu;
		if (g && g.losses > losses) {
			losses = g.losses;
			mark("context_lost");
			facts.contextLost = { at: Math.round(performance.now()), losses: g.losses };
			status("context", `the WebGL2 context was lost at ${secs()} s (the browser dropped it): Android's GPU objects went with it, so its screen and apps fail until they restart; reload the page to start again`);
		}
		facts.block = st.block;
		if (st.net) {
			netState.traffic = `guest: ${st.net.dns} DNS answers, ${st.net.tcpOpened} TCP connections`;
			facts.net = st.net;
			netStatus();
		}
	}, 2000);
	// Whether Android sees the network as up: from 8 s after a restore, after a boot once it is completed (the exec
	// path serves from then on), until validated (androidNet).
	if (net) {
		const check = () => void androidNet(vm);
		if (!booted) setTimeout(check, 8000);
		else bootCompleted = check;
	}
}

/**
 * After a restore (a set's, or the saved phone's continue: `from`), the quiet's undo, as after a refused save:
 * SurfaceFlinger composites once, so a still screen presents a new picture (marks.woke); then the wake's tweaks
 * (tweak: the look service on its 20 s check and, after it, Android's night mode for the visitor, applyNight: none when
 * the snapshot's manifest names their look; the scales); and, with a network, the network's renewal
 * (wakeAfterRestore: NETWORK_RENEW, marks.network_renewed), whether the wake ran or not. The wake is tried three times;
 * a renewal that fails or does not answer is not tried again (facts.networkError): the status line `network` says
 * whether Android validates. A restore on its second try (`tries` 2) says so, and facts.restore records `tries`.
 */
async function wakeRestored(vm: WorkerKernel, from: Restored) {
	const { tries } = from;
	const restored = `restored${tries > 1 ? " on its second try" : ""} at ${secs()} s (saved on ${from.m.gpu.renderer || "an unnamed WebGL2"}); the page draws the GPU's scanout`;
	facts.restore = { outcome: "restored", ...(tries > 1 ? { tries } : {}) };
	status("snapshot", `${restored}; waking it`);
	let woke = restored;
	const r = await wakeAfterRestore(vm, !!net, (why) => {
		if (why) {
			facts.wakeError = why;
			woke = `${restored}, but its wake failed, so a still screen shows no new picture: ${why}`;
		} else {
			mark("woke");
			woke = `${restored}, woken at ${secs()} s`;
		}
		status("snapshot", net ? `${woke}; renewing the network` : woke);
		tweak(vm);
	});
	if (!net) return;
	if (r.network) {
		facts.networkError = r.network;
		status("snapshot", `${woke}; ${r.network}; the status line network says whether Android validates it`);
	} else {
		mark("network_renewed");
		status("snapshot", `${woke}; network renewed at ${secs()} s`);
	}
}

/**
 * The check after a restore resumes (screenCheck), SCREEN_CHECK_MS of a visible page after its wake: on a failure the
 * status line `snapshot` adds why to what it said, and a link boots LineageOS fresh.
 */
async function checkScreen(vm: WorkerKernel, start: ScreenSample) {
	await visibleFor(SCREEN_CHECK_MS, () => document.hidden);
	const end = screenSample(vm);
	const why = screenCheck(start, end);
	facts.screenCheck = { pass: !why, why, start, end };
	mark("screen_checked");
	if (!why) return;
	status("snapshot", screenFailStatus(state.snapshot ?? "restored", `${why} (${secs()} s)`));
	log(`[host] android: the restored screen failed its check: ${why}`);
	uiFresh(why, freshHref(PAGE));
}

/** The files of a save, downloaded (with links to them on the page, should the browser hold the later downloads back). */
function offerFiles(files: Array<{ name: string; blob: Blob }>) {
	const links = files.map((f) => ({ name: f.name, url: URL.createObjectURL(f.blob), mib: f.blob.size / 1048576 }));
	uiSaved(links);
	for (const [i, f] of links.entries()) {
		setTimeout(() => {
			const a = document.createElement("a");
			a.href = f.url;
			a.download = f.name;
			a.click();
		}, i * 500);
	}
}

/** What both saves name besides the machine: the page's kernel, image and renderer, the screen, the time to the home screen, the look; their stages go on the status line `save`. */
const saveContext = (s: Served): GpuSaveContext => ({
	kernel: { file: "unkernel.wasm", size: s.kernel.size, sha256: s.kernel.sha256 },
	distro: { file: "android.erofs", size: s.distro.size, sha256: s.distro.imageSha256 },
	gl: s.gl, screen: { width: W, height: H, dpi: DPI }, homeMs: marks.home_screen_line ?? 0, look: () => night.look,
	wakeLook: () => (nightVm ? lookWake(nightVm) : Promise.resolve()),
	stage: (w) => status("save", `${w} (${secs()} s)`),
});

/** A snapshot session's Save snapshot button (Advanced): from the home screen (`home`) on, saveGpuSnapshot() and the downloads; the session ends. */
function saveButton(vm: WorkerKernel, s: Served, gpu: AndroidGpuFacts, home: Promise<void>) {
	const button = $<HTMLButtonElement>("save");
	button.hidden = false;
	button.disabled = true;
	let ended = false, atHome = false, shown: string | null = null;
	void vm.exited.then(() => {
		ended = true;
		button.disabled = true;
	});
	// From the home screen on, once the image's look service has the look of Android's night mode in place
	// (NightMode.saveWaits): the snapshot then holds the look its manifest names. The status line changes with that.
	const ready = () => {
		if (ended || !atHome || touch.saving) return;
		const waits = night.saveWaits();
		button.disabled = !!waits;
		if (waits === shown) return;
		shown = waits;
		status("save", waits ? `waits: ${waits} (the status line look applied says when it is)` : "ready: Save snapshot saves this machine as three files and ends the session");
	};
	lookChanged = ready;
	void home.then(() => {
		atHome = true;
		ready();
	});
	button.onclick = async () => {
		// A finger held on the screen would be in the snapshot (InputSnapshot), and its release would reach the restored
		// Android as a tap: no save then, and no new press while one runs (Save my phone's too). A wheel step's swipe ends here.
		touch.end();
		const why = saveBlocker({ home: true, fingerDown: touch.fingerDown, saving: touch.saving || phoneSaving, transfer: files.transferring() ?? files.indexing() });
		if (why) {
			facts.save = { outcome: "refused", error: why };
			status("save", `refused: ${why}; the session goes on (${secs()} s)`);
			return;
		}
		touch.saving = true;
		button.disabled = true;
		const f: GpuSaveFacts = {};
		const save: Record<string, unknown> = (facts.save = { outcome: "saving", facts: f });
		mark("save_click");
		try {
			// The wake's tweaks end first (a snapshot never catches one halfway). The save reads the look from the guest
			// for its manifest: a scheme change waits for its end, and every night mode command asked for ends first.
			await waitForTweaks();
			await night.hold();
			// The terminal's shell ends before the snapshot, which ends the session (its note: Off's); from the hook's start the
			// terminal has no machine (machineEnded, while END_SH runs), so neither the tile nor New shell starts one.
			const beforeSnapshot = () => {
				const done = term.end("off");
				term.machineEnded();
				return done;
			};
			const r = await saveGpuSnapshot(vm, gpu, { ...saveContext(s), beforeSnapshot }, f);
			mark("saved");
			const manifest = new Blob([`${JSON.stringify(r.manifest, null, "\t")}\n`], { type: "application/json" });
			Object.assign(save, { outcome: "saved", manifest: r.manifest });
			status("save", `saved in ${((f.totalMs ?? 0) / 1000).toFixed(1)} s: home.kwsnap.gz ${MiB(r.snapshot.size)} MiB (${MiB(r.manifest.snapshot.rawSize)} MiB raw), data.kwsparse.gz ${MiB(r.data.size)} MiB, manifest.json (${r.manifest.scheme ? `the ${r.manifest.scheme} look` : `no look: ${f.scheme}`}); this session has ended (stopped at the snapshot), downloading the three files`);
			offerFiles([{ name: "home.kwsnap.gz", blob: r.snapshot }, { name: "data.kwsparse.gz", blob: r.data }, { name: "manifest.json", blob: manifest }]);
			uiEnded();
		} catch (e) {
			// The status line in plain words where there are some; the console and facts.save keep the reason as it was.
			const why = (e as Error)?.message ?? String(e);
			Object.assign(save, { outcome: "refused", error: why });
			log(`[host] android: the save was refused: ${why}`);
			status("save", `refused: ${saveRefusalText(why)}; ${ended ? "the session has ended" : "the session goes on"} (${secs()} s)`);
			touch.saving = false;
			// The phone runs on: New shell starts a shell again.
			if (!ended) term.ready(vm);
			const late = night.release();
			// The refusal stays on the status line until the save's state changes.
			button.disabled = ended || !!night.saveWaits();
			if (late && !ended) void applyNight(vm);
		}
	};
}

/** Save my phone's presses in this session (marks phone_save_N and phone_saved_N; facts.phoneSaves). */
let phoneSaveCount = 0;
/** Persistent storage is asked for once, at the first save. */
let persistAsked = false;
const sec = (ms: number | undefined) => ((ms ?? 0) / 1000).toFixed(1);

/** A press of a save: Save my phone, the Download tile (then its download), the room line's copy (a file only), Share (then the share). */
type SaveKind = "save" | "download" | "copy" | "share";
/** The running phone's save (phoneSaves), resolving to its outcome ("saved" when saved); null while no phone can save. */
let phoneSave: ((kind: SaveKind) => Promise<string>) | null = null;

/**
 * `blob` downloaded as `name` (a Blob URL clicked as an <a download>, revoked a minute later unless `keep`: the caller
 * revokes it); the status line `download` says so unless `line` is false. Gives the URL.
 */
function downloadBlob(blob: Blob, name: string, keep = false, line = true): string {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = name;
	a.click();
	if (!keep) setTimeout(() => URL.revokeObjectURL(url), 60000);
	record("downloads", { name, bytes: blob.size, at: Math.round(performance.now()) });
	// The files portal's downloads give no line: the COPY_PRIVATE toast is about a saved phone.
	if (line) status("download", `downloading ${name}, ${sizeText(blob.size)} (${secs()} s)`);
	return url;
}

/**
 * The room line's copy as a link too (SaveCards.tsx: #copy-file), until the next save: a download that starts seconds
 * after its press may be held back by the browser, and the copy is nowhere else.
 */
function keepCopy(link: { name: string; url: string; bytes: number } | null) {
	const was = androidUi.get().copyFile;
	if (was && was.url !== link?.url) URL.revokeObjectURL(was.url);
	uiCopyFile(link);
}

/** The browser's saved phone (in `slot`) as one .wasmdroid file, downloaded; its parts are the stored files, not read into memory. */
async function downloadOf(saved: Saved) {
	downloadBlob(await fileOfSave(saved.manifest, (name) => savedFile(saved.slot, name)), fileName(saved.manifest));
}

/**
 * Download a copy (the saved card's: only the save `made` then, which the card shows), and Delete's Download a copy
 * first (any build): the browser's saved phone, read under the phone's lock, downloaded as one file. Why there is none
 * goes on the status line `download`.
 */
async function downloadSaved(made?: string) {
	const why = await withSavedLock(async () => {
		const saved = await readSaved();
		if (!saved) return NO_SAVED_PHONE;
		if (!isSaved(saved)) return SAVED_UNREADABLE;
		if (made !== undefined && saved.manifest.made !== made) return SAVED_CHANGED;
		await downloadOf(saved);
		return "";
	}, holds).then((r) => (r === "other-tab" ? OTHER_TAB_SAVED : r), (e: unknown) => firstLine(e));
	if (why) {
		log(`[host] android: the saved phone was not downloaded: ${why}`);
		status("download", `not downloaded: ${why} (${secs()} s)`);
	}
}

/**
 * The running phone's saves: Save my phone (#row-save), the Download tile (#row-download), Share (#row-share) and the
 * room line's Download a copy (phoneSave "copy"). savePhone() saves the phone while it runs on: into this browser, or
 * for "copy" into Blobs (blobSave), which only the download gets. A press is refused (saveBlocker, nothing written)
 * while a save runs, while a share sends, before the home screen (`home`), while an APK install runs, while the look of
 * Android's night mode is not in place, or with a finger down. A save into the browser over another phone's saved phone
 * asks first (replaceNeeded, askReplace); the same phone re-saves without a question. No input reaches Android from the
 * press until the phone goes on. Its end: the card after the save (its size and time), or for want of room the room
 * line; the Download tile then downloads that save, a copy downloads its file, and Share sends that save (sendSaved).
 * A save names the GPU facts the guest saw (phoneGpuFacts: a continued save's, a `restored`
 * set's gpu.json, or this fresh boot's renderer's), read at the first save, and again after a read that gave none.
 */
function phoneSaves(vm: WorkerKernel, s: Served, gpu: AndroidGpuFacts, home: Promise<void>, restored: boolean) {
	let gpuFacts: Promise<SavedGpu | null> | undefined;
	const bootGpu = async () => (vm.gl?.gpu ? savedGpuOf(await vm.gl.gpu.init) : null);
	const savedGpu = async () => {
		const g = await (gpuFacts ??= phoneGpuFacts({ continued: sessionGpu, restored, set: siteGpu, boot: bootGpu }).catch(() => null));
		if (g) return g;
		gpuFacts = undefined;
		throw new Error(`the page could not read the GPU facts a save names (${restored ? "the set's gpu.json" : "the renderer's capsets"}); try again`);
	};
	let atHome = false;
	void home.then(() => { atHome = true; });
	uiCanSave(true);
	const run = async (kind: SaveKind): Promise<string> => {
		// A wheel step's swipe ends here; a finger still down refuses the save.
		touch.end();
		const blocked = saveBlocker({ home: atHome, installing: apk.installing(), fingerDown: touch.fingerDown, saving: phoneSaving || touch.saving, sharing: shareRuns(), lookWaits: night.saveWaits(), transfer: files.transferring() ?? files.indexing() });
		if (blocked) {
			record("phoneSaves", { kind, outcome: "refused", error: blocked });
			status("save", `refused: ${blocked} (${secs()} s)`);
			return "refused";
		}
		const n = ++phoneSaveCount, f: GpuSaveFacts = {};
		keepCopy(null);
		const save: Record<string, unknown> = { n, kind, outcome: "saving", facts: f };
		record("phoneSaves", save);
		mark(`phone_save_${n}`);
		phoneSaving = touch.saving = true;
		uiSaving(true);
		// The room line stays through a copy (it offers the copy again should this one fail).
		if (kind !== "copy") uiSaveRoom(null);
		uiSavedCard(null);
		// Share's card from here, after the refusal above: a share that runs keeps its own card.
		const sf = kind === "share" ? shareFacts("send") : null;
		if (sf) {
			sharedState(sf, { stage: "saving" });
			uiShare({ stage: "saving" });
		}
		const goesOn = () => { touch.saving = false; };
		// The terminal's shell ends before the snapshot (after the look check): a share's note says so, else a save's.
		const beforeSnapshot = () => term.end(kind === "share" ? "share" : "save");
		const said = (m: SaveManifest) => `${sec(f.totalMs)} s (the phone waited ${sec(f.pausedMs)} s, then ran on): ${MiB(m.bytes)} MiB in ${m.pieces.length} pieces, the data disk and its head (${m.scheme ? `the ${m.scheme} look` : `no look: ${f.scheme}`})`;
		let download: (() => Promise<void>) | undefined;
		let share: (() => Promise<void | "other-tab">) | undefined;
		try {
			if (kind === "copy") {
				// The browser keeps too little: the save goes into Blobs and only the download gets it.
				const copy = blobSave();
				const gpuSaved = await savedGpu();
				// The wake's tweaks end first (a snapshot never catches one halfway), then the night chain.
				await waitForTweaks();
				await night.hold();
				const m = await savePhone(vm, gpu, { ...saveContext(s), release: RELEASE, phoneId, gpuSaved, into: async () => copy, goesOn, beforeSnapshot }, f);
				mark(`phone_saved_${n}`);
				Object.assign(save, { outcome: "copied", bytes: m.bytes, pieces: m.pieces.length });
				status("save", `a copy made in ${said(m)}`);
				uiSaveRoom(null);
				download = async () => {
					const file = await copy.file(), name = fileName(m);
					keepCopy({ name, url: downloadBlob(file, name, true), bytes: file.size });
				};
			} else {
				// The saved phone is read and written under the phone's lock (this tab's while its phone runs).
				const done = await withSavedLock(async () => {
					const saved = await readSaved();
					// Another phone's save, or one this page cannot read, is replaced only after the question.
					const replaces = isSaved(saved) ? replaceNeeded(saved.manifest, phoneId) : isUnreadable(saved);
					if (saved && replaces && !(await askReplace(savedWhenOf(saved)))) {
						save.outcome = "cancelled: the saved phone is kept";
						return;
					}
					const previousBytes = isSaved(saved) ? saved.manifest.bytes : saved?.bytes;
					if (!persistAsked) {
						persistAsked = true;
						void askPersist().then((on) => (facts.persist = on));
					}
					const gpuSaved = await savedGpu();
					// The wake's tweaks end first (a snapshot never catches one halfway). The save reads the look from the
					// guest for its manifest: a scheme change waits for its end.
					await waitForTweaks();
					await night.hold();
					const m = await savePhone(vm, gpu, {
						...saveContext(s), release: RELEASE, phoneId, gpuSaved, ...(previousBytes !== undefined ? { previousBytes } : {}), goesOn, beforeSnapshot,
					}, f);
					mark(`phone_saved_${n}`);
					Object.assign(save, { outcome: "saved", bytes: m.bytes, pieces: m.pieces.length });
					status("save", `saved in this browser in ${said(m)}`);
					uiSavedCard({ bytes: m.bytes, made: m.made });
					// The browser's saved phone is this one now (Restart's note and Delete name it).
					uiSavedPhone({ made: m.made, bytes: m.bytes, cpus: m.cpus, width: m.display.width, height: m.display.height, mine: true, slower: null });
					uiUnreadable(null);
					if (kind === "download") download = () => downloadSaved(m.made);
					if (sf) share = () => withSavedLock(() => sendSaved(m.made, sf), holds);
				}, holds);
				if (done === "other-tab") throw new Error(OTHER_TAB_SAVED);
			}
		} catch (e) {
			// The status line in plain words where there are some (the room line as it is); the console and facts keep the reason.
			const why = (e as Error)?.message ?? String(e);
			Object.assign(save, { outcome: "refused", error: why });
			log(`[host] android: Save my phone was refused: ${why}`);
			if (e instanceof NoRoom) uiSaveRoom({ free: e.free, need: e.need });
			status("save", `refused: ${saveRefusalText(why)} (${secs()} s)`);
		} finally {
			phoneSaving = touch.saving = false;
			uiSaving(false);
			const late = night.release();
			if (late && !androidUi.get().ended) void applyNight(vm);
		}
		// The save is made and the phone runs; a download that fails leaves it.
		await download?.().catch((e: unknown) => status("download", `not downloaded: ${firstLine(e)} (${secs()} s)`));
		// Share's save that did not end saved: the card goes, and its refusal shows as Save's (the status line, the room line).
		if (sf && !share) {
			sharedEnd(sf, { kind: "ended", why: "not saved" });
			uiShare(null);
		}
		// The share runs as the saved phone's next task, queued after the save's own: never one inside the other.
		const shared = await share?.().catch((e: unknown) => `failed: ${firstLine(e)}`);
		if (sf && shared) {
			sharedEnd(sf, { kind: "ended", why: shared });
			uiShare({ stage: "ended", text: shared === "other-tab" ? SHARE_SAVED_CHANGED : shareEndText("send", "broken") });
		}
		return String(save.outcome);
	};
	$<HTMLButtonElement>("row-save").onclick = () => void run("save");
	$<HTMLButtonElement>("row-download").onclick = () => void run("download");
	// The warning (ShareQuestion) is answered before anything is saved: No saves nothing.
	if (!LOCAL_RUN) $<HTMLButtonElement>("row-share").onclick = async () => {
		if (await askShare()) void run("share");
	};
	phoneSave = (kind) => run(kind);
}

/**
 * Load from file (the landing's #load-file, or a .wasmdroid file dropped on the page): the file becomes the browser's
 * saved phone (loadFile, under the phone's lock: its header, manifest and build, whether this page and device run it
 * (its CPUs, its screen, this device's GPU against its GPU facts) and every part's SHA-256 checked first, the replace
 * question when the browser holds another save) and is continued as Continue my phone continues (the welcome card's
 * choice, at Start). Only on the landing, once main() has read the saved phone; a refusal leaves the saved phone
 * as it was, the save slot and the status line `load` saying why. A file of another kept release's build is that
 * release's page's to load: the save slot links to it (#load-release). Refused while a share sends or is received.
 */
async function loadSaveFile(f: File) {
	const say = (x: string) => status("load", `${x} (${secs()} s)`);
	if (shareRuns()) return say(`refused: ${SHARE_RUNS}`);
	if (androidUi.get().phase !== "landing") return say(`refused: ${LOAD_NOT_NOW}`);
	if (!loadOpen || !served || receiveRuns) return say(`refused: ${LOAD_NOT_READY}`);
	if (androidUi.get().loading) return say(`refused: ${LOAD_RUNS}`);
	const t0 = performance.now();
	mark("load");
	uiLoad({ loading: true, loadNote: null, loadRelease: null });
	let gpu: Promise<GpuCheck | null> | undefined;
	const fits = (m: SaveManifest) => fitsHere(m, say, (g) => { gpu = g; });
	try {
		const r = await withSavedLock(() => loadFile(f, { served, releases, fits, replace: (made) => askReplace(made ? savedWhen(new Date(made), new Date()) : null), stage: say }), holds);
		if (r === "other-tab") throw new Error(OTHER_TAB_SAVED);
		if (r === "cancelled") {
			facts.load = { outcome: "cancelled", file: f.name };
			return say("cancelled: the saved phone is kept");
		}
		const m = r.manifest;
		mark("loaded");
		facts.load = { outcome: "loaded", file: f.name, bytes: f.size, ms: Math.round(performance.now() - t0) };
		facts.saved = { made: m.made, bytes: m.bytes, release: m.release, offered: true, loaded: true };
		const landing = offerLoaded(r, gpu);
		say(`loaded ${f.name}, ${sizeText(f.size)}, in ${sec(performance.now() - t0)} s; ${landing ? "continuing it" : "it is the saved phone"}`);
	} catch (e) {
		const why = firstLine(e);
		facts.load = { outcome: "refused", file: f.name, why };
		log(`[host] android: the file ${f.name} was not loaded: ${why}`);
		say(`refused: ${why}`);
		uiLoad({ loadNote: fileRefused(why), loadRelease: e instanceof OnRelease ? { id: e.release.id, path: e.release.path } : null });
	} finally {
		uiLoad({ loading: false });
	}
}

/** Throws unless this page runs `m`'s phone (CPUs, screen, memory, this GPU); the GPU check goes to `keep` before it is awaited. */
async function fitsHere(m: SaveManifest, say: (x: string) => void, keep: (gpu: Promise<GpuCheck | null>) => void): Promise<void> {
	savedCpus(m, bootOffered, cpuWish.cores);
	savedRes(m);
	const memory = memoryRefusal(m, MEMORY_MIB);
	if (memory) throw memory;
	say("checking this device's GPU against the file's");
	const gpu = checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null);
	keep(gpu);
	const refused = gpuRefusal(await gpuCheckOf(gpu, "the file's phone"));
	if (refused) throw refused;
}

/** A loaded or received phone (`r`) offered on the welcome card with its GPU check, and on the landing continued at once (true). */
function offerLoaded(r: Saved, gpu: Promise<GpuCheck | null> | undefined): boolean {
	const m = r.manifest;
	offered = r;
	uiOldSave(null);
	uiUnreadable(null);
	offeredGpu = gpu ?? checkGpuAgainst(glUrl!, m.gpuSaved).catch(() => null);
	uiSavedPhone({ made: m.made, bytes: m.bytes, cpus: m.cpus, width: m.display.width, height: m.display.height, mine: true, slower: coresNote(m.cpus, cpuWish.cores) });
	uiWelcome({ note: null });
	const landing = androidUi.get().phase === "landing";
	if (landing) choose("continue");
	return landing;
}

/** The share this tab sends and the one it receives, while they run (their buttons, and page.share.drop() for a check). */
let sending: ReturnType<typeof shareSend> | null = null;
let receiving: ReturnType<typeof shareReceive> | null = null;
page.share = { drop: () => (sending ?? receiving)?.drop() };

/** facts.share: the last share's side and the stage it shows, its words, path, bytes moved, time, resumes and outcome; never its link or secret. */
interface ShareFacts {
	side: "send" | "get"; stage: string; words: [string, string] | null; via: Via | null; bytes: number; ms: number | null; resumes: number[] | null;
	outcome: "sent" | "received" | "ended" | null; why: string | null;
}
/** A new share's facts, which facts.share holds and its ui states and outcome rewrite in place. */
function shareFacts(side: ShareFacts["side"]): ShareFacts {
	const f: ShareFacts = { side, stage: "", words: null, via: null, bytes: 0, ms: null, resumes: null, outcome: null, why: null };
	facts.share = f;
	return f;
}
/** A ui state a share shows, into its facts: its stage, words, bytes so far and path. */
function sharedState(f: ShareFacts, st: SendState | GetState | { stage: "saving" }) {
	f.stage = st.stage;
	if (st.stage === "words") f.words = [st.words[0], st.words[1]];
	if (st.stage === "sending" || st.stage === "receiving") Object.assign(f, { bytes: st.n, via: st.via });
}
/** A share's outcome (or the page's own end of it, `why`), into its facts and the status line `share`. */
function sharedEnd(f: ShareFacts, r: SendOutcome | GetOutcome | { kind: "ended"; why: string }) {
	f.outcome = f.stage = r.kind;
	if (r.kind === "ended") f.why = r.why;
	else Object.assign(f, { bytes: r.kind === "sent" ? r.bytes : r.manifest.bytes, ms: r.ms, via: r.via, resumes: [...r.resumes] });
	status("share", r.kind === "ended" ? `${f.side === "send" ? "the share" : "the receive"} ended: ${r.why} (${secs()} s)` : `${r.kind} ${sizeText(f.bytes)} in ${sec(r.ms)} s (${r.via}${r.resumes.length ? `, resumed at ${r.resumes.join(", ")}` : ""}; ${secs()} s)`);
}

/** Share sends the saved phone its save made (`made`), as a saved-phone task: the tab keeps the lock until the share ends, machine or not. */
async function sendSaved(made: string, f: ShareFacts): Promise<void> {
	const saved = await readSaved();
	if (!isSaved(saved) || saved.manifest.made !== made) {
		sharedEnd(f, { kind: "ended", why: "saved-changed" });
		return uiShare({ stage: "ended", text: SHARE_SAVED_CHANGED });
	}
	// Someone opened the link: an expiry after that is Send not pressed.
	let joined = false;
	const s = shareSend({
		env: browserEnv, page: PAGE, base: PAGE_BASE, manifest: saved.manifest, part: (n) => savedFile(saved.slot, n),
		ui: (st) => {
			if (st.stage !== "waiting") joined = true;
			// Someone opened the link: a toast that stays, and the card in view on a stacked page.
			if (st.stage === "joined" && androidUi.get().share?.stage !== "joined") {
				uiToast({ msg: SHARE_JOINED, stay: true });
				if (androidUi.get().layout === "stack") openMore();
			}
			sharedState(f, st);
			uiShare(st);
		},
	});
	sending = s;
	const r = await s.done.finally(() => { sending = null; });
	sharedEnd(f, r);
	if (r.kind === "sent") uiShare({ stage: "sent", bytes: r.bytes, ms: r.ms });
	// This side's own Cancel: the card goes.
	else if (r.mine) uiShare(null);
	else uiShare({ stage: "ended", text: shareEndText("send", r.why, r.note, joined), ...(r.why === "no-path" ? { copy: made } : {}) });
}

/** Copy link (#share-copy): the waiting card's link to the clipboard, else selected in its field to copy by hand. */
function copyShareLink() {
	const st = androidUi.get().share;
	if (st?.stage !== "waiting") return;
	void copyLink(st.link, navigator.clipboard).then((ok) => {
		if (ok) return uiToast({ msg: LINK_COPIED });
		const field = document.querySelector<HTMLInputElement>("#share-link");
		field?.focus();
		field?.select();
	});
}

/** Settles once main() has the visit's session (a dev server's at once): a share link's receive starts after it. */
let sessionOk: () => void = () => {};
const sessionReady = new Promise<void>((resolve) => { sessionOk = resolve; });
/** A receive runs (startReceive, until its end). */
let receiveRuns = false;
/** The running receive's end (true: it wrote and offered a phone); null when none runs. */
let shareEnd: Promise<boolean> | null = null;
/** The landing's saved-phone cards as the visit set them, hidden while a receive runs and back after one that brought no phone. */
let heldCards: Pick<AndroidUi, "welcome" | "oldSave" | "unreadableSave"> | null = null;

/** The link's phone received in one saved-phone task, checked and written as a loaded file, its end in shareEnd; false when none starts. */
function startReceive(): boolean {
	const secret = shareSecret;
	if (!secret || receiveRuns || !served || !loadOpen || androidUi.get().phase !== "landing") return false;
	receiveRuns = true;
	const f = shareFacts("get");
	const say = (x: string) => status("share", `${x} (${secs()} s)`);
	const ui = androidUi.get();
	heldCards = { welcome: ui.welcome, oldSave: ui.oldSave, unreadableSave: ui.unreadableSave };
	uiWelcome(null);
	uiOldSave(null);
	uiUnreadable(null);
	uiLoad({ canLoad: false });
	let gpu: Promise<GpuCheck | null> | undefined;
	const got = withSavedLock(async () => {
		const r = shareReceive({
			env: browserEnv, page: PAGE, secret,
			check: async (m) => {
				const e = saveBuildMismatch(m, served!);
				if (e) throw e;
				await fitsHere(m, say, (g) => { gpu = g; });
			},
			replace: (m) => askToReplace(m, (made) => askReplace(made ? savedWhen(new Date(made), new Date()) : null)),
			writer: () => beginSave(),
			// A link works once in this browser: the room ids of links it opened, a day each.
			used: usedRooms({ getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) }),
			ui: (st) => {
				// The room answered: the link is used, so the secret goes.
				if (st.stage !== "joining") shareSecret = null;
				sharedState(f, st);
				uiReceive(st);
			},
		});
		receiving = r;
		const out = await r.done.finally(() => { receiving = null; });
		// A replace question still open was this receive's: it goes with it.
		answerReplace(false);
		return { out, saved: out.kind === "received" ? await readSaved() : null };
	}, holds);
	// The receive's end, which startPhone awaits before any visit: true once its phone is offered (and Continue pressed).
	// It always settles: a throw in its last step (store writes) still gives what it brought.
	let brought = false;
	shareEnd = got.then((g) => {
		// Cleared before the offer presses Continue: a Continue that then fails visits, with no second Continue of it.
		shareEnd = null;
		if (g === "other-tab") {
			sharedEnd(f, { kind: "ended", why: "other-tab" });
			return { stage: "ended", text: RECEIVE_OTHER_TAB } as const;
		}
		const { out, saved } = g;
		sharedEnd(f, out);
		if (out.kind === "received" && isSaved(saved)) {
			facts.saved = { made: saved.manifest.made, bytes: saved.manifest.bytes, release: saved.manifest.release, offered: true, received: true };
			heldCards = null;
			brought = true;
			// The browser is asked to keep its storage for the received phone, as a visit asks (a share load runs none).
			void askPersist().then((on) => (facts.persist = on));
			offerLoaded(saved, gpu);
			return null;
		}
		if (out.kind === "ended" && (out.why === "gone" || out.why === "taken" || out.why === "used")) shareSecret = null;
		// This side's Cancel or its No to the replace question: the card goes, the old save stays.
		if (out.kind === "ended" && out.mine) return null;
		return { stage: "ended", text: out.kind === "ended" ? shareEndText("get", out.why, out.note) : shareEndText("get", "broken") } as const;
	}).catch((e: unknown) => {
		sharedEnd(f, { kind: "ended", why: `failed: ${firstLine(e)}` });
		return { stage: "ended", text: shareEndText("get", "broken") } as const;
	}).then((card) => {
		receiveRuns = false;
		shareEnd = null;
		uiReceive(card);
		uiLoad({ canLoad: loadOpen });
		if (heldCards) {
			uiWelcome(heldCards.welcome);
			uiOldSave(heldCards.oldSave);
			uiUnreadable(heldCards.unreadableSave);
			heldCards = null;
		}
		return brought;
	}).catch(() => brought);
	return true;
}

/** Reloads, a link's secret kept for the next load's first script only; held as Restart is (SAVE_HOLDS, SHARE_HOLDS). */
function reloadKeepingShare() {
	if (writesSaved() || shareRuns()) return uiToast({ msg: writesSaved() ? SAVE_HOLDS : SHARE_HOLDS, stay: true });
	try { if (shareSecret) keepForReload(sessionStorage, shareSecret); } catch { /* no session storage: the reload loses the link, not itself */ }
	location.reload();
}

/**
 * A link opened where a phone runs: the question first; a copy saved and downloaded (or not), then the reload; Cancel
 * drops it. A refused save says why (its status line's toast) and the question comes again, the link kept.
 */
async function receiveWhileRunning(secret: string) {
	for (;;) {
		const a = await askReceiveRunning();
		// Another link came meanwhile: the question is its own now.
		if (shareSecret !== secret) return;
		if (a === null) return void (shareSecret = null);
		if (a === "nosave") return reloadKeepingShare();
		// No phone can save yet (it still starts): Android is not at its home screen.
		if (!phoneSave) status("save", `refused: ${SAVE_NOT_HOME} (${secs()} s)`);
		else if ((await phoneSave("download")) === "saved") return reloadKeepingShare();
	}
}

// A share link opened in this tab after its load (the hash changed: no load, so no first script): its secret out of
// the address bar at once; refused while a phone loads into the browser, received on the landing, a reload with it
// after the phone ended, or asked about where a phone runs.
addEventListener("hashchange", () => {
	const secret = secretOf(location.hash);
	if (!secret) return;
	try {
		history.replaceState(history.state, "", location.pathname + location.search);
	} catch { /* a browser that refuses a burst of history calls: the address keeps it for now, the page still takes it */ }
	const ui = androidUi.get();
	if (ui.phase === "landing" && (receiveRuns || ui.loading)) return uiToast({ msg: RECEIVE_WAITS, stay: true });
	shareSecret = secret;
	// On the landing a receive that starts stops the running visit (a download of the set; at Start, nothing to stop).
	if (ui.phase === "landing") return void sessionReady.then(() => { if (startReceive()) current?.abort(new ShareCame()); });
	if (ui.ended) return reloadKeepingShare();
	void receiveWhileRunning(secret);
});

// One paint per animation frame: the renderer's new present first (scanoutPainter), kwfb's frames until Android's
// first page flip. A press or a right click on the screen starts a probe: the time until the screen changes (>5% of
// samples) is recorded.
let probe: { ref: Uint8ClampedArray; t: number; n: number } | null = null;
let lastImage: ImageData | null = null;
// Once a present is on the canvas, the probe compares the canvas's pixels (read only while a probe runs).
let scanoutShown = false;
function changed(a: Uint8ClampedArray, b: Uint8ClampedArray) {
	let n = 0, total = 0;
	for (let i = 0; i < a.length; i += 4 * 97) {
		total++;
		if (Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!) > 48) n++;
	}
	return n / total;
}
function startProbe() {
	if (scanoutShown) probe = { ref: canvas.getContext("2d")!.getImageData(0, 0, W, H).data, t: performance.now(), n: 0 };
	else if (lastImage) probe = { ref: new Uint8ClampedArray(lastImage.data), t: performance.now(), n: 0 };
}
function paint(vm: WorkerKernel) {
	const ctx = canvas.getContext("2d")!;
	// kwfb may give a smaller mode than asked: such frames are drawn scaled up.
	const small = document.createElement("canvas");
	let image = new ImageData(W, H);
	let shown = -1, frames = 0, pictures = 0, window0 = performance.now(), inWindow = 0;
	facts.pictures = 0;
	const drawScanout = scanoutPainter(ctx);
	const first = (what: string) => {
		if (frames++) return;
		mark("first_frame");
		status("screen", `first frame at ${secs()} s (${what})`);
	};
	const touchable = () => {
		if (marks.touchable === undefined && vm.evdev?.tabletOpen) {
			mark("touchable");
			setRunningSince(performance.now());
			startMark(false);
			status("touchable", `${secs()} s after the link was opened`);
		}
	};
	const probed = (now: Uint8ClampedArray, what: string) => {
		if (!probe || probe.ref.length !== now.length) return;
		probe.n++;
		const c = changed(probe.ref, now);
		if (c <= 0.05) return;
		const dt = performance.now() - probe.t;
		taps.push(Math.round(dt));
		status("tap", `screen changed ${(dt / 1000).toFixed(2)} s after the click (${(100 * c).toFixed(0)}% of samples, ${probe.n} ${what})`);
		probe = null;
	};
	const step = () => {
		// Each present drawn is a new picture; null while no 3D resource is on the scanout.
		const drew = drawScanout(vm.gl?.gpu);
		if (drew !== null) {
			if (drew) {
				scanoutShown = true;
				facts.pictures = ++pictures;
				inWindow++;
				first("scanout");
				if (marks.first_scanout === undefined) {
					mark("first_scanout");
					status("scanout", `first present drawn at ${secs()} s`);
				}
				touchable();
				if (probe) probed(ctx.getImageData(0, 0, W, H).data, "presents");
			}
		} else if (vm.frameSeq !== shown) {
			const f = vm.frame(image.data);
			// Another size (kwfb's mode): an ImageData of its own, which takes no view of a shared buffer.
			if (f && (f.width !== image.width || f.height !== image.height)) image = new ImageData(new Uint8ClampedArray(f.data), f.width, f.height);
			if (f) {
				if (f.width === W && f.height === H) ctx.putImageData(image, 0, 0);
				else {
					small.width = f.width;
					small.height = f.height;
					small.getContext("2d")!.putImageData(image, 0, 0);
					ctx.drawImage(small, 0, 0, W, H);
				}
				shown = vm.frameSeq;
				lastImage = image;
				first("kwfb");
				touchable();
				probed(image.data, "frames");
			}
		} else vm.requestFrame();
		const now = performance.now();
		if (frames && now - window0 >= 2000) {
			const rate = inWindow * 1000 / (now - window0);
			facts.picturesPerSecond = +rate.toFixed(1);
			status("pictures", `${rate.toFixed(1)} new a second (last 2 s; the GPU's scanout)`);
			window0 = now;
			inWindow = 0;
		}
		requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}

/** The machine the screen's input goes to (inputs()). */
let inputVm: KernelHandle | null = null;
const keyTap = (code: number) => {
	inputVm?.evdev?.key(code, true);
	setTimeout(() => inputVm?.evdev?.key(code, false), 60);
};
/** Android's touchscreen: the screen's one finger and the wheel's swipes (android-input.ts); `saving` while a Save runs. */
const touch = new TouchScreen({
	tablet: (x, y) => inputVm?.evdev?.moveTo(x, y),
	finger: (down) => inputVm?.evdev?.tabletButton(BTN_LEFT, down),
	back: () => keyTap(KEY_BACK),
});

// Touch: Pointer Events on the screen go to `touch` (TouchScreen, android-input.ts). A press of the mouse's main
// button, a finger or a pen captures its pointer, so a drag that leaves the screen goes on and its release lifts the
// finger; a pointercancel, a lost capture, the window's blur and a hidden tab lift it too. Only the pointer that
// pressed last moves the finger. A right click of the mouse is Back (a long press of a finger stays a long press). A
// wheel's steps are a short swipe at the pointer (wheelSwipe), as Android would show its mouse pointer for REL_WHEEL;
// Ctrl and the wheel, and a trackpad's pinch, stay the browser's zoom. While a Save runs, no press, right click, wheel
// step, key or Back and Home button reaches Android. No pointer lock: the visitor's pointer stays theirs.
// Keyboard: while the canvas has focus (a press on the screen gives it). Whatever is held is released when the
// window loses focus or the tab is hidden.
function inputs(vm: KernelHandle) {
	inputVm = vm;
	/** The pointer whose press holds the finger. */
	let active: number | null = null;
	// 0..1 across the canvas's picture (its content box: the border left out).
	const point = (e: MouseEvent) => {
		const r = canvas.getBoundingClientRect();
		return { x: (e.clientX - r.left - canvas.clientLeft) / Math.max(1, canvas.clientWidth), y: (e.clientY - r.top - canvas.clientTop) / Math.max(1, canvas.clientHeight) };
	};
	const lift = (e?: PointerEvent, sync = true) => {
		if (e && e.pointerId !== active) return;
		const had = active !== null;
		active = null;
		const ev: TouchInput = { kind: "cancel", x: 0, y: 0 };
		touch.input(ev);
		if (had && sync) emitSync({ kind: "touch", input: ev });
	};
	canvas.addEventListener("contextmenu", (e) => e.preventDefault());
	canvas.addEventListener("pointerdown", (e) => {
		canvas.focus();
		if (touch.saving) return;
		if (e.pointerType === "mouse" && e.button === 2) {
			startProbe();
			const ev: TouchInput = { kind: "context", ...point(e) };
			touch.input(ev);
			emitSync({ kind: "touch", input: ev });
			return;
		}
		if (e.button !== 0) return;
		active = e.pointerId;
		canvas.setPointerCapture(e.pointerId);
		startProbe();
		const ev: TouchInput = { kind: "down", ...point(e) };
		touch.input(ev);
		emitSync({ kind: "touch", input: ev });
	});
	canvas.addEventListener("pointermove", (e) => {
		if (e.pointerId !== active) return;
		const ev: TouchInput = { kind: "move", ...point(e) };
		touch.input(ev);
		emitSync({ kind: "touch", input: ev });
	});
	canvas.addEventListener("pointerup", (e) => {
		if (e.pointerId !== active) return;
		active = null;
		const ev: TouchInput = { kind: "up", ...point(e) };
		touch.input(ev);
		emitSync({ kind: "touch", input: ev });
	});
	canvas.addEventListener("pointercancel", (e) => lift(e));
	canvas.addEventListener("lostpointercapture", (e) => lift(e));
	// A drag that starts on the screen selects no text beside it.
	document.addEventListener("selectstart", (e) => { if (active !== null) e.preventDefault(); });
	canvas.addEventListener("wheel", (e) => {
		if (e.ctrlKey) return;
		e.preventDefault();
		// In pixels: a line (Firefox's mouse wheel, 3 a notch) is a third of a notch, a page the screen's height.
		const px = e.deltaMode === 1 ? (e.deltaY * WHEEL_PIXELS) / 3 : e.deltaMode === 2 ? e.deltaY * canvas.clientHeight : e.deltaY;
		const ev: TouchInput = { kind: "wheel", ...point(e), deltaY: px };
		touch.input(ev);
		emitSync({ kind: "touch", input: ev });
	}, { passive: false });
	const keys = { guestCaps: false }; // Android's Caps Lock as the page set it: off in every saved set
	const onKey = (down: boolean) => (e: KeyboardEvent) => {
		if (document.activeElement !== canvas) return;
		const code = domCodeToLinux(e.code);
		if (code === undefined) return;
		e.preventDefault();
		// A key's release still goes while a Save runs: one held at the click is not kept down.
		if (touch.saving) {
			if (!down && code !== KEY_CAPSLOCK) {
				vm.evdev?.key(code, false);
				emitSync({ kind: "key", code, down: false });
			}
			return;
		}
		for (const [c, d] of keyEvents(code, down, e.getModifierState("CapsLock"), keys)) {
			vm.evdev?.key(c, d);
			emitSync({ kind: "key", code: c, down: d });
		}
	};
	document.addEventListener("keydown", onKey(true));
	document.addEventListener("keyup", onKey(false));
	// A key or button held when the window loses focus (another app, a screenshot shortcut) gets no keyup here:
	// release everything held, else Android keeps Meta or Shift down and later letters become shortcuts.
	const releaseAll = () => {
		lift(undefined, false);
		vm.evdev?.releaseAll();
	};
	window.addEventListener("blur", releaseAll);
	document.addEventListener("visibilitychange", () => {
		if (document.visibilityState === "hidden") releaseAll();
	});
	$("row-back").onclick = () => { if (!touch.saving) { keyTap(KEY_BACK); emitSync({ kind: "action", action: "back" }); } };
	$("row-home").onclick = () => { if (!touch.saving) { keyTap(KEY_HOMEPAGE); emitSync({ kind: "action", action: "home" }); } };
	$("row-apps").onclick = () => { if (!touch.saving) { void vm.exec("input", ["keyevent", "KEYCODE_ALL_APPS"]).catch(() => {}); emitSync({ kind: "action", action: "apps" }); } };
	// Off and Stop wait for a save that runs: the machine's end would cut the save short. The terminal's session ends
	// with the machine at once (machineEnded: no END_SH to wait for), so Off is never held by it.
	const stop = () => {
		if (!writesSaved()) {
			void vm.stop({ reason: "stopped from the page" });
			term.machineEnded();
			return;
		}
		log(`[host] android: Off or Stop refused: ${SAVE_HOLDS}`);
		uiToast({ msg: SAVE_HOLDS, stay: true });
	};
	$("row-off").onclick = stop;
	$("sync").onclick = () => void vm.sync({ timeout: 10000 }).then((ok) => status("sync", ok ? `flushed (${secs()} s)` : "no flush within 10 s"));
	$("stop").onclick = stop;
}

// A save, a loaded file or a received share that still writes the browser's saved phone, or a share that sends it: the
// browser asks before the tab goes. A phone that only runs ends without a question, as on any navigation.
addEventListener("beforeunload", (e) => {
	if (!writesSaved() && !shareRuns()) return;
	e.preventDefault();
	e.returnValue = "";
});

uiMachineRan();
main().catch((e: unknown) => {
	status("stage", `failed: ${(e as Error).message}`);
	page.error = hideRelay(String((e as Error)?.stack ?? e), relay.use, location.host);
	startMark(false);
	// The panel's state line says Ended, not Starting, beside the card.
	setRunningSince(null);
	uiEnded();
	report(`Android did not start: ${(e as Error)?.message ?? String(e)}`);
	uiError("Android did not start", withLimitHint((e as Error)?.message ?? String(e)));
	// No machine: the buttons that need one do nothing, and a dropped APK says why.
	apk.never("Android did not start");
	files.never("Android did not start");
	term.never("Android did not start");
	for (const id of NEEDS_MACHINE) $<HTMLButtonElement>(id).disabled = true;
	console.error(e);
});
