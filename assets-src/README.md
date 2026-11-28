# Source models (not shipped)

Original downloads and generated sources live here, one folder per aircraft. This folder is git-ignored except for this note, and `.vercelignore` keeps it out of deployments.

```
npm run fetch-models     # downloads the third-party sources listed in scripts/model-sources.json
npm run build-models     # makes public/aircraft/<id>/model.glb and preview.glb from them
```

| Folder | What is in it | Made by |
|---|---|---|
| `airbus-a320-200/` | "Airbus A320-200" by fDlruosne (Sketchfab, CC BY 4.0), the downloaded archive unpacked | downloaded by hand (not in the manifest); the shipped model is already in `public/` |
| `b737/`, `b787/`, `b777/`, `a330/` | `source.glb` and the author's `license.txt` (CC BY 4.0) | `npm run fetch-models` |
| `aw139/` | FlightGear AC3D files, textures, `LICENSE` (GPL v2), and the converted `source.glb` | `npm run fetch-models`, then `npm run convert-model -- aw139` |
| `g650/`, `g500/` | `source.glb` generated in code | `npm run build-gulfstream` |
| `docs/<id>/` | Manufacturer documents used for the content (airport planning manuals, spec sheets) | downloaded by hand |

Rules for any new model:

- Use only models whose licence allows commercial use: CC BY (credit the author in `aircraft.json` → `credits`), CC0, or GPL (ship a `LICENSE.txt` next to the model, as for the AW139). Avoid CC BY-NC.
- Check the licence on the author's page before use: authors can change it.
- Avoid airline liveries and logos; a plain white or neutral model suits a training fleet.
- Pin every download to a commit or version and record its sha256 in `scripts/model-sources.json`.
