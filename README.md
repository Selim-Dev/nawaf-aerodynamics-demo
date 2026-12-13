# Aircraft Explorer 3D (demo)

An interactive 3D training fleet for a training website: **A320, B787, B777, A330, B737, AW139, G650 and G500** (standing for the GVII family, G400 / G500). Learners can rotate and zoom each aircraft, hover or tap a part to see its name, and click it for an explanation. They can also switch to a see-through **Systems** view that shows the cabin, hydraulic, fuel, electrical, air, flight-control and ground-service systems inside, plus fire protection on every aircraft and the helicopter's drive train. The interface and all content are in English and Arabic.

It opens on **the fleet page** ("the private hangar"): a welcome screen with the name of the person the demo is presented to, then a studio stand where each aircraft materialises through a gold scan line, a rail of the whole fleet, and a **Fleet to scale** line-up. **Explore in 3D** opens an aircraft's explorer. Calm background music and soft interface sounds are generated in the browser.

## The fleet

| Aircraft | 3D model | Licence |
|---|---|---|
| Airbus A320 | "Airbus A320-200" by fDlruosne (Sketchfab) | CC BY 4.0 |
| Boeing 787-8 Dreamliner | "Boeing 787-8" by rocket0314 (Sketchfab) | CC BY 4.0 |
| Boeing 777-300ER | "Boeing 777-300ER Model" by hakai315 (Sketchfab) | CC BY 4.0 |
| Airbus A330-900 | "A330-941neo" by GeoAE (Sketchfab) | CC BY 4.0 |
| Boeing 737 MAX 8 | "Boeing 737 MAX 8" by fDlruosne (Sketchfab) | CC BY 4.0 |
| Leonardo AW139 | "AgustaWestland AW139" for FlightGear by Heiko Schulz and contributors | GPL v2 (see `public/aircraft/aw139/LICENSE.txt`) |
| Gulfstream G650ER | built in code for this app (`scripts/build-gulfstream.ts`) | project code |
| Gulfstream G500 | built in code for this app (`scripts/build-gulfstream.ts`) | project code |

The CC BY models were downloaded from public copies that carry the authors' original licence files; `scripts/model-sources.json` records every address (pinned to a commit) and checksum. The app credits each author under **Credits** (explorer) and **Model credits** (fleet page). No free model of the GVII G500 exists and the only free G650 is a 6,000-triangle shell, so both Gulfstreams are generated from Gulfstream's published dimensions, with a private "midnight and champagne" livery (no operator markings or logos).

## What is real and what is simplified

- **Real:** each aircraft's overall dimensions and the figures on its data sheet, from the manufacturers' public documents, the EASA and FAA type certificate data sheets and other official sources (each aircraft lists its documents under "Data sources"). For the five airliners, the door, gear, engine and service point positions, cabin layouts and tank and hold volumes also come from the manufacturers' airport planning documents (Airbus *Aircraft Characteristics - Airport and Maintenance Planning*, Boeing *Airplane Characteristics for Airport Planning*).
- **Approximate:** Gulfstream and Leonardo publish no airport planning documents, so on the G650, G500 and AW139 the service points, equipment bays and cabin furniture are placed from photographs, type certificate notes and typical layouts. Their texts say so where it matters.
- **Third-party models:** the exterior shapes. Each is scaled to the published length and checked against the published span and height; known differences (the AW139 model is the early short-nose version) are noted in its disclaimer.
- **Simplified:** the routing of pipes, ducts and cables. Component positions inside the aircraft are approximate.
- **Not used:** nothing is copied from PAFAERO, Airbus ACT or Lufthansa LEVO. Those are licensed products.

## The Systems view

Every aircraft has the same seven core systems, written for its type (for example the 787's bleedless electric architecture, the A330's three hydraulic circuits, the 737 MAX's manual reversion and the Gulfstreams' fly-by-wire). Every aircraft also has a **Fire protection** system, and the AW139 a **Drive train** (gearboxes, shafts and rotor brake):

| System | What it shows |
|---|---|
| Cabin and compartments | Flight deck, seats (or the business-jet living areas), galleys, lavatories, holds, avionics and gear bays, tanks |
| Hydraulic | Circuits, pumps, reservoirs, actuators, ground service panels |
| Fuel | Tanks, pumps, valves, feed and transfer lines, refuel coupling and panel |
| Electrical | Generators, external power, batteries, converters, feeders |
| Air conditioning and pneumatics | Bleed or electric compressors, packs, ducts, outflow valves, ice protection |
| Flight controls | Every control surface, the flight-control computers, signal wiring, high-lift drives |
| Ground servicing points | Service points at their published positions |
| Fire protection | Engine, APU and wheel-well fire detection, cargo, lavatory and equipment-bay smoke detection, engine, APU and cargo extinguisher bottles and their discharge lines, portable extinguishers |
| Drive train (AW139) | Main, intermediate and tail gearboxes, shafts, rotor brake, oil cooler and health monitoring |

The **Frames** button shows faint fuselage frames and stringers for context. **Cutaway: Top** opens the cabin from above; **Side** removes the left half of the skin. On the AW139, **Rotors** sets the main and tail rotors turning.

## Run it

Requires Node 20.19+ (tested on Node 24).

```
npm install
npm run dev        # http://localhost:5173 (also on the LAN, for testing on a phone)
npm run build      # validates the data, typechecks, writes dist/
npm run preview    # serves dist/
```

Pages are hash routes, so they work from any folder and inside an iframe:

| Address | Opens |
|---|---|
| `index.html` or `index.html#/` | The fleet page |
| `index.html#/b787` | An aircraft's explorer (`a320`, `b787`, `b777`, `a330`, `b737`, `aw139`, `g650`, `g500`) |
| `index.html?aircraft=b787` | Older links: turned into `#/b787` |

Useful URL options (before the `#`):

| URL option | Effect |
|---|---|
| `?lang=ar` / `?lang=en` | Start in Arabic or English |
| `?level=systems&system=fuel` | Open an aircraft on the Systems view of a given system |
| `?stage=compare` | Open the fleet page on the fleet to scale |
| `?for=Name` / `?for=none` | Show another name on the welcome screen, or no name |
| `?intro=0` | Skip the welcome screen and the aircraft's title card |
| `?backdrop=daylight` | Start the explorer with the daylight backdrop instead of the studio |
| `?sound=0` | Start with the sound off |
| `?debug=parts` | Paint each part its own colour, to check how the model was split |
| `?debug=meshes` | Paint each object of the source model its own colour, to work out a mapping |
| `?author=1` | Authoring tools (dev server only, never in the build) |

The `debug` and `author` options also skip the opening screen.

## Presenting the demo

**The dedication.** The welcome screen greets the guest by name, "Welcome, Eng. Nawaf" (in Arabic: "مرحباً، المهندس نواف"). To present to someone else, change `CLIENT` in `src/presentation.ts`, or add `?for=Name` to the link. Set `CLIENT` to `null` to remove the dedication.

**Before the meeting.** Open the page once on the presenting computer so the models are cached, check the sound level, and press **F** for full screen. On the welcome screen, press **Enter the hangar** (or Enter): the music starts and the first aircraft scans in.

**On the fleet page**

| Key | Does |
|---|---|
| → / ← | Next / previous aircraft (in Arabic the arrows follow the reading direction) |
| Enter | Explore the aircraft on the stand |
| C | Fleet to scale, and back |
| Esc | Back from the fleet to scale |
| M | Sound on or off |
| F | Full screen |

When nobody touches the page, it moves on to the next aircraft every nine seconds (a kiosk mode); the pause button in the top bar stops it. The filters above group the airliners, business jets and the helicopter.

**In an aircraft's explorer**

| Key | Does |
|---|---|
| Esc | Close the part details |
| → / ← | Next / previous part (in Arabic the arrows follow the reading direction) |
| R | Reset the view |
| H | Show or hide the hotspot dots |
| M | Sound on or off |
| F | Full screen |

- **Fleet** (top left) returns to the fleet page on the same aircraft; the aircraft menu beside it switches aircraft directly. The browser's back button works too.
- The small tabs on the edges of the 3D view fold the parts list and the details column away, for a bigger view on a projector.
- The sun / moon button switches the backdrop between the dark studio and daylight. The Systems view always uses its own dark backdrop, which the see-through skin needs.
- The search box above the parts list finds parts in either language.

## Sound

The music and the interface sounds are synthesised with the Web Audio API (`src/audio/engine.ts`), so there are no audio files to download and it works offline. The music is a slow, unobtrusive ambient piece in C major that never repeats exactly; the interface sounds are tuned to the same key. Browsers only allow sound after a click, so it starts with the Start button (or the first click when the opening screen is skipped).

- The toolbar button turns all sound on or off; the arrow beside it opens separate volume sliders for music and effects. The choice is remembered in the browser.
- Sound pauses while the tab is hidden and costs nothing while off.
- **Using a music track instead:** put the file in `public/audio/` and set `MUSIC_FILE` in `src/presentation.ts` (for example `'audio/ambient.mp3'`). Use a track you have the rights to; it loops.
- **Checking the levels (developers):** on the dev server, `await __renderAudio(60)` in the browser console renders 60 seconds of music offline into an `AudioBuffer`. At the default slider positions the music measures about −22 LUFS and the interface sounds peak about 4 dB above it.

## Hosting and embedding

`dist/` is a static site with relative paths. Upload it to any folder on any web host and embed it with an iframe:

```html
<iframe src="https://example.com/aircraft/index.html?lang=ar#/b787" style="width:100%;height:720px;border:0" allow="fullscreen"></iframe>
```

- **Deep links:** a course page can open one aircraft (`#/b787`), a system (`?level=systems&system=fuel#/b777`) or the fleet to scale (`?stage=compare`).
- **Phones:** inside an iframe, the opening screen (or, with `?intro=0`, a "Tap to explore in 3D" button) lets vertical swipes through, so the page can still be scrolled past the viewer. On phones the fleet page shows the light preview models; the full model loads when an aircraft is opened.
- **Offline use:** nothing loads from third-party servers. The fonts are bundled, the sky, floor and reflections are generated, and so is the sound.
- **Full screen** needs `allow="fullscreen"` on the iframe; without it the full-screen button is hidden.
- The fleet loads lightweight previews. Opening an aircraft requests its model and lesson data. The figure reader loads full-resolution illustrations on demand.

## Deploying to Vercel

The project is set up for Vercel:

- `vercel.json` sets the build (`npm run build`, which checks the data first) and the output folder (`dist/`). It lets browsers keep the fingerprinted files in `assets/` for a year, and the models and posters in `aircraft/` for a day (then revalidated in the background).
- Allow roughly 1 GB for the static site, including the illustrated lessons and linked PDF pages. Publish the entire build output, including the `aircraft/` folders. The original model downloads and local working files are excluded.
- `package.json` asks for Node 24. The data check runs a TypeScript file directly, which needs Node 22.18 or newer.

From the project folder:

```
npx vercel login           # once: opens the browser to sign in to your Vercel account
npx vercel --prod          # builds on Vercel and prints the public address
```

The first run creates a Vercel project named after the folder. Run `npx vercel --prod` again to publish changes to the same address.

- Use the production address (`--prod`) to share. Vercel puts a Vercel login in front of preview addresses, so a client could not open them.
- Anyone with the production address can open the page. It is not listed or linked anywhere, but it has no password.

## Where things are

```
src/data/aircraft/<id>/         one folder per aircraft (a320, b787, b777, a330, b737, aw139, g650, g500)
  aircraft.json   names, figures, model file and its frame, camera, wing/tail geometry, data sheet, sources, credits
  parts.json      the learner-facing content: one record per part, English + Arabic
  figures.json    optional illustration catalogue, callouts and source references
  mapping.json    which piece of the 3D model is which part
  systems.json    categories, plus the internal systems (components and pipe routes)
public/aircraft/<id>/           model.glb, preview.glb (fleet page) and poster.webp (fleet rail)
  figures/                      lesson artwork, previews and inspection textures
  source-pages/                 individual PDF pages linked by the figure reader
src/data/schema.ts              the rules every data file must follow
src/router.ts, src/Root.tsx     the hash routes: the fleet page or an aircraft's explorer
src/landing/                    the fleet page: welcome screen, stand, rail, fleet to scale
src/App.tsx                     an aircraft's explorer
src/presentation.ts             who the demo is presented to, and an optional music file
src/scene/classifyParts.ts      splits any model into one mesh per part
src/scene/SystemsLayer.tsx      draws systems from systems.json
src/scene/Backdrop.tsx          sky, floor, floor lettering and lights; moods.ts holds their colours
src/scene/GroundShadow.tsx      the soft shadow under the aircraft (drawn once, when the model loads)
src/audio/                      generated music and interface sounds, and the sound settings
src/ui/                         toolbar, parts list, details panel, title card, nameplate
src/authoring/                  dev-only tools for placing volumes and pipe routes
scripts/                        model download, conversion, optimisation, posters, checks
```

## Editing content

All text lives in `parts.json`. Each part looks like this:

```json
{
  "id": "rudder",
  "kind": "exterior",
  "system": "flight-controls",
  "name":    { "en": "Rudder", "ar": "الدفة (Rudder)" },
  "short":   { "en": "One-line summary.", "ar": "ملخص في سطر واحد." },
  "details": { "en": ["Paragraph 1", "Paragraph 2"], "ar": ["الفقرة 1", "الفقرة 2"] },
  "location": { "en": "Trailing edge of the fin", "ar": "الحافة الخلفية للزعنفة" },
  "media": [{ "type": "image", "src": "media/rudder.webp", "caption": { "en": "…", "ar": "…" } }]
}
```

- **Media:** use `type` `image`, `video` or `youtube`. For `youtube`, `src` is the video id. Image and video files go in `public/media/`.
- **After every edit:** run `npm run validate`. It reports missing translations, unknown ids, missing media files and mesh names that are not in the model.

## Coordinates

Every position is in metres in the aircraft frame:

- the origin is the nose tip, projected onto the ground, on the centreline
- **+X** is towards the tail, **+Y** is up, and **+Z** is the left (port) side

`"mirror": true` copies an item to the right side.

## Component options in `systems.json`

| Option | Meaning |
|---|---|
| `"shape"` | `box`, `cylinder`, `capsule`, `ellipsoid`; `panel` (a slice of the wing, tailplane or fin, given as `span` and `chord` fractions); `seats` (rows of seats) |
| `"rows"`, `"pitch"`, `"blocks"` | For `seats`: number of rows, distance between rows, and seats per block across the cabin (`[3, 3]`, `[3, 3, 3]`, `[2, 4, 2]`, `[1, 1]` for business-jet club seats) |
| `"seatWidth"`, `"aisle"` | For `seats`: seat and aisle widths in metres (defaults 0.46 and 0.5) |
| `"style": "volume"` | A see-through box with edges, for compartments. Things inside it stay clickable |
| `"thickness"` | For `panel`: below 1 sits inside the skin (fuel tanks), above 1 stands proud (control surfaces) |
| `"markers": true` | On a system: always show a dot on each component (used for the small ground service points) |

The data sheet shown when nothing is selected comes from `specs` and `sources` in `aircraft.json`.

## The aircraft's name and place in the fleet

`aircraft.json` also sets how the aircraft is introduced:

| Field | Used for |
|---|---|
| `name`, `manufacturer` | The data sheet title, the page title, and the small line above the type name |
| `designation` | The type name set large on the fleet page, the title card, in the corner of the 3D view and on the hangar floor (`"A320"`) |
| `tagline` | One line saying what the aircraft is |
| `family` | When the model stands for more than one type (`"GVII family · G400 / G500"`) |
| `category`, `order` | The fleet page's filter group (`narrowbody`, `widebody`, `bizjet`, `helicopter`) and position |
| `highlights` | Up to six headline figures for the fleet page and the top of the data sheet. Write the unit after a space (`"37.57 m"`) so it is set smaller than the number |
| `preview`, `poster` | The light model for the fleet page, and the studio picture for the rail (default `aircraft/<id>/poster.webp`) |
| `animations` | Parts that turn when **Rotors** is on (pivot, axis, turns per minute) |
| `cutaway` | Height of the top cut, when the default (cabin floor + 1.2 m) does not suit |
| `draft` | `true` keeps an aircraft on the dev server only, while it is being built |

## The 3D models

The shipped models are made from their sources by scripts, so they can be rebuilt exactly:

```
npm run fetch-models        # downloads the third-party sources into assets-src/ (checksums checked)
npm run build-models        # converts (AW139), builds (Gulfstreams) and optimises every model and preview
npm run build-models -- b787 --preview-only
npm run posters             # renders the studio posters (needs npm run dev running)
```

- `scripts/build-models.ts` holds each model's settings (which source objects to drop, how far to simplify).
- `scripts/optimize-model.ts` keeps mesh names (the mappings depend on them), simplifies, compresses with meshopt and converts textures to WebP. Its preview is an error-limited simplification, so thin fins and gear keep their shape.
- `scripts/build-details.ts` builds the walk-around details the source models lack (static dischargers on every fixed-wing aircraft; wingtip, tail, beacon, landing, logo and wing-scan lights and air data probes on the airliners). Each one is placed by casting rays at the model's own skin, and `optimize-model --add` merges them into the build under the names `static-dischargers`, `exterior-lights` and `air-data-probes`. `node scripts/build-details.ts <id> --survey` lists what sits on the crown and belly (antennas, beacons) by object name.
- `scripts/build-gulfstream.ts` generates the G650ER and G500: fuselage lofts, NACA-section wings with blended winglets, T-tails, nacelles (the G650's BR725 with its scalloped nozzle), gear, doors, windows and the livery textures. Every mesh is named after its part.
- `npm run inspect-model -- <file> --frame src/data/aircraft/<id>/aircraft.json` lists every mesh with its box in metres in the aircraft frame; `npm run measure` reads sections and surfaces; `npm run shoot` takes screenshots of any page for checking.

Objects with no material in a source file are given a plain light-grey paint at load time (`unpaintedMaterial` in `src/scene/materials.ts`).

## Swapping in another 3D model

The app does not need the model to have separate parts.

1. **Download.** Put candidate `.glb` files in `assets-src/` (see `assets-src/README.md`), or add them to `scripts/model-sources.json`.
2. **Inspect.** Run `npm run inspect-model -- assets-src/model.glb` to list meshes, triangle counts and names.
3. **Optimise.** Run `npm run optimize-model -- assets-src/model.glb public/aircraft/<id>/model.glb --preview public/aircraft/<id>/preview.glb [--ratio 0.5]`. Mesh names are kept. Aim for 300k triangles or fewer and 4 MB or less, and record the settings in `scripts/build-models.ts`.
4. **Point the aircraft at it.** In `aircraft.json`, set `"model"` and `"preview"`. Then adjust `frame` (scale, rotation in degrees, offset) until the nose sits at the origin and the tail points to +X; `npm run fit-frame -- <file> --length <metres>` computes it. Check with `?author=1`, Inspect: clicking the nose tip should read about `[0, y, 0]`.
5. **Map the parts.** In `mapping.json`:
   - list object names under `meshes` where the model already has separate parts;
   - for merged meshes, add `volumes` (boxes or ellipsoids) instead;
   - to cut a region out of one object, give the volume its own `"meshes": ["ObjectName"]`. Box volumes cut exactly along their faces, so the seam is straight.

   The surfaces used for fuel tanks and control-surface panels come from `surfaces` in `aircraft.json` (leading-edge points and chords of the wing, tailplane and fin). Measure them with `npm run measure` or `?author=1`, Inspect. The optional `fuselage` block places the frames and floor beams drawn in the Systems view.

   Use `?author=1`, Volumes, to drag them into place while the model re-splits live. Then **Copy mapping JSON** and paste it into the file. `?debug=parts` shows the result.
6. **Credit.** Add the model's author and licence to `credits` in `aircraft.json`. CC BY requires visible credit, which the Credits button provides.

## Adding pipes and components

1. Open the dev server with `?author=1`, choose **Route**, and switch to the Systems view.
2. Click on the aircraft to drop waypoints. Each point lands midway inside the skin; hold Shift to place it on the surface.
3. Use the top / side / front / rear buttons to line points up.
4. Press **Enter** to copy the route JSON, and paste it into the system's `routes` in `systems.json`.

A route's `from` and `to` can name a component's `partId`, so moving the component moves its pipes.

## Adding another aircraft

Copy an aircraft's folder in `src/data/aircraft/` to a new folder, give it a new `id`, set `"draft": true`, and change the four files. It appears on the dev server at once (fleet page and `#/<id>`); `npm run validate -- <id> --drafts` checks it. When it is finished, render its poster (`npm run posters -- <id>`) and remove `draft`. No code changes are needed.
