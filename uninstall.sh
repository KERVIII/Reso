#!/system/bin/sh
# Reso - uninstall.sh
# Reverts only what Reso itself wrote (tracked in /data/adb/reso/owned.list), then removes its data.
# The game service may not be ready this early in boot, so the cleanup is detached, waits for boot,
# runs from a private copy (this module folder is about to be deleted) and exits when finished.
MODDIR="${0%/*}"
DATA=/data/adb/reso
TMP=/data/adb/reso_cleanup
rm -rf "$TMP"; mkdir -p "$TMP/bin" "$TMP/data"
cp "$MODDIR/bin/reso.sh" "$MODDIR/bin/games.list" "$TMP/bin/" 2>/dev/null
cp "$MODDIR/module.prop" "$TMP/" 2>/dev/null
cp "$DATA/owned.list" "$DATA/settings.conf" "$TMP/data/" 2>/dev/null
rm -rf "$DATA"
(
    until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
    sleep 10
    RESO_MODDIR="$TMP" RESO_DATA="$TMP/data" sh "$TMP/bin/reso.sh" restore-all >/dev/null 2>&1
    rm -rf "$TMP"
) >/dev/null 2>&1 &
exit 0
