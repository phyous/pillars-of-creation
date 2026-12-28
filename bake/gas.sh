#!/bin/bash
# Run from the repository root with GNU C++ and OpenMP.
set -euo pipefail
prefix='https://assets.science.nasa.gov/content/dam/science/missions/webb/outreach/migrated/2024/STScI-01HZ7N38N8CXJGNQCCJMPSET2P.tif/jcr:content/renditions'
mkdir -p geometry work
for i in 1A 1B 2 3; do
  if [[ ! -s "geometry/$i.stl" ]]; then
    curl -fsSL --retry 2 "$prefix/Pillar%20$i%20(Only).stl" -o "work/$i.stl"
    mv "work/$i.stl" "geometry/$i.stl"
  fi
done
shasum -a 256 -c bake/geometry.sha256
for n in 160 320; do
  bash bake/build.sh "$n"
done
