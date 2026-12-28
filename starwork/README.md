# Hubble star field

The source is [New view of the Pillars of Creation — visible](https://esahubble.org/images/heic1501a/), released on January 5, 2015. Credit goes to **NASA, ESA/Hubble and the Hubble Heritage Team**. The [ESA/Hubble terms](https://esahubble.org/copyright/) make this image available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The derived data preserves the full 6,780 × 7,071 pixel frame.

## Rebuild

Run these commands from this directory with uv and curl installed. The extraction script verifies the source TIFF against the SHA-256 checksum published by ESA/Hubble.

```sh
curl -fLSs https://esahubble.org/media/archives/images/original/heic1501a.tif -o heic1501a.tif
uv venv --python 3.13
uv pip install numpy==2.6.0 opencv-python-headless==5.1.0.95
.venv/bin/python derive.py
```

The matching full-frame [large JPEG](https://cdn.esahubble.org/archives/images/large/heic1501a.jpg) is also available for reference.

## Method and limits

A difference of Gaussians finds faint peaks in a red-weighted intensity map. Connected components recover the centers and sizes of saturated stars. Each candidate must pass contrast, radial symmetry, color, noise, and second-moment tests. The measurements use a local annulus to subtract nebulosity. A final pass suppresses duplicate peaks and diffraction spikes around brighter sources.

The 822 retained points are visual candidates in a processed narrowband photograph. The selection can miss blended or faint stars and include compact gas knots. Relative brightness uses the log of background-subtracted aperture flux. The display colors combine aperture and core measurements with fixed white balance and mild desaturation. These measurements provide no distances, calibrated magnitudes or true stellar temperatures.

## Binary layout

`../public/stars.bin` is headerless, sorted brightest first. Each 24-byte record contains six little-endian float32 values ranging from 0 to 1.

| Index | Value |
| --- | --- |
| 0 | Horizontal pixel-center coordinate divided by image width, measured from left |
| 1 | Vertical pixel-center coordinate divided by image height, measured from top |
| 2 | Log brightness, with the brightest source at 1 |
| 3–5 | Display red, green and blue, with the maximum channel at 1 |

The reference run produced 19,728 bytes and SHA-256 `a64423f0b2773d8161c951a77f221e14b8daba72994443156a19a12503c1ff59`. Brightness has a median of 0.344 and a 99th percentile of 0.738.
