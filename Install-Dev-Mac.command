#!/bin/bash
# Quick Tools Pro: installs this folder as the "Quick Tool Pro 2.0 (dev)" panel
# for the current Mac user. No admin password needed. Run it again after
# updating the files (git pull) to refresh the panel. The released panel is not touched.

SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="${QTP_DEST:-$HOME/Library/Application Support/Adobe/CEP/extensions/com.xcmotion.quicktoolpro.dev}"

fail() {
    echo ""
    echo "ERROR: $1"
    echo ""
    read -p "Press Enter to close..." _
    exit 1
}

for need in CSXS/manifest.xml index.html jsx/QuickToolsPro2.0.jsx; do
    [ -f "$SRC/$need" ] || fail "Missing $need next to this script."
done

rm -rf "$DEST" && mkdir -p "$DEST" || fail "Could not create $DEST"
for item in CSXS client icons js jsx index.html; do
    cp -R "$SRC/$item" "$DEST/" || fail "Could not copy $item"
done

# Own ID, debug port and menu name, so it can sit next to the released panel.
MF="$DEST/CSXS/manifest.xml"
sed -e 's/ExtensionBundleId="com\.xcmotion\.quicktoolpro"/ExtensionBundleId="com.xcmotion.quicktoolpro.dev"/' \
    -e 's/ExtensionBundleName="Quick Tools Pro 2\.0"/ExtensionBundleName="Quick Tools Pro 2.0 (dev)"/' \
    -e 's/Id="com\.xcmotion\.quicktoolpro"/Id="com.xcmotion.quicktoolpro.dev.panel"/g' \
    -e 's/Port="8088"/Port="8089"/' \
    -e 's#<Menu>Quick Tool Pro 2\.0</Menu>#<Menu>Quick Tool Pro 2.0 (dev)</Menu>#' \
    "$SRC/CSXS/manifest.xml" > "$MF" || fail "Could not update manifest.xml"
grep -q 'quicktoolpro\.dev\.panel' "$MF" && grep -q '(dev)</Menu>' "$MF" || fail "Could not update manifest.xml"

# Files from a download are blocked until the quarantine flag is removed.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null

# Let After Effects load unsigned panels (CSXS 9 = AE 2019, newer ones included).
for v in $(seq 9 30); do
    defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1 2>/dev/null
done

echo ""
echo "Installed: $DEST"
echo ""
echo "Restart After Effects (or close and reopen the panel), then open:"
echo "  Window > Extensions > Quick Tool Pro 2.0 (dev)"
echo ""
read -p "Press Enter to close..." _
exit 0
