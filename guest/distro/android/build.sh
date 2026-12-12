#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# The android image: LineageOS 24.0 (Android 17) as one read-only erofs
# root, $KW_ANDROID_OUT/android.erofs (default vendor/build/android/). It
# boots only on the kernel's android variant, so it stays out
# of the distro directory (distros.json, the main page and the web build
# list what is there) and is built only by name (the file by-name):
# `guest/build.sh distro android`, on Linux, as root (loop mounts of the
# input's partitions, SELinux labels).
#
#   input            pins.sh: the UTM zip of a LineageOS build for QEMU's
#                    virt machine; its disk's logical partitions
#                    (tools/super.py), copied into one root as Android's
#                    system-as-root has it: system at /, each other
#                    partition at its mount point, no lost+found
#   kw-init          /usr/local/sbin/kw-init, PID 1 before Android's init
#                    (kw-init.c); /usr/lib/kw-distro "android", /run (the
#                    base moves its /run there), /usr/lib/kw-image
#   rootfs/          added as they are (install_tree): zz-kw-android.rc (the
#                    kw layer's exec service, the boot watcher, the setup
#                    LineageSetupWizard would do, the looks, early
#                    properties), the
#                    apps' permissions and app-ops, Fennec as the browser,
#                    no Bluetooth features, a /data-less fstab
#   left out         LineageSetupWizard (provision.sh sets what it would),
#                    the apps, APEXes and font of ANDROID_TRIM (duplicates of
#                    kept apps, for hardware the guest does not have, or
#                    what a phone in a browser does not use), what else
#                    names them (tools/trim.py: XML entries and files,
#                    overlays, font entries; apk-edits: kept overlays'
#                    values), and the payload of each ANDROID_APEX_KEEP APEX
#                    but what its line keeps
#   APEXes           every compressed APEX expanded, then each
#                    ANDROID_APEX_KEEP payload as zstd erofs (virt.apex's lz4
#                    payload does not mount on this kernel: erofs' lz4 maps
#                    scattered pages, and there is no vmap) (tools/apex.py)
#   patches          init, netbpfload, libmeminfo, libandroid_runtime (tools/patch-bins.py)
#   apps             pins.sh's ANDROID_APPS as system apps in
#                    /product/app/PACKAGE, ANDROID_APPS_LIBS' libraries
#                    extracted into the app's lib/arm64
#   priv apps        pins.sh's ANDROID_PRIV_APPS (microG's GmsCore and
#                    Companion) as they are, never signed again, in
#                    /product/priv-app/PACKAGE, ANDROID_PRIV_APPS_LIBS'
#                    libraries extracted the same way; their privileged
#                    permissions, default permissions and power-save
#                    exemptions are in rootfs/product/etc
#   APK edits        apk-edits (tools/apk.py): changed and signed again with
#                    KW_ANDROID_KEY
#   compiled code    KW_ANDROID_PREOPT's files (see below) next to the APKs,
#                    where ART looks for an app's compiled code before it
#                    compiles one into the data disk
#   looks            the light and dark looks' wallpapers, made here
#                    (tools/wallpaper.py, 1440x2560: a gradient, and a crop
#                    of AOSP's default wallpaper), and DeskClock's overlay
#                    (overlays/deskclock.xml, tools/rro.py), signed with the
#                    key; look.sh switches the looks with the night mode
#                    and keeps the lock screen's clock and date readable
#   labels           the SELinux labels of what the build put in; the rest
#                    keep the input's
#   cgroups.json     every v1 controller optional (the kernel has no blkio,
#                    cpu, cpuset: Android 17's SetupCgroups stops at the first
#                    that does not mount, and never mounts the v2 root)
#
# Then one tar of the root (sorted, every file's time ANDROID_EPOCH, numeric
# owners, every xattr) and mkfs.erofs from it (zstd level 22, 128 KiB
# clusters, fragments; tools/erofs-utils.sh's build), checked by fsck.erofs
# and an extraction compared with the root. The files that restore-files and
# then warm-files list (one path of the image per line, no leading slash, # starts a
# comment; both empty at first) come first in the image, as lib/image.sh's
# distro_erofs lays out a boot set and a warm set, and its distro header
# (distro_hint) in the first 1024 bytes says where the restore set's data
# ends (prefetch) and where the warm set's does (background), 0 for an empty
# list. KW_ANDROID_TRACE=1 also writes android-trace.erofs, the same tree
# uncompressed and without inline data, for tools/erofs-trace.py. Out: android.erofs, android.erofs.sha256, android.id and
# image.json (the id, the sizes, the inputs, what the build changed, the
# signing certificate's SHA-256). The image id is
# android-ANDROID_VERSION-<16 hex digits> of the root (tools/tree-id.py),
# the UUID derived from it: an identical rebuild with the same key gives the
# same bytes.
#
# Environment:
#   KW_ANDROID_INPUTS=DIR   the inputs (pins.sh's file names) from DIR, never
#                           fetched; a missing or different file stops the
#                           build before any other step. Unset: fetched into
#                           vendor/downloads (an app from F-Droid's repo, else
#                           its archive); one that cannot be downloaded, or
#                           whose SHA-256 differs, stops it, each saying so
#   KW_ANDROID_KEY=FILE     the signing key and certificate, PKCS#12 (an RSA
#                           key: RSASSA-PKCS1-v1_5 signatures are the same
#                           bytes for the same input), KW_ANDROID_KEY_PASS its
#                           password (none when unset); a release passes the
#                           maintainer's. Unset: a local test key, made once
#                           as $KW_BUILD/android-test-key.p12
#   KW_ANDROID_OUT=DIR      the output folder (default $KW_BUILD/android); its
#                           work/ folder holds the stage while it builds
#   KW_ANDROID_TRIM="P..."  the stage paths to leave out instead of
#                           ANDROID_TRIM (set and empty: none), for a bisect
#   KW_ANDROID_APEX_KEEP="LINES"  the lines instead of ANDROID_APEX_KEEP, for
#                           a bisect (virt.apex's stays: its lz4 payload does
#                           not mount)
#   KW_ANDROID_PREOPT=DIR   every file under DIR copied into the stage at the
#                           same path, e.g. an app's compiled code that a
#                           first boot of the image wrote to /data/dalvik-cache,
#                           as product/priv-app/P/oat/arm64/P.odex and .vdex
#                           (ART takes it while the APK, the boot class path
#                           and the class loader context are the same); a
#                           path the stage has already stops the build
#   KW_ANDROID_KEEP=1       keep the work folder (stage, tar, partitions)
#   KW_EROFS_COMPRESS, KW_EROFS_OPTS   as guest/lib/image.sh's (default
#                           zstd,level=22 and -C131072 -Efragments)
#   KW_ANDROID_TRACE=1      also write android-trace.erofs (see above)
#   KW_ANDROID_LITE=1       append low-RAM trims and set ro.config.low_ram=true
#                           and ro.hwui.texture_cache_size=24 in product build.prop
#   JOBS=n                  mkfs.erofs's workers (default: nproc)
set -euo pipefail

. "$(dirname "$0")/../../lib/env.sh"   # root, build, guest, dl, zig, cc_guest, fetch_verified
. "$guest/lib/stage.sh"                # install_tree
. "$guest/distro/android/pins.sh"      # ANDROID_*
here="$guest/distro/android"
tools="$here/tools"
umask 022

die() { echo "android: $*" >&2; exit 1; }
say() { echo "== android: $* (+$((SECONDS - t0)) s)"; }
t0=$SECONDS

[ "$(uname -s)" = Linux ] || die "builds on Linux (loop mounts, SELinux xattrs)"
[ "$(id -u)" = 0 ] || die "runs as root (loop mounts of the input's partitions, SELinux labels): sudo env ZIG=... guest/build.sh distro android"
need_zig
for t in mount umount mountpoint blkid setpriv tar openssl python3 sha256sum; do
	command -v "$t" >/dev/null || die "needs $t"
done
[ -n "${KW_ANDROID_INPUTS:-}" ] || command -v curl >/dev/null || die "needs curl to fetch the inputs (or KW_ANDROID_INPUTS)"
tar --version 2>/dev/null | grep -q 'GNU tar' || die "needs GNU tar (--sort, --pax-option)"

# The stage paths the image leaves out: duplicates of kept apps, apps and
# APEXes for hardware the guest does not have (Twelve: no music on the phone;
# Camelot: Fennec opens PDFs), and what a phone in a browser does not use:
# phone and SIM, printing, backup and transfer, work profiles and system
# updates, dreams and pickers, the serif CJK font (the sans one stays),
# neuralnetworks (no jar; nothing links or maps its libneuralnetworks.so),
# cameraserver and the external camera and Bluetooth HALs (no camera, no
# Bluetooth: each with its program, .rc, VINTF fragment and the libraries
# only it links; zz-kw-android.rc sets config.disable_cameraservice, so
# nothing looks for the camera service).
# None is on a class path: an APEX with a jar there is on ANDROID_APEX_KEEP.
# compos stays: its service-compos.jar is on SYSTEMSERVERCLASSPATH.
ANDROID_TRIM="
	product/app/Aperture product/app/ApertureLensLauncher
	product/app/Recorder
	product/app/Jelly
	product/app/Etar product/app/Twelve product/app/Camelot
	product/app/ExactCalculator
	system_ext/priv-app/Seedvault system_ext/priv-app/Updater system_ext/priv-app/EmergencyInfo
	system_ext/priv-app/QuickAccessWallet product/app/PhotoTable system/app/EasterEgg system/priv-app/DeviceAsWebcam
	system_ext/apex/com.android.hardware.biometrics.fingerprint.virtual.apex
	vendor/apex/com.android.hardware.wpa_supplicant.mainline_common.apex
	vendor/apex/com.android.hardware.drm.clearkey.apex vendor/apex/com.android.hardware.cas.apex
	system/apex/com.android.apex.cts.shim.apex
	product/etc/permissions/android.software.freeform_window_management.xml
	product/etc/permissions/device_virt-android.software.freeform_window_management.xml
	system/priv-app/TeleService system/priv-app/TelephonyProvider system/priv-app/MmsService system/app/SimAppDialog
	system/priv-app/TelecomShim system/priv-app/BlockedNumberProvider system_ext/app/WAPPushManager
	system/app/PrintSpooler system/priv-app/BuiltInPrintService system/app/PrintRecommendationService
	system/priv-app/BackupRestoreConfirmation system/priv-app/LocalTransport system/priv-app/SharedStorageBackup
	system/app/WallpaperBackup system_ext/app/LocalContactsBackup
	system/app/CameraExtensionsProxy system/app/SecureElement system/app/BluetoothMidiService system/priv-app/MtpService
	system/priv-app/DeviceDiagnostics system_ext/priv-app/AudioFX
	system/priv-app/ManagedProvisioning system/priv-app/DynamicSystemInstallationService system/priv-app/PrivateSpace
	system/app/CompanionDeviceManager
	system/app/BasicDreams system/priv-app/LiveWallpapersPicker system_ext/priv-app/AvatarPicker system/priv-app/EyeDropper
	product/app/Canvas
	system/apex/com.android.neuralnetworks.apex
	system/fonts/NotoSerifCJK-Regular.ttc
	system/bin/cameraserver system/etc/init/cameraserver.rc system/etc/vintf/manifest/manifest_android.frameworks.cameraservice.service.xml
	vendor/bin/hw/android.hardware.camera.provider-V1-external-service
	vendor/etc/init/android.hardware.camera.provider-V1-external-service.rc
	vendor/etc/vintf/manifest/manifest_mainline_common_external-camera-provider-hal.xml
	vendor/etc/external_camera_config.xml vendor/lib64/android.hardware.camera.provider-V1-external-impl.so
	vendor/lib64/camera.device-external-impl.so vendor/lib64/android.hardware.camera.provider-V1-ndk.so
	vendor/lib64/android.hardware.camera.device-V1-ndk.so vendor/lib64/android.hardware.camera.common-V1-ndk.so
	vendor/lib64/android.hardware.camera.metadata-V1-ndk.so
	vendor/bin/hw/android.hardware.bluetooth-service.default vendor/etc/init/bluetooth-service-default.rc
	vendor/etc/vintf/manifest/bluetooth-service-default.xml vendor/lib64/android.hardware.bluetooth-V1-ndk.so"
# Extra stage paths left out when KW_ANDROID_LITE=1 (low-RAM mode).
ANDROID_LITE_TRIM="
	system/priv-app/StatementService
	system/priv-app/CalendarProvider
	system/app/BookmarkProvider
	system/app/HTMLViewer
	system/priv-app/WallpaperCropper
	system/priv-app/CallLogBackup
	system/priv-app/UserDictionaryProvider"
# The APEXes that keep only part of their payload, one a line: the stage path,
# then fnmatch patterns on the payload's paths (its links stay). Each keeps
# $JARS: its manifest, the jars and etc/classpaths (derive_classpath, the
# boot class path or system_server), its aconfig flag files; what else goes
# names its packages (trim.py). Two with jars there stay whole: npumanager
# (the rest is the JNI library service-npumanager loads, with the libraries it
# links) and healthfitness (its HealthConnectController defines the health
# permissions the platform's split permissions name: without it system_server
# stops at its start, "Unknown implicit permission").
#   virt.apex: the app that defines the AVF permissions, the preinstall list
#     (trim.py drops the left-out apps' entries), the library its manifest
#     provides (libavf) and the JNI libraries framework-virtualization.jar
#     loads with the two they link, and virtualizationservice with its .rc:
#     the APEX's VirtualizationSystemService, which system_server starts
#     whatever the device's features, waits after each uninstall for
#     android.system.virtualizationmaintenance, a lazy service only that .rc
#     declares. Out: virtmgr, crosvm and the other programs, their .rc and
#     VINTF files, the microdroid images and firmware, VmTerminalApp and
#     EmptyPayloadApp. There is no hypervisor (ro.boot.hypervisor.* unset),
#     so AVF reports no VM capability either way.
#   adservices: SdkSandbox and its preinstall entry (PackageManager stops
#     the boot unless there is one SDK sandbox package), etc/sdkinfo.pb
#     (derive_sdk's extension versions). Out: AdServicesApk and the two JNI
#     libraries only it loads.
#   ondevicepersonalization: out its two apps and the JNI libraries they load.
#   rkpd: out rkpdapp.
#   uwb: out service-uwb's JNI library with the three it links (no UWB
#     hardware: nothing loads it), and ServiceUwbResources.
#   nfcservices: its boot image profile. Out: the NFC app, its JNI library
#     and its libnfc-nci.conf (no NFC hardware).
#   devicelock: out DeviceLockController and the XML that declares the
#     device_lock feature with its permissions, so system_server no longer
#     starts DeviceLockService (service-devicelock) for it.
JARS="apex_manifest.pb javalib/*.jar etc/classpaths/* etc/aconfig_flags.pb etc/flag.* etc/package.map"
ANDROID_APEX_KEEP="
	system/apex/com.android.virt.apex $JARS app/android.system.virtualmachine.res@*/* etc/sysconfig/*.xml lib64/libavf.so \
		lib64/libvirtualizationservice_jni.so lib64/libvirtualmachine_jni.so lib64/android.system.virtualization*-ndk.so \
		bin/virtualizationservice etc/virtualizationservice.rc
	system/apex/com.android.adservices.apex $JARS etc/sdkinfo.pb app/SdkSandbox@*/* \
		etc/sysconfig/preinstalled-packages-com.android.sdksandbox.xml
	system/apex/com.android.ondevicepersonalization.apex $JARS etc/sdkinfo.pb
	system/apex/com.android.rkpd.apex $JARS
	system/apex/com.android.uwb.apex $JARS
	system/apex/com.android.nfcservices.apex $JARS etc/boot-image.prof
	system/apex/com.android.devicelock.apex $JARS etc/sdkinfo.pb"
PARTS="system system_ext product vendor odm vendor_dlkm system_dlkm"
TETHERING=system/apex/com.android.tethering.apex
KW_EROFS_COMPRESS="${KW_EROFS_COMPRESS:-zstd,level=22}"
KW_EROFS_OPTS="${KW_EROFS_OPTS:--C131072 -Efragments}"

set -f                                  # words, not patterns
read -r -a trim <<<"$(echo ${KW_ANDROID_TRIM-$ANDROID_TRIM})"
set +f
[ "${#trim[@]}" = 0 ] || trim=("${trim[@]%/}")
mapfile -t apex_keep < <(sed -e 's/^[[:space:]]*//' -e '/^$/d' <<<"${KW_ANDROID_APEX_KEEP-$ANDROID_APEX_KEEP}")
printf '%s\n' "${apex_keep[@]}" | grep -q '^system/apex/com\.android\.virt\.apex[[:space:]]' ||
	die "ANDROID_APEX_KEEP has no virt.apex line: its lz4 payload does not mount"

out="$(realpath -m "${KW_ANDROID_OUT:-$build/android}")"
work="$out/work"
S="$work/stage"
img="$out/android.erofs"

# uuid_of TEXT: a UUID from TEXT, as guest/lib/image.sh derives an image's.
uuid_of() { printf '%s' "$1" | sha256sum | sed -E 's/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*/\1-\2-4\3-8\4-\5/'; }
# mount_ro IMG DIR: a read-only loop mount of an ext4 (no journal replay) or erofs image.
mount_ro() {
	local t
	t=$(blkid -o value -s TYPE "$1" || true)
	mkdir -p "$2"
	case "$t" in
	ext4) mount -o loop,ro,noload "$1" "$2" ;;
	erofs) mount -t erofs -o loop,ro "$1" "$2" ;;
	*) die "$1: file system '$t' (ext4 or erofs expected)" ;;
	esac
}
# owned DIR|FILE...: given to the one who ran the build through sudo (the
# outputs, the test key and the folders they need), so that their builds
# and tools can use them.
owned() { [ -z "${SUDO_UID:-}" ] || chown "$SUDO_UID:$SUDO_GID" "$@"; }
unmount_all() {
	local m
	for m in "$work"/mnt/* "$work"/apex-mnt/*; do
		if mountpoint -q "$m" 2>/dev/null; then umount "$m"; fi
	done
}
trap unmount_all EXIT

# fetch FILE SHA256 URL...: FILE from the first URL that serves it, kept
# when it is there with the pinned SHA-256. A URL that cannot be fetched is
# passed over; one that serves another file stops the build. Not
# fetch_verified (env.sh): that takes one URL and gives one message for both.
fetch() {
	local f=$1 sum=$2 u got
	shift 2
	if [ -f "$f" ] && [ "$(sha256sum < "$f" | cut -d' ' -f1)" = "$sum" ]; then return; fi
	[ -d "$dl" ] || { mkdir -p "$dl"; owned "$dl"; }
	for u in "$@"; do
		rm -f "$f.part"
		curl -fL --retry 3 -o "$f.part" "$u" >&2 || { echo "android: $u: could not download it" >&2; continue; }
		got=$(sha256sum < "$f.part" | cut -d' ' -f1)
		[ "$got" = "$sum" ] || { rm -f "$f.part"; die "$u: sha256 $got, not the pinned $sum"; }
		mv "$f.part" "$f"
		owned "$f"
		return
	done
	rm -f "$f.part"
	die "could not download ${f##*/} (sha256 $sum) from $*"
}
# input FILE SHA256 SIZE URL...: the path of a pinned input, checked: from
# $KW_ANDROID_INPUTS (never fetched) or vendor/downloads (fetched from the
# first URL that serves it). SIZE may be empty.
input() {
	local f=$1 sum=$2 size=$3 p have
	shift 3
	if [ -n "${KW_ANDROID_INPUTS:-}" ]; then
		p="$KW_ANDROID_INPUTS/$f"
		[ -f "$p" ] || die "no $p (KW_ANDROID_INPUTS): get it from $1 (sha256 $sum)"
		have=$(stat -L -c %s "$p")
		[ -z "$size" ] || [ "$have" = "$size" ] || die "$p: $have B, not the pinned $size B: get it from $1 (sha256 $sum)"
		have=$(sha256sum < "$p" | cut -d' ' -f1)
		[ "$have" = "$sum" ] || die "$p: sha256 $have, not the pinned $sum: get it from $1"
	else
		p="$dl/$f"
		fetch "$p" "$sum" "$@"
	fi
	echo "$p"
}

# 1. The inputs, all of them checked before any other step: an app no longer
# in F-Droid's repo comes from its archive.
say "1 inputs"
zip=$(input "$ANDROID_ZIP_NAME" "$ANDROID_SHA256" "$ANDROID_SIZE" "$ANDROID_URL")
declare -A app_file
for a in "${ANDROID_APPS[@]}"; do
	read -r f sum <<<"$a"
	app_file[$f]=$(input "$f" "$sum" "" "$ANDROID_APPS_URL/$f" "$ANDROID_APPS_ARCHIVE_URL/$f")
done
for a in "${ANDROID_PRIV_APPS[@]}"; do
	read -r f sum url <<<"$a"
	app_file[$f]=$(input "$f" "$sum" "" "$url")
done
echo "inputs: $zip, ${#ANDROID_APPS[@]} apps and ${#ANDROID_PRIV_APPS[@]} privileged apps checked"
# KW_ANDROID_PREOPT's files, by their paths under it.
preopt=()
if [ -n "${KW_ANDROID_PREOPT:-}" ]; then
	[ -d "$KW_ANDROID_PREOPT" ] || die "no folder $KW_ANDROID_PREOPT (KW_ANDROID_PREOPT)"
	[ -z "$(find "$KW_ANDROID_PREOPT" -mindepth 1 ! -type f ! -type d -print -quit)" ] ||
		die "KW_ANDROID_PREOPT: $KW_ANDROID_PREOPT holds more than files and folders"
	mapfile -t preopt < <(cd "$KW_ANDROID_PREOPT" && find . -type f -printf '%P\n' | LC_ALL=C sort)
	[ "${#preopt[@]}" -gt 0 ] || die "KW_ANDROID_PREOPT: no file in $KW_ANDROID_PREOPT"
	echo "preopt: ${#preopt[@]} files in $KW_ANDROID_PREOPT"
fi
# erofs-utils as the one who ran the build through sudo, so that a rebuild of
# it in vendor/toolchain is theirs, as the rest of vendor is.
if [ -n "${SUDO_UID:-}" ]; then
	erofs=$(setpriv --reuid="$SUDO_UID" --regid="$SUDO_GID" --init-groups \
		env HOME="$(getent passwd "$SUDO_UID" | cut -d: -f6)" ZIG="$zig" "$guest/tools/erofs-utils.sh")
else
	erofs=$("$guest/tools/erofs-utils.sh")
fi

# The signing key: KW_ANDROID_KEY, or the local test key (made once).
if [ -n "${KW_ANDROID_KEY:-}" ]; then
	key=$KW_ANDROID_KEY
	[ -f "$key" ] || die "no $key (KW_ANDROID_KEY)"
	test_key=false
else
	key="$build/android-test-key.p12"
	test_key=true
	if [ ! -f "$key" ]; then
		[ -d "$build" ] || { mkdir -p "$build"; owned "$build"; }
		(
			umask 077
			t=$(mktemp -d "$build/android-test-key.XXXXXX")
			trap 'rm -rf "${t:?}"' EXIT
			openssl req -x509 -newkey rsa:2048 -nodes -keyout "$t/key.pem" -out "$t/cert.pem" -days 10950 \
				-subj "/CN=unkernel android local test key" 2>/dev/null
			openssl pkcs12 -export -inkey "$t/key.pem" -in "$t/cert.pem" -name android -passout pass: -out "$t/key.p12"
			mv "$t/key.p12" "$key"
		)
		owned "$key"
		echo "android: KW_ANDROID_KEY is not set: made a local test key, $key (a release build passes the maintainer's key)"
	else
		echo "android: KW_ANDROID_KEY is not set: signing with the local test key $key (a release build passes the maintainer's key)"
	fi
	unset KW_ANDROID_KEY_PASS
fi

# 2. The zip's disk, checked.
say "2 disk"
unmount_all
rm -rf "${work:?}"
[ -d "$out" ] || { mkdir -p "$out"; owned "$out"; }
mkdir -p "$work/lp" "$work/bin"
python3 -I -c 'import shutil, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z, z.open(sys.argv[2]) as s, open(sys.argv[3], "wb") as o:
    shutil.copyfileobj(s, o, 1 << 20)' "$zip" "$ANDROID_MEMBER" "$work/disk.qcow2"
[ "$(stat -c %s "$work/disk.qcow2")" = "$ANDROID_MEMBER_SIZE" ] || die "$ANDROID_MEMBER: not $ANDROID_MEMBER_SIZE B"
echo "$ANDROID_MEMBER_SHA256  $work/disk.qcow2" | sha256sum -c --status || die "$ANDROID_MEMBER: not the pinned disk ($ANDROID_MEMBER_SHA256)"

# 3. Its logical partitions.
say "3 partitions"
# shellcheck disable=SC2086
python3 -I "$tools/super.py" "$work/disk.qcow2" "$work/lp" $PARTS
rm -f "$work/disk.qcow2"

# 4. The partitions, read only, copied into the stage.
say "4 stage"
for p in $PARTS; do mount_ro "$work/lp/$p.img" "$work/mnt/$p"; done
mkdir "$S"
cp -a "$work/mnt/system/." "$S/"
# the system image's fallback links in the mount points (odm/etc -> /vendor/odm/etc, ...) go: the partitions are there
for p in $PARTS; do
	[ "$p" = system ] && continue
	find "$S/$p" -mindepth 1 -delete
	cp -a "$work/mnt/$p/." "$S/$p/"
done
unmount_all
rm -rf "$work/lp"
removed=()
while IFS= read -r d; do
	removed+=("${d#"$S"}")
	rm -rf "$d"
done < <(find "$S" -mindepth 1 -maxdepth 2 -type d -name lost+found | LC_ALL=C sort)
[ "${#removed[@]}" -gt 0 ] || die "no lost+found in the stage"

# 5. PID 1 and the image's own files.
say "5 kw-init and rootfs"
"${cc_guest[@]}" -Wall -Wextra -o "$work/kw-init" "$here/kw-init.c"
# the folders this adds (labelled in step 11; the input's keep their labels)
mapfile -t newdirs < <(cd "$here/rootfs" && { printf '%s\n' usr usr/lib usr/local usr/local/sbin; find . -mindepth 1 -type d -printf '%P\n'; } |
	LC_ALL=C sort -u | while IFS= read -r d; do [ -e "$S/$d" ] || echo "/$d"; done)
install -D -m 0755 -o 0 -g 0 "$work/kw-init" "$S/usr/local/sbin/kw-init"
mkdir -p "$S/usr/lib" "$S/run"
echo android > "$S/usr/lib/kw-distro"
install_tree "$here/rootfs" "$S"

# 6. What the image leaves out, each one there: LineageSetupWizard, the trims
# and each ANDROID_APEX_KEEP payload but what its line keeps. First every
# compressed APEX is expanded, so that the lists name .apex files: each
# .capex replaced by its original APEX, with the .capex's SELinux label
# (apexd and zygote are denied an unlabelled one). apex.py cut takes a kept
# payload's tar down to its line, its headers as they are; the rest goes to
# $K/cut, the kept XML files to $K/xml (step 7 makes the payload of it).
# Before they go, trim.py takes their packages (an APEX's payload, mounted
# here, and the cuts hold APKs too) and removes what else names one.
say "6 removals"
capex=()
for d in system/apex system_ext/apex product/apex vendor/apex; do
	[ -d "$S/$d" ] || continue
	python3 -I "$tools/apex.py" expand "$S/$d" > "$work/capex.txt"
	while IFS= read -r c; do capex+=("/$d/$c"); done < "$work/capex.txt"
done
echo "capex expanded: ${#capex[@]}"
if [ "${KW_ANDROID_LITE:-0}" = 1 ] && [ -z "${KW_ANDROID_TRIM+set}" ]; then
	set -f
	read -r -a lite_trim <<<"$(echo $ANDROID_LITE_TRIM)"
	set +f
	for t in ${lite_trim[@]+"${lite_trim[@]}"}; do
		[ -e "$S/$t" ] && trim+=("$t")
	done
fi
gone=(system_ext/priv-app/LineageSetupWizard ${trim[@]+"${trim[@]}"})
roots=()
kept=()
: > "$work/apex-cut.txt"
for i in "${!apex_keep[@]}"; do
	read -r -a w <<<"${apex_keep[$i]}"
	a=${w[0]} K="$work/apex-keep/$i"
	[ -f "$S/$a" ] || die "ANDROID_APEX_KEEP: no /$a"
	case " ${gone[*]} " in *" $a "*) die "/$a is on ANDROID_TRIM and ANDROID_APEX_KEEP" ;; esac
	mkdir -p "$K"
	python3 -I "$tools/apex.py" fs "$S/$a" "$K/fs.img"
	mount_ro "$K/fs.img" "$work/mnt/keep-$i"
	tar --sort=name --numeric-owner --xattrs --xattrs-include='*' -C "$work/mnt/keep-$i" -cf "$K/full.tar" .
	unmount_all
	rm -f "$K/fs.img"
	python3 -I "$tools/apex.py" cut "$K/full.tar" "$K/fs.tar" "$K/cut" "$K/xml" "${w[@]:1}"
	rm -f "$K/full.tar"
	find "$K/cut" ! -type d -printf "/$a:/%P\n" | LC_ALL=C sort >> "$work/apex-cut.txt"
	roots+=("--apk-root=$a payload cut=$K/cut" "--xml-root=$a payload=$K/xml")
	kept+=("/$a")
done
n=0
for t in "${gone[@]}"; do
	case "$t" in /* | *..* | "") die "removal: $t is not a stage path" ;; esac
	[ -e "$S/$t" ] || die "removal: no /$t"
	case "$t" in
	*.apex)
		python3 -I "$tools/apex.py" fs "$S/$t" "$work/payload-$n.img"
		mount_ro "$work/payload-$n.img" "$work/apex-mnt/payload-$n"
		roots+=("--apk-root=$t payload=$work/apex-mnt/payload-$n")
		n=$((n + 1))
		;;
	esac
done
python3 -I "$tools/trim.py" "$S" "$work/trim.json" "${gone[@]}" "${roots[@]}"
unmount_all
rm -f "$work"/payload-*.img
for t in "${gone[@]}"; do
	rm -rf "${S:?}/$t"
	removed+=("/$t")
done

# 7. Each ANDROID_APEX_KEEP APEX keeps the rest of its payload (its jars are
# on a class path), made from step 6's tar with trim.py's XML edits, as zstd
# erofs with a UUID of its contents and the image's time.
say "7 APEXes"
for i in "${!apex_keep[@]}"; do
	read -r a _ <<<"${apex_keep[$i]}"
	K="$work/apex-keep/$i" b=${a##*/}
	python3 -I "$tools/apex.py" edit "$K/fs.tar" "$K/xml"
	"$erofs/mkfs.erofs" --quiet --tar=f -U "$(uuid_of "android/${b#com.android.}/$(sha256sum < "$K/fs.tar" | cut -d' ' -f1)")" \
		-T "$ANDROID_EPOCH" --mkfs-time -zzstd,level=9 -C65536 "$K/new.img" "$K/fs.tar"
	python3 -I "$tools/apex.py" put "$S/$a" "$K/new.img"
done

# 8. The binary patches (each checks its input's sha256 and bytes).
say "8 binary patches"
cp "$S/system/bin/init" "$work/bin/init"
cp "$S/system/lib64/libmeminfo.so" "$work/bin/libmeminfo.so"
cp "$S/system/lib64/libandroid_runtime.so" "$work/bin/libandroid_runtime.so"
python3 -I "$tools/apex.py" fs "$S/$TETHERING" "$work/tethering.img"
mount_ro "$work/tethering.img" "$work/apex-mnt/tethering"
cp "$work/apex-mnt/tethering/bin/netbpfload" "$work/bin/netbpfload"
unmount_all
rm -f "$work/tethering.img"
python3 -I "$tools/patch-bins.py" init "$work/bin/init" "$work/bin/init.patched"
python3 -I "$tools/patch-bins.py" netbpfload "$work/bin/netbpfload" "$work/bin/netbpfload.patched"
python3 -I "$tools/patch-bins.py" libmeminfo "$work/bin/libmeminfo.so" "$work/bin/libmeminfo.so.patched"
python3 -I "$tools/patch-bins.py" libandroid_runtime "$work/bin/libandroid_runtime.so" "$work/bin/libandroid_runtime.so.patched"
install -m 0755 -o 0 -g 2000 "$work/bin/init.patched" "$S/system/bin/init"
# written into the image's file, which keeps its mode, owner and SELinux label
cat "$work/bin/libmeminfo.so.patched" > "$S/system/lib64/libmeminfo.so"
cat "$work/bin/libandroid_runtime.so.patched" > "$S/system/lib64/libandroid_runtime.so"
# bound over the tethering APEX's at post-fs-data (zz-kw-android.rc)
install -m 0755 -o 0 -g 0 "$work/bin/netbpfload.patched" "$S/usr/lib/kw-android/netbpfload"
patches=$(python3 -I "$tools/patch-bins.py" --list init netbpfload libmeminfo libandroid_runtime)

# 9. The preinstalled apps, system apps the platform scans at every boot. A
# system app's libraries are never extracted (PackageManager takes them from
# its lib/ folder or, stored, from the APK): ANDROID_APPS_LIBS' compressed
# lib/arm64-v8a/*.so go into the app's lib/arm64, its nativeLibraryDir. Then
# KW_ANDROID_PREOPT's compiled code, which a first boot then does not compile.
say "9 apps"
apps=()
applabels=()
for a in "${ANDROID_APPS[@]}"; do
	read -r f _ <<<"$a"
	pkg=${f%_*.apk}
	install -D -m 0644 -o 0 -g 0 "${app_file[$f]}" "$S/product/app/$pkg/$pkg.apk"
	apps+=("${f%.apk}")
	applabels+=("/product/app/$pkg" "/product/app/$pkg/$pkg.apk")
done
# The privileged apps: the APKs as they are (microG's certificate is what the
# spoofing checks), in /product/priv-app.
for a in "${ANDROID_PRIV_APPS[@]}"; do
	read -r f _ <<<"$a"
	pkg=${f%%-*}
	install -D -m 0644 -o 0 -g 0 "${app_file[$f]}" "$S/product/priv-app/$pkg/$pkg.apk"
	apps+=("${f%.apk}")
	applabels+=("/product/priv-app/$pkg" "/product/priv-app/$pkg/$pkg.apk")
done
appdirs=()
for pkg in "${ANDROID_APPS_LIBS[@]}"; do appdirs+=("product/app/$pkg"); done
for pkg in "${ANDROID_PRIV_APPS_LIBS[@]}"; do appdirs+=("product/priv-app/$pkg"); done
for rel in "${appdirs[@]}"; do
	pkg=${rel##*/}
	python3 -I - "$S" "$rel" > "$work/libs-$pkg.txt" <<'EOF'
import os, shutil, sys, zipfile
stage, rel = sys.argv[1:3]
apk = os.path.join(stage, rel, os.path.basename(rel) + ".apk")
pre = "lib/arm64-v8a/"
with zipfile.ZipFile(apk) as z:
    names = sorted(n for n in z.namelist() if n.startswith(pre) and n.endswith(".so") and "/" not in n[len(pre):])
    if not names:
        sys.exit(f"{apk}: no {pre}*.so")
    for d in ("lib", "lib/arm64"):
        os.mkdir(os.path.join(stage, rel, d))
        os.chmod(os.path.join(stage, rel, d), 0o755)
        print(f"/{rel}/{d}")
    for n in names:
        p = os.path.join(stage, rel, "lib/arm64", n[len(pre):])
        with z.open(n) as s, open(p, "wb") as o:
            shutil.copyfileobj(s, o, 1 << 20)
        os.chmod(p, 0o644)
        print(f"/{rel}/lib/arm64/{n[len(pre):]}")
EOF
	mapfile -t libs < "$work/libs-$pkg.txt"
	applabels+=("${libs[@]}")
	echo "$pkg: $((${#libs[@]} - 2)) libraries in /$rel/lib/arm64"
done
echo "apps: ${apps[*]}"
# The apps' compiled code (KW_ANDROID_PREOPT), with the folders it needs.
for rel in ${preopt[@]+"${preopt[@]}"}; do
	[ ! -e "$S/$rel" ] && [ ! -L "$S/$rel" ] || die "KW_ANDROID_PREOPT: /$rel is in the stage already"
	d=$(dirname "$rel") new=()
	while [ "$d" != . ] && [ ! -d "$S/$d" ]; do new=("/$d" ${new[@]+"${new[@]}"}); d=$(dirname "$d"); done
	for d in ${new[@]+"${new[@]}"}; do install -d -m 0755 -o 0 -g 0 "$S$d"; done
	install -m 0644 -o 0 -g 0 "$KW_ANDROID_PREOPT/$rel" "$S/$rel"
	applabels+=(${new[@]+"${new[@]}"} "/$rel")
done
[ "${#preopt[@]}" = 0 ] || echo "compiled code: ${#preopt[@]} files from KW_ANDROID_PREOPT"

# 10. The APKs the image ships changed, signed with the key.
say "10 APK edits"
python3 -I "$tools/apk.py" apply "$S" "$here/apk-edits" "$key" "$work/trim.json" "$work/apk.json"

# 11. The looks (rootfs/usr/lib/kw-android/look.sh). Light: a gradient made by
# code. Dark: AOSP's default wallpaper (framework-res's sw720dp one, which
# Lineage's overlay hides), the rectangle of its dark half the look was
# chosen with. And DeskClock's overlay, signed with the key.
say "11 looks"
# kw-wallpaper.dex, the one prebuilt file: the commands in src/KwWallpaper.java
# make exactly these bytes.
dex_sha256=3c051791527138efc54dd9197c0d310367059c91e5d070077495805ccb487f5f
echo "$dex_sha256  $S/usr/lib/kw-android/kw-wallpaper.dex" | sha256sum -c --status ||
	die "kw-wallpaper.dex: not the pinned dex (sha256 $dex_sha256); rebuild it from src/KwWallpaper.java"
w=$S/product/media/wallpaper
install -d -m 0755 -o 0 -g 0 "$w"
python3 -I "$tools/wallpaper.py" dawn "$w/kw-light.png"
python3 -I - "$S/system/framework/framework-res.apk" "$work/aosp-wallpaper.png" <<'EOF'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z, open(sys.argv[2], "wb") as o:
    o.write(z.read("res/drawable-sw720dp-nodpi-v13/default_wallpaper.png"))
EOF
python3 -I "$tools/wallpaper.py" crop "$work/aosp-wallpaper.png" "$w/kw-dark.png" 1046 420 1114 1980
python3 -I "$tools/rro.py" "$here/overlays/deskclock.xml" "$work/kw-deskclock.apk"
python3 -I "$tools/apk.py" sign "$key" v2,v3 "$work/kw-deskclock.apk" "$S/product/overlay/kw-deskclock.apk"
chmod 0644 "$w/kw-light.png" "$w/kw-dark.png" "$S/product/overlay/kw-deskclock.apk"
looklabels=(/product/media/wallpaper /product/media/wallpaper/kw-light.png /product/media/wallpaper/kw-dark.png
	/product/overlay/kw-deskclock.apk)
python3 -I -c 'import hashlib, json, sys; s = sys.argv[2]; json.dump({p: hashlib.sha256(open(s + p, "rb").read()).hexdigest() for p in sys.argv[3:]}, open(sys.argv[1], "w"), indent=1)' \
	"$work/looks.json" "$S" "${looklabels[@]:1}"

# 12. SELinux labels of the files and folders the build put in (the policy
# is loaded: init's selinux_setup); the rest keep the input's. Their owner is
# root, their modes 0644 and 0755 (umask, install_tree). /usr holds the
# image's kw files (kw-init, kw-distro, kw-image, kw-android), /usr/local is
# the image's alone in the overlay root.
say "12 labels"
mapfile -t added < <(cd "$here/rootfs" && find . -type f ! -name '*.license' -printf '/%P\n' | LC_ALL=C sort)
python3 -I - "$S" "${added[@]}" "${newdirs[@]}" -- "${applabels[@]}" "${looklabels[@]}" <<'EOF'
import os, sys
s = sys.argv[1]
sep = sys.argv.index("--")
added, apps = sys.argv[2:sep], sys.argv[sep + 1:]
L = {p: "vendor_configs_file" if p.startswith("/vendor/") else "system_file" for p in added}
L.update({p: "system_file" for p in apps})
L.update({"/system/bin/init": "init_exec", "/usr/lib/kw-android/netbpfload": "bpfloader_exec",
          "/system/etc/cgroups.json": "system_file"})
L.update({p: "system_file" for p in ("/usr/lib/kw-distro", "/usr/local/sbin/kw-init")})
for p, t in sorted(L.items()):
    os.setxattr(s + p, "security.selinux", f"u:object_r:{t}:s0\0".encode())
print("labelled", len(L), "paths")
EOF

# 13. cgroups.json: every v1 controller optional, as memory already is.
say "13 cgroups.json"
python3 -I -c 'import json, sys; p = sys.argv[1]; j = json.load(open(p)); [c.__setitem__("Optional", True) for c in j["Cgroups"]]; open(p, "w").write(json.dumps(j, indent=2) + "\n")' \
	"$S/system/etc/cgroups.json"

if [ "${KW_ANDROID_LITE:-0}" = 1 ]; then
	prop=
	for p in "$S/product/etc/build.prop" "$S/product/build.prop"; do
		if [ -f "$p" ]; then prop=$p; break; fi
	done
	if [ -z "$prop" ]; then
		prop="$S/product/etc/build.prop"
		install -d -m 0755 -o 0 -g 0 "$S/product/etc"
		: > "$prop"
		chmod 0644 "$prop"
		python3 -I -c 'import os, sys; os.setxattr(sys.argv[1], "security.selinux", b"u:object_r:system_file:s0\0")' "$prop"
	fi
	python3 -I - "$prop" <<'EOF'
import sys
p = sys.argv[1]
want = [("ro.config.low_ram", "true"), ("ro.hwui.texture_cache_size", "24")]
lines = open(p, encoding="utf-8").read().splitlines()
seen = set()
out = []
for line in lines:
    k = line.split("=", 1)[0].strip() if "=" in line and not line.lstrip().startswith("#") else None
    rep = next((f"{wk}={wv}" for wk, wv in want if wk == k), None)
    if rep is not None:
        if k not in seen:
            out.append(rep)
            seen.add(k)
    else:
        out.append(line)
for wk, wv in want:
    if wk not in seen:
        out.append(f"{wk}={wv}")
open(p, "w", encoding="utf-8").write("\n".join(out) + "\n")
EOF
	echo "lite: configured low_ram and texture_cache_size=24 in /${prop#"$S"/}"
fi

# 14. The image id, from the root as it is now.
say "14 image id"
id=$(python3 -I "$tools/tree-id.py" "$S" "android-$ANDROID_VERSION")
echo "$id" > "$S/usr/lib/kw-image"
python3 -I -c 'import os, sys; os.setxattr(sys.argv[1], "security.selinux", b"u:object_r:system_file:s0\0")' "$S/usr/lib/kw-image"
uuid=$(uuid_of "$id")
du -sb "$S" | awk '{ printf "stage: %d B (%.1f MiB)\n", $1, $1 / 1048576 }'
echo "image id $id, uuid $uuid"

# 15. One tar of the stage: sorted, fixed times, numeric owners, every xattr.
say "15 tar"
tar --sort=name --format=pax --pax-option=delete=atime,delete=ctime --mtime=@"$ANDROID_EPOCH" --numeric-owner \
	--xattrs --xattrs-include='*' -C "$S" -cf "$work/android.tar" .

# 16. The erofs, checked: fsck, and its extraction is the stage.
say "16 mkfs.erofs"
rm -f "$img" "$img.tmp" "$img.sha256" "$out/android.id" "$out/image.json"
# lib/image.sh's distro_erofs makes it: restore-files, then warm-files, first
# (as its boot-files and warm-files), then the rest. $KW_BOOT_FILES is emptied:
# its Debian defaults name files this image does not have. A first, throwaway
# run of mkfs.erofs finds the metadata zone's size when the lists are not empty.
unset KW_DISTRO_TRACE KW_DISTRO_HINT
export KW_DISTRO_OUT="$work/layout" KW_DISTRO_DIR="$work/layout/lists"
mkdir -p "$KW_DISTRO_DIR"
cp "$here/restore-files" "$KW_DISTRO_DIR/boot-files"
cp "$here/warm-files" "$KW_DISTRO_DIR/warm-files"
. "$guest/lib/image.sh"
KW_BOOT_FILES=
KW_EROFS_OPTS="$KW_EROFS_OPTS --workers=${JOBS:-$(nproc)}" distro_erofs android "$work/android.tar" "$uuid" "$ANDROID_EPOCH" "$erofs"
mv "$distro_out/android.erofs.tmp" "$img.tmp"
"$erofs/fsck.erofs" "$img.tmp" >/dev/null || { "$erofs/fsck.erofs" "$img.tmp"; exit 1; }
rm -rf "$work/x"
"$erofs/fsck.erofs" --extract="$work/x" --preserve --xattrs "$img.tmp" >/dev/null
# fsck.erofs gives a file its owner after its xattrs, and the chown clears
# security.capability: a file the stage gives one is extracted again on its
# own, without its owner, and the copy's capability set on the extraction.
while IFS= read -r p; do
	rm -f "$work/cap"
	"$erofs/fsck.erofs" --extract="$work/cap" --path="/$p" --no-preserve-owner --xattrs "$img.tmp" >/dev/null
	python3 -I -c 'import os, sys; n = "security.capability"; os.setxattr(sys.argv[2], n, os.getxattr(sys.argv[1], n))' \
		"$work/cap" "$work/x/$p" || die "android.erofs: /$p has no security.capability"
done < <(cd "$S" && find . -type f -printf '%P\n' | python3 -I -c 'import os, sys
for p in sys.stdin.read().splitlines():
    if "security.capability" in os.listxattr(p): print(p)')
rm -f "$work/cap"
back=$(python3 -I "$tools/tree-id.py" "$work/x" "android-$ANDROID_VERSION")
[ "$back" = "$id" ] || die "android.erofs does not read back as the stage: its id is $back, the stage's $id"
rm -rf "$work/x"
distro_hint "$img.tmp" android "$id" "$erofs" "$distro_out/android.boot" "$mzblocks" "$distro_out/android.warm"
"$erofs/fsck.erofs" "$img.tmp" >/dev/null || die "android.erofs is broken by its header"
if [ "${KW_ANDROID_TRACE:-0}" = 1 ]; then
	# The same tree, uncompressed and with no inline data, so that every file's
	# data has blocks of its own (tools/erofs-trace.py).
	rm -f "$out/android-trace.erofs"
	"$erofs/mkfs.erofs" --quiet --tar=f -L kwroot -U "$uuid" -T "$ANDROID_EPOCH" --mkfs-time --preserve-mtime \
		-Enoinline_data "$out/android-trace.erofs" "$work/android.tar"
	"$erofs/fsck.erofs" "$out/android-trace.erofs" >/dev/null || die "android-trace.erofs is broken"
	owned "$out/android-trace.erofs"
fi
mv "$img.tmp" "$img"
sha=$(sha256sum "$img" | cut -d' ' -f1)
bytes=$(stat -c %s "$img")
echo "$sha  android.erofs" > "$img.sha256"
python3 -I - "$out/image.json" "$id" "$bytes" "$sha" "$ANDROID_EPOCH" "$uuid" "$KW_EROFS_COMPRESS $KW_EROFS_OPTS" \
	"$ANDROID_ZIP_NAME" "$ANDROID_URL" "$ANDROID_SIZE" "$ANDROID_SHA256" "$ANDROID_MEMBER" "$ANDROID_MEMBER_SIZE" \
	"$ANDROID_MEMBER_SHA256" "$patches" "${removed[*]}" "${apps[*]}" "${kept[*]}" "${capex[*]}" "$work/trim.json" \
	"$work/apex-cut.txt" "$work/apk.json" "$test_key" "$work/looks.json" "$(printf '%s\n' ${preopt[@]+"${preopt[@]}"})" <<'EOF'
import json, sys
(out, id_, n, sha, epoch, uuid, erofs, zname, zurl, zbytes, zsha, mname, mbytes, msha, patches, removed, apps, repacked,
 capex, tc, apexcut, apk, test_key, looks, preopt) = sys.argv[1:]
tc, apk = json.load(open(tc)), json.load(open(apk))
cut = {}
for line in filter(None, open(apexcut).read().splitlines()):
    a, _, f = line.partition(":")
    cut.setdefault(a, []).append(f)
j = {"id": id_, "file": "android.erofs", "bytes": int(n), "sha256": sha, "epoch": int(epoch), "uuid": uuid, "erofs": erofs,
     "input": {"zip": {"name": zname, "url": zurl, "bytes": int(zbytes), "sha256": zsha},
               "member": {"name": mname, "bytes": int(mbytes), "sha256": msha}},
     "patches": json.loads(patches), "removed": removed.split() + tc["removed"], "apps": apps.split(),
     "removedPackages": sorted({p for ps in tc["packages"].values() for p in ps}), "edited": tc["edited"],
     "apexRepacked": repacked.split(), "apexPayloadCut": cut, "capexExpanded": capex.split(),
     "apkEdited": [a["path"] for a in apk["apks"]], "looks": json.load(open(looks)), "certificate": apk["certificate"],
     "preopt": preopt.splitlines(), "testKey": test_key == "true"}
open(out, "w").write(json.dumps(j, indent=2) + "\n")
EOF
# The id, written last: it says the image is complete.
echo "$id" > "$out/android.id"
owned "$img" "$img.sha256" "$out/image.json" "$out/android.id"
if [ "${KW_ANDROID_KEEP:-0}" = 1 ]; then
	echo "kept: $work"
else
	rm -rf "${work:?}"
fi
say "done: $img, $id, $bytes B, sha256 $sha"
