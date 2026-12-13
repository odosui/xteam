#!/bin/sh
# Draws the app's PNG icons (for installing it as an app) from the README
# logo, docs/logo.png. Needs ImageMagick 7; run it again only if the logo
# changes:
#
#   sh scripts/icons.sh
#
# client/public/favicon.svg is drawn by hand: the logo's cross alone, since
# "team" does not read at 16px.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
LOGO="$ROOT/docs/logo.png"
OUT="$ROOT/client/public"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# the logo is a navy ring (centre 199.5,199, outer radius 190, inner 178)
# around a transparent middle: fill the middle with white, so the navy
# "team" reads on any background
magick "$LOGO" \
  \( -size 400x400 xc:none -fill white -draw "circle 199.5,199 199.5,15" \) \
  +swap -compose over -composite \
  -gravity center -background none -extent 400x400 "$TMP/badge.png"

# the cross and "team" without the ring, for icons that fill a square tile,
# where the platform draws its own edge
magick "$LOGO" \
  \( -size 400x400 xc:none -fill white -draw "circle 199.5,199 199.5,29" \) \
  -compose dst-in -composite -trim +repage "$TMP/mark.png"

# purpose "any": the round badge on transparency
for size in 192 512; do
  magick "$TMP/badge.png" -resize "${size}x${size}" -depth 8 -strip "$OUT/icon-$size.png"
done

# square tile, white, the mark at $2% of its width. Android crops maskable
# icons to a circle 80% of the width; iOS rounds the corners itself and would
# show transparency as black
tile() {
  inner=$(($1 * $2 / 100))
  magick "$TMP/mark.png" -resize "${inner}x${inner}" \
    -gravity center -background white -extent "$1x$1" \
    -alpha remove -alpha off -depth 8 -strip "$OUT/$3"
}
tile 512 66 icon-maskable-512.png
tile 180 72 apple-touch-icon.png

ls -l "$OUT"/icon-*.png "$OUT/apple-touch-icon.png"
