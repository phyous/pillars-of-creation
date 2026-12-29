# Pillars of Creation

[Explore the 3D viewer](https://phyous.github.io/pillars-of-creation/) · [2160 × 2160 film](https://phyous.github.io/pillars-of-creation/pillars.mp4) · [1080 × 1080 film](https://phyous.github.io/pillars-of-creation/pillars-1080.mp4)

Orbit the star-forming columns of the Eagle Nebula in a WebGL 2 volume rendering inspired by [Denys Bondartsov’s Westerlund 2](https://x.com/ZimOby/status/2137209851755282684). Both silent films capture the same 20-second loop at 60 fps.

<p align="center">
  <a href="https://phyous.github.io/pillars-of-creation/">
    <img src="media/orbit.gif" alt="A complete orbit around the glowing columns of gas and dust in the Eagle Nebula" width="420" height="420">
  </a>
</p>

## Run the viewer

Everything needed at runtime is in [public/](public/), including both movies, the volume data, star catalogue, images, font and shaders. Serve that directory on any static HTTP server. No build, account, external API or CDN is required.

```sh
git clone https://github.com/phyous/pillars-of-creation.git
cd pillars-of-creation
python3 serve.py 8861
```

Open [the viewer](http://127.0.0.1:8861/). The browser fetches local files over HTTP, so opening the HTML directly from disk will not load the volume.

Drag to orbit, scroll or pinch to zoom, and Shift-drag or use two fingers to pan. Space toggles rotation, R resets the camera, B toggles the frame, F enters full screen and H hides the controls. Display settings include light, dust, orbit speed, quality and PNG export.

Select **Build your own** and either enter a target such as Saturn, a catalogue ID or coordinates, or keep the `[TARGET]` placeholder. **Copy prompt** puts the complete instructions on the clipboard for use with a coding agent. The target stays in your browser.

## Publish a copy

In your repository, select **Settings → Pages → Source → GitHub Actions**. Run [Publish viewer](.github/workflows/pages.yml) once or push a change under `public/` to `main`. The workflow checks the runtime files and publishes that directory. Relative paths allow the site to run under a project URL.

## Rendering

- The offline C++ baker voxelizes four [NASA and STScI meshes](geometry/README.md) by Leah Hustak and Ralf Crawford. It fits the geometry to the visible-light Hubble field, compresses separation along the line of sight and thickens the narrowest sheet. A signed distance field drives the ionization fronts. Turbulent displacement, shadow integration and additional diffuse gas produce four channels of emission and extinction stored with square-root encoding.
- The browser opens a 160³ texture first and refines it with a 320³ version. It adjusts the ray count and internal resolution while rotating. The GLSL shaders integrate emissivity and attenuation front to back, then model the spectral overlap of three photographic dyes. Axes use normalized model coordinates.
- The [Hubble extraction notes](starwork/README.md) describe the 822 source candidates. The viewer compresses positions near the frame edges, assigns illustrative depths and colors, and adds faint procedural points. The display is an artistic interpretation. It does not measure stellar distances or gas densities.
- Image and source positions are derived from [heic1501a](https://esahubble.org/images/heic1501a/), credited to NASA, ESA/Hubble and the Hubble Heritage Team under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The displayed reference is a resized WebP. [Instrument Serif](public/OFL.txt) is bundled under the SIL Open Font License.

## Optional rebuild

The checked-in files are ready to use. To regenerate the two runtime volumes, install curl, shasum, gzip and a GNU C++ compiler with OpenMP. The script fetches four source meshes from NASA, verifies their checksums and runs the baker. On Linux, substitute `g++` for `g++-16`.

```sh
CXX=g++-16 bash bake/gas.sh
```

See [the extraction notes](starwork/README.md) to reproduce the star field independently. To regenerate the films, keep the server running. Install Node 20+, Chrome with a WebCodecs H.264 level 5.2 encoder, FFmpeg and cwebp. The film uses the common camera path and 448³ field with 612 samples per model width. Camera time advances by frame index.

```sh
npm ci
CXX=g++-16 bash bake/build.sh 448
node bake/film.cjs
mv public/field-448.gz work/
node test/smoke.cjs
node test/exports.cjs
ffprobe -v error -show_entries stream=width,height,avg_frame_rate,nb_frames,duration public/pillars.mp4
```

The smoke test covers the viewer, mobile layout, controls, image download and the movie fallback with WebGL disabled. The export test checks both file hashes, prompt templates, custom targets and clipboard permission handling. Pass either test the deployed URL as its first argument for an HTTPS check.

After re-encoding, update the displayed file sizes in `public/index.html` and check that each movie stays below GitHub’s 100 MiB limit for a single tracked file.
