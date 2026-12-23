# weustis.com

A static site: a mineral every month, with focus-stacked photos and a live 3D view. No build step.

- `index.html`: the page. It shows the current rock, or an older one with `/?rock=SLUG`.
- `splat.js`: the 3D view, on PlayCanvas (`vendor/`, MIT). It sorts splats on the graphics card with WebGPU and falls back to WebGL.
- `viewer/`: the older stand-alone viewer, kept for links that use `/viewer/?url=`.
- `preview.py`: a private preview with draft media, `python3 preview.py --media FOLDER`.

## Adding a rock

Media is kept in the public store, not here. `rocks/manifest.json` there is the catalog: `current`, then `archive`, newest first. Each rock has a `name`, `date` and `slug`, with photos in `rocks/SLUG/photos/` (`NN-thumb.jpg`, `NN-full.jpg` and a `manifest.json` such as `{"photos": ["01", "02"], "zoom": ["01"]}`). Photos listed in `zoom` show their full-size detail on hover, so give those a large `full` file. For 3D, add `supersplatId`, or `splat`:

```json
"splat": {
  "file": "rocks/SLUG/splat/rock.sog",
  "small": "rocks/SLUG/splat/phone.sog",
  "poster": "rocks/SLUG/splat/poster.jpg",
  "center": [0.03, 0.15, 5.78], "distance": 2.55, "yaw": 0, "pitch": 8
}
```

`small` is for phones and browsers without WebGPU. `poster` is shown while the 3D loads: the starting view drawn at 2400 x 1000. `center` and `distance` place the camera, in the splat's own units.

For a film, add `film` with `file`, a smaller `small` for phones, and a `poster`. All three are paths like the ones above. The page shows it between the 3D view and the photos. MP4 files need `+faststart` so they play before they finish loading.
