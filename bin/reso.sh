#!/system/bin/sh
# =============================================================================
# Reso backend - per-game rendering downscale via Android Game Mode interventions.
# Fork of Custom Game Resolutions by sazwinters. Maintainer: KERVIII.
#
# Never touches global display state (no wm size / wm density).
# Every command prints ONE line of JSON. Input is validated before use.
# =============================================================================

MODDIR="${RESO_MODDIR:-${0%/*}/..}"
DATA="${RESO_DATA:-/data/adb/reso}"
CFG="$DATA/games.conf"        # pkg|mode|factor|enabled   (user choices)
OWNED="$DATA/owned.list"      # pkg|factor                (what Reso wrote to the system)
SET="$DATA/settings.conf"     # key=value
LOG="$DATA/reso.log"
DB="$MODDIR/bin/games.list"   # pkg|recommended tier
VERSION="$(grep -m1 '^version=' "$MODDIR/module.prop" 2>/dev/null | cut -d= -f2)"
FACTORS=" 0.90 0.80 0.70 0.60 0.50 0.45 0.40 0.35 0.30 "
UPS=" 1.11 1.25 1.43 1.67 2.00 "   # inverse of DOWNSCALE_90/80/70/60/50
UI="$DATA/ui.conf"                 # appearance prefs (single line, validated)
STATIC="$DATA/static.cache"        # per-boot cache of slow, static facts (root kind, device, screen, ...)
PROBE="$DATA/probe.cache"          # per-boot cache of the upscale probe (dumpsys platform_compat is slow)

mkdir -p "$DATA" 2>/dev/null
touch "$CFG" "$OWNED" "$SET" 2>/dev/null

# ---------------------------------------------------------------- helpers ----
json_str() { printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr '\n\r\t' '   '; }

setting() { # key default
    _v=$(grep -m1 "^$1=" "$SET" 2>/dev/null | cut -d= -f2)
    [ -n "$_v" ] && printf '%s' "$_v" || printf '%s' "$2"
}

log() { # level msg
    [ "$(setting logging 1)" = "0" ] && [ "$1" != "ERR" ] && return 0
    if [ -f "$LOG" ] && [ "$(wc -c < "$LOG" 2>/dev/null || echo 0)" -gt 65536 ]; then
        mv "$LOG" "$LOG.old" 2>/dev/null
    fi
    printf '[%s] %s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$1" "$2" >> "$LOG" 2>/dev/null
}

valid_pkg() {
    case "$1" in
        ''|*[!A-Za-z0-9._]*|.*|*.|*..*|[0-9]*) return 1 ;;
        *.*) [ "${#1}" -le 200 ] ;;
        *) return 1 ;;
    esac
}

valid_factor() { case "$FACTORS" in *" $1 "*) return 0 ;; esac; return 1; }
valid_up() { case "$UPS" in *" $1 "*) return 0 ;; esac; return 1; }
boot_id() { cat /proc/sys/kernel/random/boot_id 2>/dev/null; }
down_id() { printf 'DOWNSCALE_%s' "${1#0.}"; }
is_up() { case "$1" in 1.*|[2-9].*) return 0 ;; esac; return 1; }
up_id() { case "$1" in 1.11) echo DOWNSCALE_90 ;; 1.25) echo DOWNSCALE_80 ;; 1.43) echo DOWNSCALE_70 ;; 1.67) echo DOWNSCALE_60 ;; 2.00) echo DOWNSCALE_50 ;; esac; }
norm() { printf '%s' "$1" | sed 's/0*$//;s/\.$//'; }
esc_ml() { while IFS= read -r _l; do printf '%s\\n' "$(printf '%s' "$_l" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | tr '\t\r' '  ')"; done; }

sdk() { getprop ro.build.version.sdk; }

has_game_svc() { cmd game help >/dev/null 2>&1; }

installed() { # exact package present for the current user
    pm list packages 2>/dev/null | grep -qx "package:$1"
}

cfg_line() { grep -m1 "^$1|" "$CFG" 2>/dev/null; }
owned_factor() { grep -m1 "^$1|" "$OWNED" 2>/dev/null | cut -d'|' -f2; }

rewrite() { # file pkg [newline]  -> drop pkg, append newline if given
    _t="$1.tmp"
    grep -v "^$2|" "$1" > "$_t" 2>/dev/null
    [ -n "$3" ] && printf '%s\n' "$3" >> "$_t"
    mv "$_t" "$1"
}

native_res() { # prints "WxH" of the physical panel (read-only, no wm)
    dumpsys display 2>/dev/null | grep -m1 -o 'real [0-9]* x [0-9]*' | sed 's/real \([0-9]*\) x \([0-9]*\)/\1x\2/'
}

root_kind() {
    if [ -d /data/adb/ksu ] || command -v ksud >/dev/null 2>&1; then
        _v=$(ksud --version 2>/dev/null | head -n1); printf 'KernelSU|%s' "$_v"
    elif [ -d /data/adb/ap ] || command -v apd >/dev/null 2>&1; then
        _v=$(apd --version 2>/dev/null | head -n1); printf 'APatch|%s' "$_v"
    elif command -v magisk >/dev/null 2>&1 || [ -d /data/adb/magisk ]; then
        _v=$(magisk -v 2>/dev/null | head -n1); printf 'Magisk|%s' "$_v"
    else
        printf 'Unknown|'
    fi
}

# ------------------------------------------------------- core operations ----
# true if some "scal..." line of stdin carries a number equal to $1 (ROMs print 0.6, not 0.60)
scale_in() {
    _t=$(norm "$1")
    grep -i 'scal' | grep -o '[0-9]*\.[0-9][0-9]*' | while read -r _v; do
        [ "$(norm "$_v")" = "$_t" ] && echo y
    done | grep -q y
}

up_supported() {
    _d=$(dumpsys platform_compat 2>/dev/null)
    printf '%s' "$_d" | grep -q 'DOWNSCALED_INVERSE' && printf '%s' "$_d" | grep -q 'DOWNSCALE_50'
}

probe_cached() { # true | false | null (not probed yet this boot)
    if [ -f "$PROBE" ] && [ "$(head -n1 "$PROBE")" = "$(boot_id)" ]; then
        [ "$(tail -n1 "$PROBE")" = "1" ] && echo true || echo false
    else echo null; fi
}
probe_ok() { # cached probe, runs it once if needed
    [ "$(probe_cached)" = null ] && cmd_probe >/dev/null
    [ "$(probe_cached)" = true ]
}
compat_on() { dumpsys platform_compat 2>/dev/null | grep "$1" | grep -qE "$2(=|: ?)true"; }

reset_compat() { for _n in DOWNSCALE_90 DOWNSCALE_80 DOWNSCALE_70 DOWNSCALE_60 DOWNSCALE_50 DOWNSCALE_45 DOWNSCALE_40 DOWNSCALE_35 DOWNSCALE_30 DOWNSCALED_INVERSE; do am compat reset "$_n" "$1" >/dev/null 2>&1; done; }

# Downscale: Game Mode interventions. Echo "via"; return 0 when written.
do_apply() { # pkg factor
    _pkg="$1"; _f="$2"; _via=""
    is_up "$(owned_factor "$_pkg")" && reset_compat "$_pkg"
    if ! has_game_svc; then
        # ROM without Game Mode (no `cmd game`): the per-app compat change is the only per-app downscale left.
        reset_compat "$_pkg"
        _o=$(am compat enable "$(down_id "$_f")" "$_pkg" 2>&1)
        case "$_o" in *nknown*|*nvalid*|*annot*|*rror*|*xception*) log ERR "am compat: $_o"; return 1 ;; esac
        printf 'am compat'; return 0
    fi
    if has_game_svc; then
        _ok=0
        for _m in 2 3; do
            cmd game set --mode "$_m" --downscale "$_f" "$_pkg" >/dev/null 2>&1 && _ok=1
        done
        [ "$_ok" = 1 ] && _via="cmd game"
    fi
    # Original v1 mechanism, kept: persistent overlay read by GameManagerService.
    _ov="mode=1,downscaleFactor=$_f:mode=2,downscaleFactor=$_f:mode=3,downscaleFactor=$_f"
    if device_config put game_overlay "$_pkg" "$_ov" >/dev/null 2>&1; then
        [ -z "$_via" ] && _via="device_config" || _via="$_via + device_config"
    fi
    [ -z "$_via" ] && return 1
    has_game_svc && cmd game mode performance "$_pkg" >/dev/null 2>&1
    printf '%s' "$_via"
}

# Upscale (experimental): per-app compat change DOWNSCALE_xx + DOWNSCALED_INVERSE inverts the compat scale.
do_apply_up() { # pkg factor
    _pkg="$1"; _id=$(up_id "$2")
    [ -z "$_id" ] && return 1
    if has_game_svc; then
        cmd game reset "$_pkg" >/dev/null 2>&1
        cmd game mode standard "$_pkg" >/dev/null 2>&1   # Game Mode resets compat ids on mode change: do it first
    fi
    device_config delete game_overlay "$_pkg" >/dev/null 2>&1
    reset_compat "$_pkg"
    _o=$(am compat enable "$_id" "$_pkg" 2>&1; am compat enable DOWNSCALED_INVERSE "$_pkg" 2>&1)
    case "$_o" in *nknown*|*nvalid*|*annot*|*rror*|*xception*) log ERR "am compat: $_o"; reset_compat "$_pkg"; return 1 ;; esac
    printf 'am compat'
}

apply_any() { if is_up "$2"; then do_apply_up "$1" "$2"; else do_apply "$1" "$2"; fi; }

do_verify() { # pkg factor -> 0 if the system itself reports it
    if is_up "$2"; then
        compat_on "$(up_id "$2")" "$1" && compat_on DOWNSCALED_INVERSE "$1"
        return
    fi
    has_game_svc || { compat_on "$(down_id "$2")" "$1"; return; }
    cmd game list-configs "$1" 2>/dev/null | scale_in "$2" && return 0
    dumpsys game 2>/dev/null | grep -A14 -F "$1" | scale_in "$2"
}

do_restore_sys() { # pkg : revert only what Reso wrote
    _pkg="$1"
    if is_up "$(owned_factor "$_pkg")" || ! has_game_svc; then reset_compat "$_pkg"; fi
    if has_game_svc; then
        cmd game reset "$_pkg" >/dev/null 2>&1
        cmd game mode standard "$_pkg" >/dev/null 2>&1
    fi
    device_config delete game_overlay "$_pkg" >/dev/null 2>&1
    rewrite "$OWNED" "$_pkg"
}

# Make the system match: explicit enabled configs + (optionally) recommended tiers.
reconcile() {
    [ "$(sdk)" -ge 31 ] 2>/dev/null || { log WARN "SDK $(sdk) < 31, game interventions unavailable"; return 0; }
    _want="$DATA/want.tmp"; : > "$_want"
    while IFS='|' read -r p m f e _; do
        [ -n "$p" ] && [ "$e" = "1" ] && printf '%s|%s\n' "$p" "$f" >> "$_want"
    done < "$CFG"
    if [ "$(setting recommended 1)" = "1" ]; then
        _inst=$(pm list packages 2>/dev/null)
        while IFS='|' read -r p f; do
            [ -z "$p" ] && continue
            cfg_line "$p" >/dev/null && continue
            printf '%s\n' "$_inst" | grep -qx "package:$p" && printf '%s|%s\n' "$p" "$f" >> "$_want"
        done < "$DB"
    fi
    while IFS='|' read -r p f; do
        [ -z "$p" ] && continue
        grep -q "^$p|" "$_want" || { do_restore_sys "$p"; log INFO "restored $p"; }
    done < "$OWNED"
    while IFS='|' read -r p f; do
        [ -z "$p" ] && continue
        [ "$(owned_factor "$p")" = "$f" ] && continue
        if _via=$(apply_any "$p" "$f"); then
            rewrite "$OWNED" "$p" "$p|$f"; log INFO "applied $p x$f via $_via"
        else
            log ERR "apply failed $p x$f"
        fi
    done < "$_want"
    rm -f "$_want"
}

# ------------------------------------------------------------- commands ----
static_info() { # slow facts, computed once per boot
    _key="$(boot_id)|$VERSION"
    if [ -f "$STATIC" ] && [ "$(head -n1 "$STATIC")" = "$_key" ]; then tail -n +2 "$STATIC"; return 0; fi
    IFS='|' read -r rk rv <<EOF
$(root_kind)
EOF
    _gs=false; has_game_svc && _gs=true
    _ds=false; [ "$(sdk)" -ge 31 ] 2>/dev/null && _ds=true
    _frag=$(printf '"root":{"kind":"%s","version":"%s"},"android":{"release":"%s","sdk":%s},"device":"%s","native":"%s","gameService":%s,"downscaleOk":%s' \
        "$rk" "$(json_str "$rv")" "$(json_str "$(getprop ro.build.version.release)")" "$(sdk | grep -E '^[0-9]+$' || echo 0)" \
        "$(json_str "$(getprop ro.product.model)")" "$(native_res)" "$_gs" "$_ds")
    printf '%s\n%s\n' "$_key" "$_frag" > "$STATIC.tmp" && mv "$STATIC.tmp" "$STATIC"
    printf '%s\n' "$_frag"
}

up_reason() {
    if [ "$1" = true ]; then printf '%s' "Experimental. Uses the per-app compat change DOWNSCALED_INVERSE together with DOWNSCALE_xx. Not verified on every ROM: Reso reports what the system confirms."
    elif [ "$1" = null ]; then printf '%s' "Checking whether this ROM supports it…"
    else printf '%s' "This ROM does not expose the per-app compat change DOWNSCALED_INVERSE (checked with dumpsys platform_compat), and Game Mode only defines downscale factors. Reso will not fake upscaling with wm size/density or viewport tricks."; fi
}

cmd_info() {
    _up=$(probe_cached); _uid=$(id -u 2>/dev/null)
    printf '{"version":"%s","uid":%s,%s,' "$(json_str "$VERSION")" "${_uid:--1}" "$(static_info)"
    printf '"caps":{"downscale":%s,"upscale":%s,"upscaleReason":"%s","factors":[0.90,0.80,0.70,0.60,0.50,0.45,0.40,0.35,0.30],"upFactors":[1.11,1.25,1.43,1.67,2.00]}}\n' \
        "$(static_info | grep -o '"downscaleOk":[a-z]*' | cut -d: -f2)" "$_up" "$(json_str "$(up_reason "$_up")")"
}

cmd_probe() { # slow (dumpsys platform_compat); cached per boot; the UI calls it in the background
    if [ "$(probe_cached)" = null ]; then
        _p=0; [ "$(sdk)" -ge 31 ] 2>/dev/null && up_supported && _p=1
        printf '%s\n%s\n' "$(boot_id)" "$_p" > "$PROBE.tmp" && mv "$PROBE.tmp" "$PROBE"
    fi
    _v=$(probe_cached)
    printf '{"upscale":%s,"reason":"%s"}\n' "$_v" "$(json_str "$(up_reason "$_v")")"
}

cmd_bundle() { # everything the first screen needs, in ONE root call
    printf '{"info":%s,"state":%s,"prefs":"%s"}\n' "$(cmd_info)" "$(cmd_state)" "$(head -n1 "$UI" 2>/dev/null | tr -cd 'A-Za-z0-9=,._-')"
}

# ------------------------------------------------------------ discovery ----
# cmd/pm pass their stdout descriptor to system_server, which SELinux normally forbids from
# writing files under /data/adb. So NEVER redirect them to a file: always capture via $(...) (a pipe).
NL='
'
SYS_LIST="${RESO_PKGLIST:-/data/system/packages.list}"

current_user() {
    _u=$(am get-current-user </dev/null 2>/dev/null)
    case "$_u" in ''|*[!0-9]*) _u=0 ;; esac
    printf '%s' "$_u"
}

try_list() { # label command... -> sets RECS; returns 0 only if the command really succeeded
    _label=$1; shift
    _raw=$("$@" </dev/null 2>&1); _rc=$?
    RECS=$(printf '%s\n' "$_raw" | grep '^package:')
    _n=0; [ -n "$RECS" ] && _n=$(printf '%s\n' "$RECS" | grep -c .)
    _err=$(printf '%s\n' "$_raw" | grep -v '^package:' | grep -m1 . | cut -c1-160 | tr -cd 'A-Za-z0-9 ._:=()/,-')
    ATT="$ATT${ATT:+,}{\"cmd\":\"$_label\",\"exit\":$_rc,\"records\":$_n,\"error\":\"$_err\"}"
    [ "$_rc" = 0 ] || { RECS=""; return 1; }
    [ "$_n" -gt 0 ] && return 0
    [ -z "$_err" ]      # clean exit, no output, no error text = genuinely empty
}

list_class() { # label flags need_records(1|0) -> sets RECS
    _cl=$1; _fl=$2; _need=$3
    for _try in cmdu pmu cmd pm; do
        case "$_try" in
            cmdu) try_list "cmd-user-$_cl" cmd package list packages $_fl --user "$USR" ;;
            pmu)  try_list "pm-user-$_cl" pm list packages $_fl --user "$USR" ;;
            cmd)  try_list "cmd-$_cl" cmd package list packages $_fl ;;
            pm)   try_list "pm-$_cl" pm list packages $_fl ;;
        esac || continue
        [ "$_need" = 1 ] && [ -z "$RECS" ] && continue
        return 0
    done
    RECS=""; return 1
}

names() { printf '%s\n' "$1" | sed -e 's/^package://' -e 's/[[:space:]].*$//'; }

cmd_scan() {
    USR=$(current_user); ATT=""
    _partial=0; _source=pm; _cu=0; _cs=0; _all=""; _ur=""; _sr=""; _u=""; _s=""
    if list_class all --show-versioncode 1 || list_class all-nover "" 1; then _all=$RECS; fi
    if list_class user -3 0; then _cu=1; _ur=$RECS; _u=$(names "$RECS"); fi
    if [ "$_cu" = 0 ] || [ -z "$_all" ]; then
        if list_class system -s 0; then _cs=1; _sr=$RECS; _s=$(names "$RECS"); fi
    fi
    if [ -z "$_all" ]; then    # full list failed: rebuild it from the filtered lists
        _all="$_ur$NL$_sr"; _source=filtered
        { [ "$_cu" = 1 ] && [ "$_cs" = 1 ]; } || _partial=1
    fi
    if ! printf '%s\n' "$_all" | grep -q '^package:'; then   # last resort: plain file, no Binder
        _all=$(cat "$SYS_LIST" 2>/dev/null | grep . | sed -e 's/ .*$//' -e 's/^/package:/')
        _k=$(printf '%s\n' "$_all" | grep -c '^package:')
        ATT="$ATT${ATT:+,}{\"cmd\":\"packages.list\",\"exit\":0,\"records\":$_k,\"error\":\"\"}"
        _partial=1; _source=packages.list
    fi

    _ul="$NL$_u$NL"; _sl="$NL$_s$NL"; _seen="$NL"; _o=""; _c=""
    _n=0; _nu=0; _skip=0; _dup=0
    while IFS= read -r _l; do
        case "$_l" in package:*) ;; *) continue ;; esac
        _p=${_l#package:}; _p=${_p%% *}
        valid_pkg "$_p" || { _skip=$((_skip+1)); continue; }
        case "$_seen" in *"$NL$_p$NL"*) _dup=$((_dup+1)); continue ;; esac
        _seen="$_seen$_p$NL"
        case "$_l" in *versionCode:*) _v=${_l##*versionCode:}; _v=${_v%% *} ;; *) _v=0 ;; esac
        case "$_v" in ''|*[!0-9]*) _v=0 ;; esac
        _f=3   # 1 = user, 0 = system, 3 = unknown
        if [ "$_cu" = 1 ]; then case "$_ul" in *"$NL$_p$NL"*) _f=1 ;; *) _f=0 ;; esac
        elif [ "$_cs" = 1 ]; then case "$_sl" in *"$NL$_p$NL"*) _f=0 ;; *) _f=1 ;; esac
        fi
        [ "$_f" = 1 ] && _nu=$((_nu+1))
        _n=$((_n+1)); _o="$_o$_c[\"$_p\",$_v,$_f]"; _c=","
    done <<EOF
$_all
EOF
    if [ "$_n" = 0 ]; then
        log ERR "scan failed: [$ATT]"
        printf '{"ok":false,"code":"scan","message":"Every package discovery method failed. Use Copy diagnostics for details.","attempts":[%s]}\n' "$ATT"
        return
    fi
    _pt=false; [ "$_partial" = 1 ] && { _pt=true; log WARN "partial scan via $_source: [$ATT]"; }
    log INFO "scan: total=$_n user=$_nu source=$_source skipped=$_skip duplicates=$_dup"
    printf '{"ok":true,"partial":%s,"pkgs":[%s],"stats":{"total":%s,"user":%s,"androidUser":%s,"source":"%s","skipped":%s,"duplicates":%s},"attempts":[%s]}\n' \
        "$_pt" "$_o" "$_n" "$_nu" "$USR" "$_source" "$_skip" "$_dup" "$ATT"
}
cmd_pkgs() { # all|user  -> JSON array of package names
    case "$1" in user) _a="-3" ;; *) _a="" ;; esac
    _out="["; _c=""
    for _p in $(pm list packages $_a 2>/dev/null | sed 's/^package://' | grep -E '^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$'); do
        _out="$_out$_c\"$_p\""; _c=","
    done
    printf '%s]\n' "$_out"
}

cmd_state() { # saved configs + owned, as JSON
    _o="{\"configs\":["; _c=""
    while IFS='|' read -r p m f e _; do
        [ -n "$p" ] && [ -n "$e" ] && { _o="$_o$_c{\"p\":\"$p\",\"m\":\"$m\",\"f\":$f,\"e\":$e}"; _c=","; }
    done < "$CFG"
    _o="$_o],\"owned\":["; _c=""
    while IFS='|' read -r p f _; do
        [ -n "$p" ] && [ -n "$f" ] && { _o="$_o$_c{\"p\":\"$p\",\"f\":$f}"; _c=","; }
    done < "$OWNED"
    printf '%s],"settings":%s}\n' "$_o" "$(settings_json)"
}

cmd_apply() { # pkg mode factor
    _pkg="$1"; _mode="$2"; _f="$3"
    valid_pkg "$_pkg" || { printf '{"ok":false,"code":"invalid","message":"Invalid package name."}\n'; return; }
    case "$_mode" in
        downscale) valid_factor "$_f" || { printf '{"ok":false,"code":"invalid","message":"Unsupported scale. Allowed: 0.90 0.80 0.70 0.60 0.50 0.45 0.40 0.35 0.30."}\n'; return; } ;;
        upscale)
            valid_up "$_f" || { printf '{"ok":false,"code":"invalid","message":"Unsupported upscale. Allowed: 1.11 1.25 1.43 1.67 2.00."}\n'; return; }
            probe_ok || { printf '{"ok":false,"code":"unsupported","message":"Upscale is unavailable: this ROM does not expose DOWNSCALED_INVERSE. Nothing was changed."}\n'; return; } ;;
        *) printf '{"ok":false,"code":"invalid","message":"Unknown mode."}\n'; return ;;
    esac
    [ "$(sdk)" -ge 31 ] 2>/dev/null || { printf '{"ok":false,"code":"unsupported","message":"Needs Android 12 or newer."}\n'; return; }
    installed "$_pkg" || { printf '{"ok":false,"code":"missing","message":"That app is not installed."}\n'; return; }

    _prev=$(cfg_line "$_pkg")
    rewrite "$CFG" "$_pkg" "$_pkg|$_mode|$_f|1"
    if _via=$(apply_any "$_pkg" "$_f"); then
        rewrite "$OWNED" "$_pkg" "$_pkg|$_f"
        _extra=""; is_up "$_f" && _extra=" Restart the game to see it."
        if do_verify "$_pkg" "$_f"; then
            log INFO "apply $_pkg $_mode x$_f via $_via (verified)"
            printf '{"ok":true,"verified":true,"via":"%s","message":"Applied and confirmed by the system.%s"}\n' "$_via" "$_extra"
        else
            log WARN "apply $_pkg $_mode x$_f via $_via (written, not confirmed)"
            printf '{"ok":true,"verified":false,"via":"%s","message":"Written, but the system did not report it back. Open Diagnostics for the raw response."}\n' "$_via"
        fi
    else
        # roll the saved choice back so the UI never shows a setting that was not applied
        if [ -n "$_prev" ]; then rewrite "$CFG" "$_pkg" "$_prev"; else rewrite "$CFG" "$_pkg"; fi
        log ERR "apply failed $_pkg $_mode x$_f"
        printf '{"ok":false,"code":"failed","message":"The system rejected the change. Nothing was applied."}\n'
    fi
}

cmd_toggle() { # pkg 0|1
    valid_pkg "$1" || { printf '{"ok":false,"code":"invalid","message":"Invalid package name."}\n'; return; }
    case "$2" in 0|1) ;; *) printf '{"ok":false,"code":"invalid","message":"Invalid value."}\n'; return ;; esac
    _l=$(cfg_line "$1")
    [ -z "$_l" ] && { printf '{"ok":false,"code":"missing","message":"No saved setting for this game."}\n'; return; }
    _m=$(printf '%s' "$_l" | cut -d'|' -f2); _f=$(printf '%s' "$_l" | cut -d'|' -f3)
    if [ "$2" = "1" ]; then cmd_apply "$1" "$_m" "$_f"; return; fi
    rewrite "$CFG" "$1" "$1|$_m|$_f|0"
    do_restore_sys "$1"; log INFO "disabled $1"
    printf '{"ok":true,"verified":true,"message":"Disabled. Original behavior restored; your scale is kept."}\n'
}

cmd_restore() { # pkg
    valid_pkg "$1" || { printf '{"ok":false,"code":"invalid","message":"Invalid package name."}\n'; return; }
    rewrite "$CFG" "$1"
    do_restore_sys "$1"; log INFO "restored $1"
    if [ "$(setting recommended 1)" = "1" ] && grep -q "^$1|" "$DB"; then
        rewrite "$CFG" "$1" "$1|downscale|$(grep -m1 "^$1|" "$DB" | cut -d'|' -f2)|0"
    fi
    _chk="clean"; has_game_svc && cmd game list-configs "$1" 2>/dev/null | grep -qi 'downscale' && _chk="residual"
    dumpsys platform_compat 2>/dev/null | grep DOWNSCALED_INVERSE | grep -qE "$1(=|: ?)true" && _chk="residual"
    if [ "$_chk" = "clean" ]; then
        printf '{"ok":true,"verified":true,"message":"Restored to the original configuration."}\n'
    else
        printf '{"ok":true,"verified":false,"message":"Restore sent. The system still lists a downscale entry (may be the ROM default)."}\n'
    fi
}

cmd_restore_all() {
    while IFS='|' read -r p f; do [ -n "$p" ] && do_restore_sys "$p"; done < "$OWNED"
    : > "$CFG"; printf 'recommended=0\n' > "$SET.new"
    grep -v '^recommended=' "$SET" >> "$SET.new"; mv "$SET.new" "$SET"
    log INFO "restore-all"
    printf '{"ok":true,"verified":true,"message":"Everything Reso changed was restored. Recommended tiers are now off."}\n'
}

settings_json() {
    printf '{"recommended":%s,"boot":%s,"all_apps":%s,"logging":%s}' "$(setting recommended 1)" "$(setting boot 1)" "$(setting all_apps 0)" "$(setting logging 1)"
}

lock() { _n=0; while ! mkdir "$DATA/.lock" 2>/dev/null; do _n=$((_n+1)); [ "$_n" -gt 40 ] && { rm -rf "$DATA/.lock"; mkdir "$DATA/.lock" 2>/dev/null; break; }; sleep 0.1 2>/dev/null || sleep 1; done; }
unlock() { rmdir "$DATA/.lock" 2>/dev/null; }

cmd_set() { # key 0|1 : idempotent, atomic, verified. Replies with the settings as stored.
    case "$1" in recommended|boot|all_apps|logging) ;; *) printf '{"ok":false,"code":"invalid","message":"Unknown setting."}\n'; return ;; esac
    case "$2" in 0|1) ;; *) printf '{"ok":false,"code":"invalid","message":"Invalid value."}\n'; return ;; esac
    lock
    _tmp="$SET.$$"
    { grep -v "^$1=" "$SET" 2>/dev/null; printf '%s=%s\n' "$1" "$2"; } > "$_tmp" && mv "$_tmp" "$SET"
    unlock
    if [ "$(setting "$1" x)" != "$2" ]; then
        log ERR "setting $1=$2 did not persist"
        printf '{"ok":false,"code":"failed","message":"Could not save the setting (settings file not writable)."}\n'; return
    fi
    log INFO "setting $1=$2"
    [ "$1" = "recommended" ] && reconcile
    printf '{"ok":true,"verified":true,"message":"Saved.","settings":%s}\n' "$(settings_json)"
}

cmd_boot() { # called from service.sh
    log INFO "boot: sdk=$(sdk) gameService=$(has_game_svc && echo yes || echo no)"
    [ "$(setting boot 1)" = "1" ] && reconcile
    log INFO "boot done"
}

cmd_log() { # n
    case "$1" in ''|*[!0-9]*) _n=80 ;; *) _n=$1 ;; esac
    [ "$_n" -gt 400 ] && _n=400
    printf '{"log":"%s"}\n' "$(tail -n "$_n" "$LOG" 2>/dev/null | esc_ml)"
}

cmd_clearlog() { : > "$LOG"; rm -f "$LOG.old"; printf '{"ok":true,"message":"Log cleared."}\n'; }

cmd_diag() { # pkg : raw system responses, to debug ROM-specific confirmation
    valid_pkg "$1" || { printf '{"ok":false,"code":"invalid","message":"Invalid package name."}\n'; return; }
    _a=$(cmd game list-configs "$1" 2>&1 | head -n 30 | esc_ml)
    _b=$(cmd game list-modes "$1" 2>&1 | head -n 10 | esc_ml)
    _c=$(device_config get game_overlay "$1" 2>&1 | head -n 5 | esc_ml)
    _d=$(dumpsys platform_compat 2>/dev/null | grep -E 'DOWNSCALE' | grep -F "$1" | head -n 6 | cut -c1-300 | esc_ml)
    printf '{"ok":true,"listConfigs":"%s","listModes":"%s","overlay":"%s","compat":"%s"}\n' "$_a" "$_b" "$_c" "$_d"
}

cmd_ui_get() { printf '{"prefs":"%s"}\n' "$(head -n1 "$UI" 2>/dev/null | tr -cd 'A-Za-z0-9=,._-')"; }

cmd_ui_set() { # one line of key=value pairs, validated
    case "$1" in ''|*[!A-Za-z0-9=,._-]*) printf '{"ok":false,"code":"invalid","message":"Invalid preferences."}\n'; return ;; esac
    [ "${#1}" -le 300 ] || { printf '{"ok":false,"code":"invalid","message":"Preferences too long."}\n'; return; }
    printf '%s\n' "$1" > "$UI.tmp" && mv "$UI.tmp" "$UI" && printf '{"ok":true,"message":"Saved."}\n' || printf '{"ok":false,"code":"failed","message":"Could not write preferences."}\n'
}

case "$1" in
    info)        cmd_info ;;
    bundle)      cmd_bundle ;;
    probe)       cmd_probe ;;
    scan)        cmd_scan ;;
    pkgs)        cmd_pkgs "$2" ;;
    state)       cmd_state ;;
    apply)       cmd_apply "$2" "$3" "$4" ;;
    toggle)      cmd_toggle "$2" "$3" ;;
    restore)     cmd_restore "$2" ;;
    restore-all) cmd_restore_all ;;
    set)         cmd_set "$2" "$3" ;;
    boot)        cmd_boot ;;
    log)         cmd_log "$2" ;;
    clearlog)    cmd_clearlog ;;
    diag)        cmd_diag "$2" ;;
    ui-get)      cmd_ui_get ;;
    ui-set)      cmd_ui_set "$2" ;;
    *) printf '{"ok":false,"code":"invalid","message":"Unknown command."}\n'; exit 2 ;;
esac
