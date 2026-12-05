#!/bin/bash
# Quick Tools Pro: installs this folder as the "Quick Tool Pro 2.1" panel for
# the current Mac user. No admin password needed. Run it again after updating
# the files (git pull) to refresh the panel. The released 2.0 panel is not touched.
# Earlier installs of this panel (the old "(dev)" one) are removed first.

SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="${QTP_DEST:-$HOME/Library/Application Support/Adobe/CEP/extensions/com.xcmotion.quicktoolpro.v21}"
ID="com.xcmotion.quicktoolpro.v21"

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

# Remove earlier installs of this panel: the old "(dev)" folder, and any other
# folder that already carries the 2.1 ID (two copies would clash).
PARENT="$(dirname "$DEST")"
if [ -d "$PARENT" ]; then
    for d in "$PARENT"/*/; do
        d="${d%/}"
        [ -d "$d" ] || continue
        [ "$d" = "$DEST" ] && continue
        if [ "$(basename "$d")" = "com.xcmotion.quicktoolpro.dev" ] || \
           grep -q "ExtensionBundleId=\"$ID\"" "$d/CSXS/manifest.xml" 2>/dev/null; then
            rm -rf "$d" && echo "Removed old install: $d"
        fi
    done
fi

rm -rf "$DEST" && mkdir -p "$DEST" || fail "Could not create $DEST"
for item in CSXS client icons js jsx index.html; do
    cp -R "$SRC/$item" "$DEST/" || fail "Could not copy $item"
done

# Own ID, debug port and menu name, so it can sit next to the released 2.0 panel.
MF="$DEST/CSXS/manifest.xml"
sed -e "s/ExtensionBundleId=\"com\.xcmotion\.quicktoolpro\"/ExtensionBundleId=\"$ID\"/" \
    -e 's/ExtensionBundleName="Quick Tools Pro 2\.0"/ExtensionBundleName="Quick Tools Pro 2.1"/' \
    -e "s/Id=\"com\.xcmotion\.quicktoolpro\"/Id=\"$ID.panel\"/g" \
    -e 's/Port="8088"/Port="8090"/' \
    -e 's#<Menu>Quick Tool Pro 2\.0</Menu>#<Menu>Quick Tool Pro 2.1</Menu>#' \
    "$SRC/CSXS/manifest.xml" > "$MF" || fail "Could not update manifest.xml"
grep -q 'quicktoolpro\.v21\.panel' "$MF" && grep -q 'Quick Tool Pro 2\.1</Menu>' "$MF" || fail "Could not update manifest.xml"

# Files from a download are blocked until the quarantine flag is removed.
xattr -dr com.apple.quarantine "$DEST" 2>/dev/null

# Let After Effects load unsigned panels (CSXS 9 = AE 2019, newer ones included).
for v in $(seq 9 30); do
    defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1 2>/dev/null
done

echo ""
echo "Installed: $DEST"
echo ""
echo "Restart After Effects, then open:"
echo "  Window > Extensions > Quick Tool Pro 2.1"
echo ""
read -p "Press Enter to close..." _
exit 0
