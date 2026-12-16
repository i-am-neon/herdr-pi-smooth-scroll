#!/bin/sh
# Herdr generates editor declarations beside the mod it checks.
set -eu
scratch=$(mktemp -d)
trap 'rm -f "$scratch/glide/main.js" "$scratch/glide/mod.json" "$scratch/glide/jsconfig.json" "$scratch/glide/gpui-kit.d.ts"; rmdir "$scratch/glide" "$scratch"' EXIT
mkdir "$scratch/glide"
cp mods/glide/main.js mods/glide/mod.json "$scratch/glide/"
herdr-app check "$scratch/glide"
