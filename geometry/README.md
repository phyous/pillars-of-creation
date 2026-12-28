# Pillars of Creation geometry

[NASA / STScI, Pillars of Creation Model for 3D Printing](https://science.nasa.gov/asset/webb/pillars-of-creation-model-for-3d-printing/), released June 26, 2024. Model by **Leah Hustak (STScI) and Ralf Crawford (STScI)**. The binary STL files contain a visualization of the clouds. Their surface geometry and exact distances are interpretive.

The individual meshes `1A.stl`, `1B.stl`, `2.stl` and `3.stl` already share the reference coordinate system. `positions.stl` includes all four without the display base. The view from Earth looks along +Y. X points right and Z points up. The original combined bounds run from (−19.832, −59.773, −26.792) to (19.341, 24.870, 44.824).

| File | Part | Triangles | Highest vertex (X, Y, Z) |
| --- | --- | ---: | --- |
| 1A.stl | Left, upper | 364,874 | −4.15, 13.40, 44.82 |
| 1B.stl | Left, lower | 24,576 | −13.48, 1.00, 15.75 |
| 2.stl | Middle | 136,150 | 8.79, −15.68, 33.86 |
| 3.stl | Right | 211,570 | 16.42, −50.16, 22.24 |

For the [Hubble visible-light image heic1501a](https://esahubble.org/images/heic1501a/), the approximate orthographic projection is `u = (608 + 16.85 X) / 1280`, `v = (922 − 16.85 Z) / 1335`. Both coordinates start at the upper left. This fit uses the four tips and visible outlines, with residual differences at individual features. It predicts tip rows 167, 657, 351 and 547 out of 1335.

[ESO, The Pillars of Creation Revealed in 3D](https://www.eso.org/public/news/eso1518/), summarizing McLeod et al. (2015) using MUSE, places the upper left pillar behind the cluster NGC 6611 with its tip leaning toward the observer. The other three lean away from the observer. The bright upper left rim faces the ionizing stars. The longest pillar measures about four light-years.

## Download source files

```sh
prefix='https://assets.science.nasa.gov/content/dam/science/missions/webb/outreach/migrated/2024/STScI-01HZ7N38N8CXJGNQCCJMPSET2P.tif/jcr:content/renditions'
for i in 1A 1B 2 3; do
  curl -fsSL "$prefix/Pillar%20$i%20(Only).stl" -o "$i.stl"
done
curl -fsSL "$prefix/All%20Four%20Pillars%20(Positioning%20Reference).stl" -o positions.stl
```
