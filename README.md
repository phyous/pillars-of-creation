# Pillars of Creation

An interactive study of the star-forming region in Messier 16, inspired by [Denys Bondartsov’s Westerlund 2](https://x.com/ZimOby/status/2137209851755282684). A WebGL 2 ray marcher integrates a three-dimensional gas volume, with a separately projected star field and an optional coordinate frame. The silent film is a 20-second loop at 2160 × 2160, 60 fps. A 1080 × 1080 copy at the same frame rate handles film playback on devices without WebGL 2.

## Run

From the repository root, with curl, shasum, gzip, Python 3 and a GNU C++ compiler with OpenMP installed, generate the gas volumes once and start the loopback server.

```sh
CXX=g++-16 bash bake/gas.sh   # Use CXX=g++ on Linux
python3 serve.py 8861
```

Open [the viewer](http://127.0.0.1:8861/). The Studio checkout already has the generated fields and film under `public/`. Fresh clones include the star catalogue, reference image and poster. The volume textures, original telescope data, print meshes and movie are excluded from Git. Generate the film below to enable its download and video fallback on a fresh checkout.

Drag to orbit, scroll or pinch to zoom, and Shift-drag or use two fingers to pan. Space toggles rotation, R resets the camera, B toggles the frame, F enters full screen and H hides the controls. Display settings include light, dust, orbit speed, quality and PNG export.

## Rendering

- The offline C++ baker voxelizes four [NASA and STScI meshes](geometry/README.md) by Leah Hustak and Ralf Crawford. It fits the geometry to the visible-light Hubble field, compresses separation along the line of sight and thickens the narrowest sheet. A signed distance field drives the ionization fronts. Turbulent displacement, shadow integration and additional diffuse gas produce four channels of emission and extinction stored with square-root encoding.
- The browser opens a 160³ texture first and refines it with a 320³ version. It adjusts the ray count and internal resolution while rotating. The GLSL shaders integrate emissivity and attenuation front to back, then model the spectral overlap of three photographic dyes. Axes use normalized model coordinates.
- The [Hubble extraction notes](starwork/README.md) describe the 822 source candidates. The viewer compresses positions near the frame edges, assigns illustrative depths and colors, and adds faint procedural points. The display is an artistic interpretation. It does not measure stellar distances or gas densities.
- Image and source positions are derived from [heic1501a](https://esahubble.org/images/heic1501a/), credited to NASA, ESA/Hubble and the Hubble Heritage Team under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The displayed reference is a resized WebP. [Instrument Serif](OFL.txt) is bundled under the SIL Open Font License.

## Film and checks

Keep the server running. Install Node 20+, Chrome with a WebCodecs H.264 level 5.2 encoder, FFmpeg and cwebp. The film uses the common camera path and 448³ field with 612 samples per model width. Camera time advances by frame index.

```sh
npm ci
CXX=g++-16 bash bake/build.sh 448
node bake/film.cjs
mv public/field-448.gz work/
node test/smoke.cjs
ffprobe -v error -show_entries stream=width,height,avg_frame_rate,nb_frames,duration public/pillars.mp4
```

The smoke test covers the viewer, mobile layout, controls, image download and the movie fallback with WebGL disabled. Pass the deployed URL as its first argument for an HTTPS check.
