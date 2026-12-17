#!/system/bin/sh
# Reso - service.sh. One-shot at boot: re-apply saved configs, then exit. No daemon.
MODDIR="${0%/*}"
until [ "$(getprop sys.boot_completed)" = "1" ]; do sleep 5; done
sleep 15
RESO_MODDIR="$MODDIR" sh "$MODDIR/bin/reso.sh" boot >/dev/null 2>&1
exit 0
