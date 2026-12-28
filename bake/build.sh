#!/bin/bash
set -euo pipefail
mkdir -p work public
${CXX:-g++} -O3 -ffast-math -std=c++17 -fopenmp bake/volume.cpp -o work/volume
size=${1:-320}
work/volume "$size" > "work/volume-$size.raw"
gzip -1 -n -c "work/volume-$size.raw" > "work/field-$size.gz"
mv "work/field-$size.gz" "public/field-$size.gz"
ls -lh "public/field-$size.gz"
