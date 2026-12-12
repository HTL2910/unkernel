#!/system/bin/sh
# SPDX-License-Identifier: GPL-2.0-or-later
# Copyright (C) 2026 Aditya Salunkhe
# Configure zram0 swap with lz4 compression at post-fs-data (zz-kw-android.rc).

[ -d /sys/block/zram0 ] || exit 0
[ -b /dev/block/zram0 ] || exit 0

size=$(getprop ro.kw.zram_size)
[ -n "$size" ] || size=536870912
[ "$size" != "0" ] || exit 0

echo 1 > /sys/block/zram0/reset 2>/dev/null || true
echo lz4 > /sys/block/zram0/comp_algorithm 2>/dev/null || true
echo "$size" > /sys/block/zram0/disksize || exit 1
mkswap /dev/block/zram0 >/dev/null || exit 1
swapon /dev/block/zram0 || exit 1
echo "kwzram: enabled ${size}B (lz4) on /dev/block/zram0" > /dev/kmsg
