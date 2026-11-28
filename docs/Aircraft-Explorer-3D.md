# Aircraft Explorer 3D

**An interactive, bilingual 3D training fleet**

Prepared for: Eng. Nawaf
Version: 1.0 (production release)
Date: 24 November 2026

---

## 1. Executive summary

Aircraft Explorer 3D brings eight real aircraft into the classroom in three dimensions, inside and out. Trainees can turn each aircraft, select any of its parts and see through its skin to the systems that make it fly. Every explanation is in English and in Arabic, written from the manufacturers' and the aviation authorities' own documents.

The experience opens in a private hangar, a cinematic fleet page where each aircraft materialises on a studio stand. One click opens the aircraft explorer. There the trainee selects a part to learn what it does, then switches to the see-through **Systems view** to follow the hydraulic, fuel, electrical, air, flight-control, cabin, ground-service and fire-protection systems through the airframe.

**What sets it apart**

- **Eight aircraft, one standard.** Two single-aisle airliners, three twin-aisle airliners, two business jets and a helicopter, all at true scale and all explained to the same depth.
- **Detail a pilot will recognise.** 976 interactive parts and components, from the engines and control surfaces down to the pitot probes, static dischargers and fire bottles, each with a summary, a full explanation and its location.
- **Real data, cited.** Every figure traces back to one of 177 documents: manufacturer data, airport planning manuals, EASA and FAA type certificates, minimum equipment lists, airworthiness directives and accident reports. Where a position is approximate, the application says so.
- **Truly bilingual.** More than 90,000 words in English, each with its Arabic counterpart, in a fully mirrored right-to-left interface.
- **Ready for the classroom and the stage.** Kiosk mode, keyboard control and a dedication screen for presentations. It embeds in any course page, works on phones and runs offline.
- **Fast, light and maintainable.** The application starts in a few hundred kilobytes and loads each aircraft only when needed. All content lives in checked data files that can be edited without touching code.

**Value for training**

- **For trainees.** What the manuals describe in words and schematics becomes something they can turn, open and follow. A trainee can see where a fire bottle sits, which hydraulic system moves each surface, and how fuel reaches the engine.
- **For instructors.** A ready visual aid for every lesson. Any aircraft, system or part opens with a single link, on a projector or inside a course page, in either language.
- **For the organisation.** One platform for the whole fleet, built on cited documents rather than on memory. It is maintained through data files, hosted on any web server, and has no dependence on third-party services.

## 2. The project at a glance

| Measure | Value |
|---|---|
| Aircraft | 8: A320, 737 MAX 8, 787-8, 777-300ER, A330-900, AW139, G650ER, G500 |
| Languages | English and Arabic, with a full right-to-left layout |
| Interactive parts and components | 976 (196 exterior parts, 780 internal components) |
| System views | 65, including fire protection on every aircraft and the AW139 drive train |
| Systems drawn in 3D | 1,324 components and 488 pipe, duct and cable routes with animated flow |
| Data sheets | 387 figures across the eight aircraft |
| Cited sources | 177 documents |
| Release verification | Automated data, translation and type checks; 73 aircraft and system views rendered with no errors |

## 3. The fleet

### 3.1 Overview

| Aircraft | Category | Parts and components | System views | Data-sheet figures | Sources |
|---|---|---|---|---|---|
| Airbus A320 | Single-aisle airliner | 118 | 8 | 25 | 8 |
| Boeing 737 MAX 8 | Single-aisle airliner | 131 | 8 | 42 | 20 |
| Boeing 787-8 Dreamliner | Twin-aisle airliner | 120 | 8 | 42 | 15 |
| Boeing 777-300ER | Twin-aisle airliner | 128 | 8 | 33 | 22 |
| Airbus A330-900 | Twin-aisle airliner | 148 | 8 | 57 | 16 |
| Leonardo AW139 | Twin-engine helicopter | 107 | 9 | 51 | 35 |
| Gulfstream G650ER | Business jet | 112 | 8 | 40 | 17 |
| Gulfstream G500 (GVII family) | Business jet | 112 | 8 | 97 | 44 |

Every aircraft is modelled at its true size: scaled to the published length and checked against the published span and height. The **Fleet to scale** view lines all eight up side by side, from the 16.7 m AW139 to the 73.9 m 777-300ER.

### 3.2 What each aircraft teaches

**Airbus A320.** The reference single-aisle airliner:
- sidestick fly-by-wire with the ELAC, SEC and FAC computers;
- Green, Blue and Yellow hydraulics, with a power transfer unit and a ram air turbine;
- centre and wing tanks, integrated drive generators, bleed air, packs and pressurisation.

Cabin, door and hold layouts follow Airbus's airport planning document.

**Boeing 737 MAX 8.**
- Hydraulic systems A, B and standby, with manual reversion of the flight controls.
- Spoiler fly-by-wire.
- The CFM LEAP-1B and its 1.75 m fan.
- Nitrogen generation for fuel-tank safety.
- The stall management and yaw damper computers.

**Boeing 787-8 Dreamliner.** The more-electric airliner:
- no engine bleed air, with electric cabin air compressors;
- four 250 kVA starter-generators;
- three 5,000 psi hydraulic systems;
- 32 electric brake actuators and electrothermal wing ice protection;
- the Common Core System computing platform.

**Boeing 777-300ER.** The largest aircraft in the fleet:
- GE90-115B engines;
- Left, Centre and Right hydraulic systems with air-driven pumps;
- six-wheel main-gear bogies and raked wingtips.

Doors, holds and service points follow Boeing's airport planning document.

**Airbus A330-900 (A330neo).**
- Trent 7000 engines and sharklets.
- Three PRIM and two SEC flight-control computers.
- Green, Blue and Yellow hydraulics without a power transfer unit.
- A trim tank in the tailplane.
- The most detailed ground-servicing set in the fleet.

**Leonardo AW139.** Systems adapted to rotary-wing training:
- a full drive train: main, intermediate and tail gearboxes, shafts and the rotor brake;
- a four-axis autopilot;
- two gearbox-driven hydraulic systems;
- crash-resistant fuel cells;
- rotors that turn on demand, with the pitch links following the swashplate.

**Gulfstream G650ER.** The ultra-long-range business jet:
- fly-by-wire with electric backup actuators and a ram air turbine;
- Rolls-Royce BR725 engines with scalloped nozzles;
- heated fuel return;
- four multifunction air data probes.

**Gulfstream G500.** The GVII family:
- the Symmetry flight deck with active sidesticks and touch screens;
- fly-by-wire with four control laws;
- the Pratt & Whitney PW814GA;
- a full operating-limits data sheet from the EASA type certificate;
- a side-by-side comparison with the G400.

### 3.3 Walk-around details

The exterior shows what a pilot inspects on the walk-around, and each item is a selectable part with its own card:

- **Air data probes.** Pitot probes, angle-of-attack vanes and temperature probes, laid out as on each real type. On the Airbuses, pitots 1 and 3 are on the left and pitot 2 on the right; the 737 MAX also carries elevator feel pitots on its fin.
- **Exterior lights.** Wingtip position lights and strobes, beacons, the tail strobe, landing lights, wing-scan lights and logo lights.
- **Antennas** on the crown and the belly.
- **Static dischargers** along the trailing edges of the wingtips, ailerons, elevators and rudder.

Where a source model lacked these details, they were built in code and placed on the model's own skin. Every light sits on its real wingtip and every discharger on the real trailing edge.

### 3.4 Every part, explained

Selecting a part opens its card, which gives:

- **Name.** In the Arabic text the English term is kept in brackets, for example "الدفة (Rudder)", so trainees learn both.
- **Summary.** One line on what the part is.
- **Explanation.** How it works, its figures and the rules that govern it, including dispatch rules from the minimum equipment lists and lessons from airworthiness directives and accident reports.
- **Location** on the aircraft.
- **System** it belongs to, with buttons to walk through that system part by part.

Each aircraft also has a full data sheet and a list of every source used.

## 4. The systems in 3D

| System | What it shows | Aircraft |
|---|---|---|
| Cabin and compartments | Flight deck, seating or business-jet cabin, galleys, lavatories, holds, equipment and gear bays, tanks, pressure bulkheads | All 8 |
| Hydraulic | Circuits, pumps, reservoirs, accumulators, actuators, power transfer units, service panels | All 8 |
| Fuel | Tanks, pumps, valves, feed and transfer lines, quantity sensing, refuel point | All 8 |
| Electrical | Generators, APU generator, ram air turbine, batteries, converters, buses, external power | All 8 |
| Air, pressurisation and ice protection | Bleed or electric compressors, packs, ducts, outflow and safety valves, anti-ice | All 8 |
| Flight controls | Every control surface and actuator, flight-control computers, cockpit controls, signal wiring | All 8 |
| Ground servicing | Refuel, water, waste, oil, oxygen, electrical and pneumatic connections, at their published positions | All 8 |
| Fire protection | Engine, APU, cargo and lavatory fire and smoke detection; extinguisher bottles at their real locations; discharge lines; portable extinguishers | All 8 |
| Drive train | Main, intermediate and tail gearboxes, shafts, rotor brake, oil cooler, health monitoring | AW139 |

In the **Systems view** the airframe becomes a glowing, translucent shell, so the systems inside can be seen from any angle:

- **Components and routes.** Each system is drawn as 3D components joined by pipes, ducts and cables that follow the structure.
- **Circuits.** Each system is divided into colour-coded circuits that can be highlighted one at a time, for example the A320's Green, Blue and Yellow hydraulics or the 787's AC and DC networks.
- **Flow.** Animated flow shows the direction in which fluid, air or power moves.
- **Cutaways.** A top cutaway opens the cabin from above; a side cutaway removes half of the skin.
- **Structure.** Faint frames, stringers and floor beams give structural context.

Every component opens the same explanation card as an exterior part.

## 5. The experience

### 5.1 The private hangar

- **Welcome screen.** A private invitation in a fine gold frame: a personal greeting ("Welcome, Eng. Nawaf"), the title set in a serif face and, at its centre, the face of a turbofan drawn like a watch dial, whose fan spools up as the page opens. **Enter the hangar** starts the music and opens onto the fleet.
- **The stand.** The selected aircraft turns slowly on a studio stand and can be turned by hand. Moving to another aircraft draws it in with a gold scan line as the previous one dissolves.
- **Information column.** The manufacturer, the type designation, four headline figures that count up, and the number of interactive parts and systems.
- **Fleet rail.** Studio posters of the whole fleet, with category filters.
- **Kiosk mode.** Left alone, the page tours the fleet by itself every nine seconds.

### 5.2 The aircraft explorer

- **A studio setting** with soft reflections, a ground shadow and floor lettering marking nose, tail, left and right. A daylight backdrop is one click away.
- **Natural controls.** Rotate, zoom and pan with mouse, trackpad or touch. Hovering names a part; clicking opens its card and frames the camera on it.
- **A searchable parts list** in both languages, and hotspot dots for first-time users that declutter themselves like the labels on a map.
- **Exterior and Systems views**, with the system chooser, circuit highlights and component list.
- **Presentation tools:** full screen, folding side panels for projectors, an aircraft switcher, and the rotor toggle on the AW139.

### 5.3 Bilingual, accessible and calm

- **Arabic by design.** The right-to-left layout is fully mirrored: panels, arrows, keyboard navigation and animations all follow the reading direction. Arabic and Latin text each have a dedicated typeface. Mixed text is handled with care, so designations such as "777-300ER", units and bracketed English terms read correctly inside Arabic sentences. Technical terminology is consistent throughout.
- **Sound.** Calm ambient music and soft interface sounds are generated live in the browser, so nothing has to be downloaded. Music and effects have separate volume controls, and sound pauses when the tab is hidden.
- **Accessibility:**
  - full keyboard control (Appendix B);
  - visible focus rings and labelled buttons;
  - a layout designed for phones and tablets;
  - reduced motion respected throughout.

## 6. Accuracy and sources

| Type of source | Examples |
|---|---|
| Manufacturer data | Airbus and Boeing airport planning documents, Gulfstream specification sheets, Leonardo data sheets |
| Type certificates | EASA and FAA type certificate data sheets, special conditions, equivalent safety findings |
| Operational documents | FAA master minimum equipment lists, flight standardisation reports, EASA operational evaluation reports |
| Airworthiness and safety | EASA and FAA airworthiness directives, FAA safety alerts, certification rules (14 CFR Part 25), NTSB, AAIB and other accident reports |
| Engine and equipment makers | CFM, GE, Rolls-Royce, Pratt & Whitney, Parker, Honeywell and others |
| Technical press | Boeing AERO magazine, Aviation Week and others, used only where a primary document does not cover a detail |

**How the content was verified**

- Every data-sheet figure was compared with its source document, and the headline figures with the manufacturers' current pages.
- Every number in the part texts was checked automatically against the stored documents. Those not found word for word were checked by hand or confirmed through further research.
- Facts that could not be confirmed were left out rather than estimated.
- Copies of the primary documents are kept with the project, so every figure can be checked again.

**What is exact and what is approximate**

- **Exact:** overall dimensions and published figures. For the five airliners, door, gear, engine and service-point positions, cabin layouts, and tank and hold volumes come from the manufacturers' airport planning documents.
- **Approximate, and labelled:** positions that no manufacturer publishes. These include some internal positions on the G650, G500 and AW139, whose manufacturers issue no airport planning documents. Each such part says so in its text.
- **Schematic:** the routing of pipes, ducts and cables shows how systems connect, not their exact path, and the Systems view says so on screen.

## 7. The 3D models

**Sources.** Five aircraft use high-quality models published under the Creative Commons Attribution licence (CC BY 4.0). They were downloaded from public copies carrying the authors' original licence files, and each author is credited in the application. The AW139 uses the FlightGear model under the GNU GPL v2, with its licence notice shipped alongside.

No suitable free models exist for the two Gulfstreams, so they are **generated in code** from Gulfstream's published dimensions. Each comes complete with:
- airfoil-section wings with blended winglets, and T-tails;
- nacelles and landing gear;
- doors and oval windows;
- probes, lights and antennas;
- a private "midnight and champagne" livery with no operator markings.

**A reproducible pipeline.** Every shipped model is produced by scripts, so it can be rebuilt exactly:

1. **Fetch** from version-pinned addresses, checked against stored checksums.
2. **Convert** the FlightGear helicopter to the web format, and generate the Gulfstreams.
3. **Optimise** meshes to a budget, compress them and convert textures to WebP, keeping part names intact. Corrections are applied here, and the walk-around details built on each model's skin are merged in.
4. **Render** light preview models and studio posters for the fleet page.

| Aircraft | Triangles | Full model | Fleet-page preview |
|---|---|---|---|
| A320 | 250,533 | 1.99 MB | 0.55 MB |
| 737 MAX 8 | 335,277 | 2.39 MB | 0.55 MB |
| 787-8 | 310,077 | 3.76 MB | 0.61 MB |
| 777-300ER | 348,313 | 1.66 MB | 0.51 MB |
| A330-900 | 235,235 | 2.39 MB | 0.64 MB |
| AW139 | 43,452 | 0.73 MB | 0.48 MB |
| G650ER | 326,114 | 1.73 MB | 0.39 MB |
| G500 | 319,586 | 1.70 MB | 0.38 MB |

**Clickable parts from any model.** A mapping file names the pieces of each model that form a part. Where a source model merges several parts into one mesh, the engine cuts it apart with invisible boxes and ellipsoids. Any model therefore becomes one selectable, highlightable mesh per part.

## 8. Architecture and performance

| Layer | Technology |
|---|---|
| Interface | React 19 with TypeScript |
| 3D rendering | three.js (WebGL) through React Three Fiber |
| Part selection | Bounding-volume hierarchies (three-mesh-bvh) for instant, precise picking on dense models |
| State and validation | Zustand stores; Zod schema checked before every build |
| Build | Vite, with the code split per page and per aircraft |
| Model tools | glTF-Transform, meshoptimizer and Draco; Playwright for automated screenshots |
| Audio | Web Audio API synthesis, with no audio files |

- **Data-driven aircraft.** Each aircraft is a folder of four data files: identity and data sheet, bilingual parts, model mapping, and systems. There is no aircraft-specific code; a new aircraft is a new folder.
- **Light on the network:**
  - the fleet page loads about 450 KB of compressed code, including the 3D engine;
  - each aircraft's content (40 to 70 KB) loads when the aircraft is opened;
  - its model (0.7 to 3.8 MB) loads when it is first shown, and the fleet-page previews are 0.4 to 0.6 MB each;
  - browsers cache the code for a year and revalidate the models daily.
- **Smooth on dense models:**
  - spatial indexes keep hovering instant on models of more than 300,000 triangles;
  - shaders compile in the background, so the scan transition never stutters;
  - reflections and shadows are generated once, not every frame;
  - sound and animation pause when the page is hidden.
- **Quality gates.** Every release passes:
  - schema validation of all 32 data files, covering translations, references between parts, systems and routes, mesh names and media;
  - type checking of the application and its tools;
  - an automated visual sweep of every aircraft and system view in a real browser.

  The data check runs before every build, so invalid content cannot be published.

## 9. Hosting, embedding and presenting

- **A static website.** The build is a folder of files with relative paths, ready for any web host or sub-folder. The project is configured for Vercel.
- **Embedding.** It runs inside an iframe on a course page, and deep links open a given aircraft, system or the fleet to scale (Appendix A). On phones, vertical swipes still scroll the course page until the learner taps to explore.
- **Offline.** Nothing is loaded from third-party servers: fonts are bundled, and the sky, floor, reflections and sound are generated in the browser.

**Presenting the demo**

1. Open the page once on the presenting computer so the models are cached, and check the sound level.
2. Press **F** for full screen, then **Enter the hangar**. The music starts and the first aircraft scans in.
3. Browse with the arrow keys, press **C** for the fleet to scale and **Enter** to open an aircraft.
4. In the explorer, fold the side panels away for a larger view on a projector.
5. Left alone, the fleet page tours the fleet by itself.

The dedication can be changed in one line of configuration, or per link with `?for=Name`.

## 10. Maintaining and extending

- **Editing content.** All text sits in one file per aircraft, with English and Arabic side by side. Images and videos can be attached to any part. One command checks every edit for missing translations, unknown references and missing media.
- **Adding an aircraft.** Copy an aircraft folder and mark it as a draft, visible only during development. Fill in its four files, render its poster and publish. No code changes are needed.
- **Replacing or rebuilding a model.** The tools inspect, optimise and fit a new model and help map it to parts. Built-in authoring tools place cutting volumes and pipe routes by clicking on the aircraft. Every model's preparation settings are recorded, so any model can be rebuilt exactly.

## 11. Licences and credits

| Model | Author | Licence |
|---|---|---|
| Airbus A320-200 | fDlruosne | CC BY 4.0 |
| Boeing 737 MAX 8 | fDlruosne | CC BY 4.0 |
| Boeing 787-8 | rocket0314 | CC BY 4.0 |
| Boeing 777-300ER | hakai315 | CC BY 4.0 |
| A330-941neo | GeoAE | CC BY 4.0 |
| AgustaWestland AW139 (FlightGear) | Heiko Schulz and contributors | GNU GPL v2 |
| Gulfstream G650ER and G500 | Built in code for this project | Project code |

Credits are shown in the application, as the CC BY licence requires, and the AW139 licence notice ships with its model. Manufacturer and operator names are used only to identify the aircraft. The generated Gulfstreams carry no operator markings or logos, and no content is taken from licensed commercial training products.

## 12. Known limitations

- Where a manufacturer publishes no position, the location shown is approximate and the part's text says so. This applies to some internal positions on the G650, G500 and AW139.
- Small walk-around items (probes, antennas and static dischargers) follow each type's published layout, but their exact stations are representative rather than taken from a measured drawing.
- Pipe, duct and cable routings are schematic.
- The AW139 model is the short-nose version of the helicopter.
- The G400 comparison figures on the G500 data sheet are Gulfstream's preliminary figures for an aircraft still in flight testing.
- The A330 model's right sharklet shows a few hairline gaps from the source model, visible only in extreme close-up.
- Content reflects the documents available in November 2026.

## Appendix A. Address options

| Option | Effect |
|---|---|
| `#/` | The fleet page |
| `#/a320`, `#/b737`, `#/b787`, `#/b777`, `#/a330`, `#/aw139`, `#/g650`, `#/g500` | Open an aircraft |
| `?lang=ar` or `?lang=en` | Start in Arabic or English |
| `?level=systems&system=fuel` | Open the Systems view on a system (`cabin`, `hydraulic`, `fuel`, `electrical`, `air`, `flight-controls`, `fire`, `drive`, `ground`) |
| `?stage=compare` | Open the fleet page on the fleet to scale |
| `?for=Name` or `?for=none` | Another name on the dedication, or none |
| `?intro=0` | Skip the welcome screen and the title card |
| `?backdrop=daylight` | Start with the daylight backdrop |
| `?sound=0` | Start with the sound off |

## Appendix B. Keyboard shortcuts

| Where | Key | Action |
|---|---|---|
| Fleet page | → / ← | Next or previous aircraft (follows the reading direction in Arabic) |
| Fleet page | Enter | Explore the aircraft on the stand |
| Fleet page | C | Fleet to scale, and back |
| Fleet page | Esc | Back from the fleet to scale |
| Explorer | Esc | Close the part card |
| Explorer | → / ← | Next or previous part |
| Explorer | R | Reset the view |
| Explorer | H | Show or hide the hotspots |
| Both | M | Sound on or off |
| Both | F | Full screen |
