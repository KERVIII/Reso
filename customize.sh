
#!/system/bin/sh
# Reso - customize.sh

SDK=$(getprop ro.build.version.sdk)

ui_print ""
ui_print "  Reso v2.4.0"
ui_print "  Per-game Resolution Manager"
ui_print "  Downscale & Upscale"
ui_print ""
ui_print "  Thank you for installing Reso!"
ui_print "  Configure your games through the built-in WebUI."
ui_print ""

if [ -n "$SDK" ] && [ "$SDK" -lt 31 ] 2>/dev/null; then
    ui_print "! Android 12+ is required for Game Mode interventions."
    ui_print "! Some features may be unavailable."
    ui_print ""
fi

if [ -d /data/adb/modules/custom_game_resolutions ]; then
    ui_print "! Custom Game Resolutions is still installed."
    ui_print "! Remove it to avoid conflicts."
    ui_print ""
fi

set_perm_recursive "$MODPATH" 0 0 0755 0644
set_perm "$MODPATH/service.sh" 0 0 0755
set_perm "$MODPATH/uninstall.sh" 0 0 0755
set_perm "$MODPATH/bin/reso.sh" 0 0 0755

mkdir -p /data/adb/reso

ui_print "- Installation complete!"
ui_print "- Open Modules in your root manager."
ui_print "- Select Reso and open the WebUI."
ui_print "- Choose a game and adjust its resolution."
ui_print "- Reboot is required to apply changes."
ui_print ""
