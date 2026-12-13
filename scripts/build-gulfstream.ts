/**
 * Builds the two Gulfstreams in code (no free model of the GVII G500 exists,
 * and the only free G650 is a 6k-triangle shell), straight in the aircraft
 * frame: metres, nose tip on the ground line at x = 0, +X aft, +Y up, +Z port.
 *
 *   npm run build-gulfstream            # both
 *   npm run build-gulfstream -- g500    # one
 *
 * Writes assets-src/<id>/source.glb; optimise it like any other source:
 *   npm run optimize-model -- assets-src/g650/source.glb public/aircraft/g650/model.glb --preview public/aircraft/g650/preview.glb
 *
 * Overall dimensions, window counts and engine types follow Gulfstream's
 * published specifications (gulfstream.com): G650ER 30.40 × 30.35 × 7.82 m,
 * 16 oval windows, Rolls-Royce BR725; G500 27.79 × 26.31 × 7.77 m, 14 oval
 * windows, Pratt & Whitney PW814GA. Shapes between those figures are an
 * illustration. Every mesh is named after the app part it belongs to.
 *
 * Livery: a private "midnight and champagne" scheme (no operator, no logos):
 * pearl white, a midnight-blue sweep along the lower fuselage that rises into
 * the tail cone, a champagne-gold pinstripe, and a midnight fin top. It is
 * painted into textures in each surface's own parameter space (station and
 * angle for the fuselage, span and chord for the fin), so the lines stay crisp
 * at any zoom, run on across doors and the rudder, and never z-fight.
 */
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PNG } from 'pngjs'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { writeGlb } from './lib/threeToGltf.ts'

type P2 = [number, number]

interface Spec {
  id: string
  title: string
  length: number
  fuselage: { crown: P2[]; belly: P2[]; halfWidth: P2[]; end: number }
  /** Station of the radome joint. */
  radome: number
  /**
   * The two windshield panes of each side as corners (station, angle from the top of the section in degrees): front pane
   * [forward inboard, forward outboard, aft outboard, aft inboard], side window [forward upper, forward lower, aft lower,
   * aft upper].
   */
  windshield: { front: P2[]; side: P2[] }
  /** Oval windows; `exits` are the window positions (0 = first) that sit in the overwing emergency exits, on both sides. */
  windows: { count: number; first: number; pitch: number; y: number; a: number; b: number; exits: number[] }
  /** Overwing emergency exit hatch: half width and half height, centred on its window. */
  exit: { a: number; b: number }
  door: { x0: number; x1: number; y0: number; y1: number }
  baggage: { x0: number; x1: number; y0: number; y1: number }
  /**
   * Wing-to-body fairing hanging under the fuselage: a rounded tube (superellipse section, exponent `p`) whose centre is
   * `rise` above the fuselage bottom; `depth` is how far it reaches below the fuselage bottom and `width` its half width,
   * both as [station, metres]. Its top half stays inside the fuselage, so only the bulge below shows.
   */
  fairing: { x0: number; x1: number; rise: number; p: number; depth: P2[]; width: P2[] }
  wing: { rootLE: [number, number, number]; rootChord: number; tipLE: [number, number, number]; tipChord: number; t: [number, number]; twist: number }
  winglet: { height: number; cant: number; sweep: number; tipChord: number }
  fin: { rootLE: P2; rootChord: number; tipLE: P2; tipChord: number }
  hstab: { rootLE: [number, number]; rootChord: number; tipLE: [number, number, number]; tipChord: number }
  /** The pointed fairing on top of the fin where the tailplane meets it: from x0 to x1, its axis at height y, radius r. */
  cap: { x0: number; x1: number; y: number; r: number }
  /**
   * Dorsal fillet: a thin fairing on the tail cone whose top line ([station, height] points) rises into the fin's leading
   * edge; `w` is its half width at the base.
   */
  dorsal?: { top: P2[]; w: number }
  /**
   * `scallops`: lobes cut into the exhaust nozzle's trailing edge (the BR725's signature), 0 for a plain lip. `pylon`: where
   * the pylon starts and ends along the nacelle, as shares of its length.
   */
  nacelle: { x: number; length: number; y: number; z: number; r: number; scallops: number; pylon: [number, number] }
  gear: { noseX: number; noseR: number; mainX: number; mainR: number; track: number }
  /**
   * Air data sensors on the nose: `smart` = four multifunction probes, two per side (G650, each with its own
   * pressure sensors and computer); `vanes` = a pitot probe and an angle-of-attack vane on each side (G500).
   * Points are [station, height] on the skin, as in systems.json.
   */
  airData: { kind: 'smart' | 'vanes'; probes: P2[]; vanes?: P2[] }
  /**
   * Lights besides the wingtip, landing, taxi and inspection lights: `topBeacon` a red beacon on the crown as well as
   * the one under the belly, `tailCone` a white light on the tail cone, and `finCapLight` whether the white light at
   * the end of the fin-top fairing is drawn as an exterior light (the tail navigation / anti-collision light).
   */
  lights: { topBeacon: boolean; tailCone: boolean; finCapLight: boolean }
  /** Centre station of the ELT blade antenna on the crown. */
  elt: number
  /**
   * Stations kept apart from the door so they stay put when it moves: the VHF 2 blade on the belly, the end of the
   * livery's nose sweep and the first skin joint behind the flight deck.
   */
  layout: { vhf2: number; sweepEnd: number; firstJoint: number }
}

// ---------------------------------------------------------------- the two aircraft

/** Adds a datum height to profile points written as [station, height above the datum]. */
const up = (datum: number, points: P2[]): P2[] => points.map(([x, h]) => [x, Math.round((h + datum) * 1e4) / 1e4])

// G650, measured by the gulf agent (11 Dec 2026) on the FlightSafety G650/G650ER maintenance training manual
// (Documentation/Aircraft Explorer G650 Files/G650.pdf):
// - p.97, Figure 6-1, side view: vector drawing to scale, 3.6762 in per point. Its printed dimensions check: overall length
//   1197.40 in sets the scale (radome tip at x = 267.96 pt, aft end 593.68 pt), fuselage length reads 1053.9 in (printed
//   1054.05), wheelbase 536.5 (536.16), FS 243 reads 242.8, FS 805.5 reads 805.3, depth 101.17 (101.08), overall height
//   307.2 (307.03). The FS 886 extension line is drawn 17.7 in aft of its station; the printed value is used.
// - p.97, front view: 2.8324 in per point (span 99.60 ft between the extension lines).
// - p.104, Figure 6-8: window stations; p.105: WL 0 is 49.98 in below the fuselage bottom, the WL planes are parallel to
//   the fuselage centre line; p.106, Figure 6-10: orthographic plan render, 0.9478 in per pixel (span and overall length
//   both fit it); p.2540: door sizes; p.108: wing jack pads FS 752.091, BL 218.351, WL 48.697.
// Station x = (FS - 100) × 0.0254 m (FS 0 is 100 in ahead of the radome tip, p.104). Heights are written above WL 100
// (the fuselage datum, p.105) and lifted by G650_WL, the model height of WL 100: the drawing stands the aircraft 1.3°
// nose down (ground at WL +0.5 under the nose wheel, WL -11.6 under the main wheels); the model stands level, so its
// ground is the mean, WL -6.3, and WL 100 is 2.70 m up. The fin top (WL 285.9) then stands 7.42 m high, not the 7.80 m
// measured in the drawing's nose-down attitude.
const G650_WL = 2.7

const G650: Spec = {
  id: 'g650',
  title: 'Gulfstream G650ER (built in code)',
  length: 30.4,
  fuselage: {
    // p.97 side view, traced every 0.25 m (heights above WL 100): radome tip at -0.57, crown 1.2835 and bottom -1.2825
    // in the constant section (depth 101.08 in, printed), tail cone ending at the printed fuselage length, 1054.05 in =
    // 26.77 m, with the APU exhaust 0.20-0.46 above WL 100. Crown 18-23.75 m hides behind the nacelle: interpolated.
    crown: up(G650_WL, [[0, -0.57], [0.03, -0.505], [0.1, -0.435], [0.25, -0.335], [0.5, -0.19], [0.75, -0.065], [1.0, 0.035], [1.25, 0.16], [1.5, 0.29], [1.75, 0.375], [2.0, 0.53], [2.25, 0.7], [2.5, 0.865], [2.75, 0.985], [3.0, 1.075], [3.25, 1.135], [3.5, 1.185], [3.75, 1.22], [4.0, 1.24], [4.5, 1.27], [5.0, 1.2835], [17.0, 1.2835], [17.5, 1.27], [18.0, 1.25], [19.0, 1.2], [20.0, 1.14], [21.0, 1.075], [22.0, 1.005], [23.0, 0.935], [24.0, 0.84], [24.5, 0.77], [25.0, 0.7], [25.5, 0.64], [26.0, 0.575], [26.5, 0.505], [26.77, 0.46]]),
    belly: up(G650_WL, [[0, -0.57], [0.03, -0.635], [0.1, -0.68], [0.25, -0.745], [0.5, -0.85], [0.75, -0.915], [1.0, -0.99], [1.25, -1.055], [1.5, -1.105], [1.75, -1.145], [2.0, -1.18], [2.5, -1.215], [3.0, -1.235], [3.5, -1.25], [4.0, -1.265], [4.5, -1.278], [5.0, -1.2825], [18.6, -1.2825], [19.5, -1.27], [20.0, -1.23], [21.0, -1.09], [22.0, -0.92], [23.0, -0.725], [24.0, -0.515], [25.0, -0.275], [26.0, -0.015], [26.5, 0.125], [26.77, 0.2]]),
    // p.106 plan render: 1.38 m in the constant section (p.97 front view: 1.383; 2.76 m wide), tail cone 0.614 at 24.5 m.
    halfWidth: [[0, 0], [0.03, 0.084], [0.1, 0.132], [0.25, 0.229], [0.5, 0.349], [0.75, 0.45], [1.0, 0.566], [1.25, 0.656], [1.5, 0.75], [1.75, 0.835], [2.0, 0.927], [2.25, 0.985], [2.5, 1.023], [2.75, 1.066], [3.0, 1.119], [3.25, 1.16], [3.5, 1.192], [3.75, 1.234], [4.0, 1.264], [4.5, 1.336], [5.0, 1.365], [5.5, 1.38], [17.0, 1.38], [17.5, 1.36], [18.0, 1.312], [18.5, 1.264], [19.0, 1.21], [20.0, 1.1], [21.0, 0.985], [22.0, 0.87], [23.0, 0.76], [24.0, 0.66], [24.5, 0.614], [25.0, 0.518], [25.5, 0.43], [26.0, 0.33], [26.5, 0.225], [26.77, 0.16]],
    end: 26.77,
  },
  // p.97: radome joint at 1.21 m (1.10 m at its foot).
  radome: 1.21,
  // p.97 side view (glass): front pane 1.82-2.80 m, 0.40-0.76 above WL 100; side window 2.47-3.45 m; p.97 front view:
  // front panes reach 0.80 m out, side windows 1.05 m. Angles put those corners on this model's skin.
  windshield: { front: [[1.84, 5], [2.31, 52], [2.8, 38], [2.36, 5]], side: [[2.88, 39], [2.47, 56], [3.16, 66], [3.42, 51]] },
  // p.104: windows No. 1-4 at FS 354, 406.5, 459, 511.5 (6.452 m, pitch 52.5 in = 1.3335 m); p.97 shows eight a side at
  // that pitch, the fifth and sixth in the overwing exits, each 0.71 × 0.52 m (28 × 20.5 in), centred 0.23 above WL 100.
  windows: { count: 8, first: 6.4516, pitch: 1.3335, y: G650_WL + 0.23, a: 0.3556, b: 0.2604, exits: [4, 5] },
  // p.2540: four overwing exits, "approximately 30 inches wide and 26 inches high".
  exit: { a: 0.381, b: 0.33 },
  // p.2540: main entry door "on the left side of the aircraft, aft of the flight deck (FS 273-FS 309)", "approximately
  // 75 inches high and 36 inches wide"; centred on the door outline of p.97 (0.0 above WL 100).
  door: { x0: 4.394, x1: 5.309, y0: G650_WL - 0.95, y1: G650_WL + 0.955 },
  // p.2540: the baggage door is "located under the left engine", 42.5 × 35.5 in; p.97: baggage area between the
  // auxiliary pressure bulkhead (FS 805.5) and the pressure bulkhead (FS 886). Centred on the compartment, sill at the
  // floor (WL 71.063, p.97).
  baggage: { x0: 18.4, x1: 19.48, y0: G650_WL - 0.7, y1: G650_WL + 0.2 },
  // p.97 side view: below the fuselage the wing-to-body fairing reaches 1.925 below WL 100 (0.645 under the fuselage)
  // at 12-13 m and blends back between 6.0 and 19.7 m; p.97 front view: about 2.9 m wide.
  fairing: {
    x0: 6.0, x1: 19.7, rise: 0.23, p: 2.5,
    depth: [[6.0, 0], [7.0, 0.035], [8.0, 0.14], [9.0, 0.31], [10.0, 0.49], [11.0, 0.61], [12.0, 0.645], [13.0, 0.645], [14.0, 0.625], [15.0, 0.61], [16.0, 0.56], [17.0, 0.47], [18.0, 0.265], [19.0, 0.1], [19.7, 0]],
    width: [[6.0, 0.55], [7.0, 0.95], [8.0, 1.25], [9.0, 1.4], [10.0, 1.45], [16.0, 1.45], [17.0, 1.38], [18.0, 1.15], [19.0, 0.75], [19.7, 0.5]],
  },
  // p.106 plan: leading edge x = 12.0 + 0.7754 (z - 4.177), trailing edge x = 17.5 + 0.371 (z - 4.056), wing to winglet
  // at z 14.05; p.97 side view: leading edge 1.40 below WL 100 at the root, 0.69 at the tip. Mean chord of this planform
  // 4.745 m (type certificate, EASA/UK CAA: 4.756 m); the jack pads (FS 752.091, BL 218.351, WL 48.697, p.108) sit 0.09 m
  // under its lower skin at the rear spar.
  wing: { rootLE: [9.537, G650_WL - 1.4, 1.0], rootChord: 6.83, tipLE: [19.656, G650_WL - 0.69, 14.05], tipChord: 1.55, t: [0.125, 0.09], twist: -3 },
  // p.97: winglet tip leading edge at x 21.2-21.3, 1.22-1.27 above WL 100; front view: canted to reach 15.0-15.2 m out
  // (span 99.6 ft); these values put its tip there.
  winglet: { height: 2.2, cant: 70, sweep: 37, tipChord: 0.42 },
  // p.97 side view: fin leading edge x = 23.54 + 0.867 (h - 2.326), trailing edge x = 26.543 + 0.4285 (h - 0.486)
  // (h above WL 100), cut at h 0.45 (root, inside the tail cone) and 4.05 (under the tailplane).
  fin: { rootLE: [21.91, G650_WL + 0.45], rootChord: 4.62, tipLE: [25.035, G650_WL + 4.05], tipChord: 3.04 },
  // p.106 plan: leading edge x = 26.0 + 0.712 (z - 1.24), trailing edge x = 29.0 + 0.355 (z - 1.601); span 36.57 ft
  // (11.15 m, p.96); trailing-edge tip at the printed overall length, 1197.40 in = 30.41 m; p.97: 4.1 above WL 100.
  hstab: { rootLE: [25.12, G650_WL + 4.12], rootChord: 3.31, tipLE: [29.08, G650_WL + 4.1, 5.574], tipChord: 1.33 },
  // p.97: the fin-top fairing from 24.8 to 29.2 m, its top 4.722 above WL 100 (WL 285.9; p.105 "top of stab ≈ WL 286.40").
  cap: { x0: 24.8, x1: 29.2, y: G650_WL + 4.46, r: 0.27 },
  // p.97: the fin's leading edge curves down into a dorsal fillet (1.565 above WL 100 at 22.0 m, 1.64 at 22.5, 1.81 at
  // 23.0; hidden by the nacelle further forward); p.106: a narrow strip on the centre line from about 19.8 m.
  dorsal: { top: up(G650_WL, [[19.8, 1.17], [20.6, 1.33], [21.5, 1.49], [22.0, 1.565], [22.5, 1.64], [23.0, 1.81], [23.43, 2.2]]), w: 0.08 },
  // p.97 side view: inlet lip at 18.45 m, nozzle exit 23.6 m, exhaust plug to 24.3 m, 1.55 to -0.31 above WL 100; p.106:
  // 18.51 / 23.64 m, 1.66 m across, centred 2.38 m out, pylon 18.73-24.34 m; p.97 front view: fan 1.30 m, outer 1.75 m,
  // centred 2.29 m out and 0.65 above the fuselage centre. Taken: centre 2.33 m out, 0.63 above WL 100, about 1.70 m across;
  // the pylon from 18.73 m to the nozzle exit (its thin aft fairing beyond the nozzle is left out).
  nacelle: { x: 18.43, length: 5.4, y: G650_WL + 0.63, z: 2.33, r: 0.87, scallops: 24, pylon: [0.055, 0.97] },
  // p.97: nose axle at the wheelbase line (x 2.326; wheel 0.30 m radius), main axle 536.16 in behind it (15.95-15.98,
  // wheel 0.46 m); front view: main wheel pairs centred 2.15 m out.
  gear: { noseX: 2.33, noseR: 0.29, mainX: 15.975, mainR: 0.45, track: 2.15 },
  // Four multifunction probes, two a side (p.3235, Figure AVN-95; p.1458, Figure 30-2): kept where they were against
  // the windshield (0.47 and 0.32 m ahead of its foot) at their old heights on the section.
  airData: { kind: 'smart', probes: [[1.35, G650_WL + 0.05], [1.5, G650_WL - 0.46]] },
  // Same manual: one red anti-collision beacon, under the fuselage (Figure 33-28 p.1857, Figure 33-32 p.1861, powered
  // through BCN LT BOT, p.1877); the white tail navigation / anti-collision light is in the fin-top fairing
  // ("AFT NAV / ACL", Figure 33-28; Figure 33-30 p.1859). No crown beacon and no tail-cone light.
  lights: { topBeacon: false, tailCone: false, finCapLight: true },
  // ELT antenna "on the top of the aircraft at FS 825" (p.670, Figure 25-54).
  elt: 18.415,
  // VHF 2 and the livery sweep were drawn around the old door and stay where they were (no document places them);
  // the first skin joint is the M-DBAY splice at FS 324.5 (Figure 6-8, p.104).
  layout: { vhf2: 6.02, sweepEnd: 5.27, firstJoint: 5.702 },
}

const G500: Spec = {
  id: 'g500',
  title: 'Gulfstream G500 (built in code)',
  length: 27.79,
  // Profile stations measured on the long-lens N50PH GVII-G500 photograph
  // (Wikimedia Commons, 55245354631), scaled to the published overall length.
  // The photographs of S/N 72030 and 72047 corroborate the revised nose and
  // tail extent. These estimates are modelling stations, with perspective error.
  fuselage: {
    crown: [[0, 1.9], [0.03, 1.99], [0.1, 2.07], [0.25, 2.16], [0.9, 2.47], [1.75, 2.91], [2.5, 3.32], [3.25, 3.54], [4.35, 3.62], [5.3, 3.63], [16.6, 3.63], [19.3, 3.58], [21.35, 3.47], [22.7, 3.33], [23.65, 3.25], [23.95, 3.23]],
    belly: [[0, 1.9], [0.03, 1.81], [0.1, 1.73], [0.25, 1.63], [0.9, 1.38], [1.9, 1.16], [3.0, 1.0], [4.4, 0.93], [5.7, 0.92], [14.8, 0.92], [17.8, 1.07], [19.75, 1.45], [21.35, 2.05], [22.7, 2.58], [23.65, 2.84], [23.95, 2.88]],
    halfWidth: [[0, 0], [0.03, 0.085], [0.1, 0.17], [0.25, 0.28], [0.6, 0.47], [1.2, 0.72], [2.2, 1.03], [3.4, 1.21], [4.6, 1.28], [5.3, 1.3], [16.3, 1.3], [18.7, 1.21], [20.65, 0.98], [22.1, 0.66], [23.15, 0.37], [23.65, 0.24], [23.95, 0.19]],
    end: 23.95,
  },
  radome: 1.55,
  windshield: { front: [[1.75, 5], [2.14, 47], [2.85, 52], [2.66, 5]], side: [[2.34, 55], [2.57, 86], [3.57, 84], [3.21, 56]] },
  windows: { count: 7, first: 6.38, pitch: 1.31, y: 2.57, a: 0.355, b: 0.26, exits: [3, 4] },
  exit: { a: 0.49, b: 0.5 },
  // Sill at the cabin floor (1.4 m in this section).
  door: { x0: 4.32, x1: 5.24, y0: 1.42, y1: 3.42 },
  baggage: { x0: 18.7, x1: 19.55, y0: 1.66, y1: 2.5 },
  fairing: { x0: 7.9, x1: 16.79, rise: 0.42, p: 2, depth: [[7.9, 0], [12.34, 0.05], [16.79, 0]], width: [[7.9, 0.4], [12.34, 1.34], [16.79, 0.4]] },
  // EASA TCDS IM.A.595: MAC 4.0894 m, its leading edge at fuselage station 582.5 in with the datum 100 in
  // ahead of the radome, i.e. 12.26 m behind the nose; this planform puts it there.
  wing: { rootLE: [9.38, 1.33, 0.95], rootChord: 5.7, tipLE: [17.98, 1.936, 12.43], tipChord: 1.15, t: [0.125, 0.09], twist: -3 },
  winglet: { height: 1.75, cant: 75, sweep: 42, tipChord: 0.38 },
  fin: { rootLE: [20.2, 3.2], rootChord: 3.95, tipLE: [22.4, 7.36], tipChord: 3.4 },
  hstab: { rootLE: [22.6, 7.49], rootChord: 3.08, tipLE: [26.48, 7.41, 5.0], tipChord: 1.31 },
  cap: { x0: 22, x1: 26.05, y: 7.445, r: 0.3 },
  nacelle: { x: 16.3, length: 5.1, y: 3.2, z: 2.48, r: 0.74, scallops: 0, pylon: [0.28, 0.8] },
  gear: { noseX: 2.35, noseR: 0.27, mainX: 14.6, mainR: 0.42, track: 2.1 },
  airData: { kind: 'vanes', probes: [[2.1, 2.3]], vanes: [[2.35, 1.95]] },
  // No G500 document places these: the lights, the ELT blade (just ahead of the baggage door), the VHF 2 blade and
  // the livery stations are those the model was first drawn with.
  lights: { topBeacon: true, tailCone: true, finCapLight: false },
  elt: 18.22,
  layout: { vhf2: 5.7, sweepEnd: 4.95, firstJoint: 4.4 },
}

// ---------------------------------------------------------------- materials

const PAINT = { roughness: 0.3, metalness: 0.02, clearcoat: 0.8, clearcoatRoughness: 0.08 }
const mat = {
  paint: new THREE.MeshPhysicalMaterial({ name: 'paint', color: '#f3f5f8', ...PAINT }),
  /** Fuselage skin, doors and tail cone: white factor, colours from the livery texture. */
  livery: new THREE.MeshPhysicalMaterial({ name: 'livery', color: '#ffffff', ...PAINT }),
  /** Fin and rudder skins, with the fin's own livery texture. */
  liveryFin: new THREE.MeshPhysicalMaterial({ name: 'livery-fin', color: '#ffffff', ...PAINT }),
  navy: new THREE.MeshPhysicalMaterial({ name: 'midnight', color: '#0e1b30', ...PAINT }),
  // Tinted glass that mirrors the studio: reads as glass rather than as black holes.
  glass: new THREE.MeshPhysicalMaterial({ name: 'glass', color: '#3a4656', roughness: 0.05, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.02 }),
  gasket: new THREE.MeshStandardMaterial({ name: 'gasket', color: '#30363f', roughness: 0.55, metalness: 0.1 }),
  seam: new THREE.MeshStandardMaterial({ name: 'seam', color: '#8a929d', roughness: 0.6, metalness: 0.05 }),
  leading: new THREE.MeshPhysicalMaterial({ name: 'leading-edge', color: '#c7cdd4', roughness: 0.26, metalness: 0.92, clearcoat: 0.3 }),
  lip: new THREE.MeshPhysicalMaterial({ name: 'inlet-lip', color: '#d9dee4', roughness: 0.18, metalness: 1, clearcoat: 0.4 }),
  exhaust: new THREE.MeshStandardMaterial({ name: 'exhaust', color: '#8c8f95', roughness: 0.38, metalness: 0.95 }),
  dark: new THREE.MeshStandardMaterial({ name: 'engine-dark', color: '#17191d', roughness: 0.5, metalness: 0.6 }),
  fan: new THREE.MeshStandardMaterial({ name: 'fan', color: '#2b2f35', roughness: 0.32, metalness: 0.9, side: THREE.DoubleSide }),
  rubber: new THREE.MeshStandardMaterial({ name: 'tyre', color: '#141518', roughness: 0.86, metalness: 0 }),
  hub: new THREE.MeshStandardMaterial({ name: 'hub', color: '#aeb4bb', roughness: 0.35, metalness: 0.85 }),
  strut: new THREE.MeshStandardMaterial({ name: 'strut', color: '#c9ced4', roughness: 0.3, metalness: 0.75 }),
  chrome: new THREE.MeshStandardMaterial({ name: 'chrome', color: '#e6e9ed', roughness: 0.12, metalness: 1 }),
  bay: new THREE.MeshStandardMaterial({ name: 'gear-bay', color: '#5d636b', roughness: 0.7, metalness: 0.2 }),
  red: new THREE.MeshStandardMaterial({ name: 'light-red', color: '#ff2a2a', emissive: '#ff1a1a', emissiveIntensity: 0.9, roughness: 0.3 }),
  green: new THREE.MeshStandardMaterial({ name: 'light-green', color: '#2aff6a', emissive: '#18ff5a', emissiveIntensity: 0.9, roughness: 0.3 }),
  white: new THREE.MeshStandardMaterial({ name: 'light-white', color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.7, roughness: 0.3 }),
  antenna: new THREE.MeshStandardMaterial({ name: 'antenna', color: '#e8ebef', roughness: 0.45, metalness: 0.1 }),
}

// ---------------------------------------------------------------- helpers

/** Monotone cubic (Fritsch–Carlson) through the points: smooth, never overshoots. */
function curve(points: P2[]) {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const n = xs.length
  const d: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
  const m = new Array<number>(n)
  m[0] = d[0]
  m[n - 1] = d[n - 2]
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0]
    if (x >= xs[n - 1]) return ys[n - 1]
    let i = 0
    while (x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = (x - xs[i]) / h
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
  }
}

/**
 * A grid surface (u along nu+1 rows, v along nv+1 columns), smooth-shaded. closeV joins the
 * last column to the first. `uv` gives texture coordinates (a closed grid only where the
 * coordinates do not wrap, e.g. a door outline away from the texture's seam).
 */
function grid(nu: number, nv: number, f: (u: number, v: number) => THREE.Vector3, opts: { closeV?: boolean; flip?: boolean; uv?: (u: number, v: number) => [number, number] } = {}) {
  const cols = opts.closeV ? nv : nv + 1
  const pos: number[] = []
  const uvs: number[] = []
  for (let i = 0; i <= nu; i++)
    for (let j = 0; j < cols; j++) {
      const p = f(i / nu, j / nv)
      pos.push(p.x, p.y, p.z)
      if (opts.uv) uvs.push(...opts.uv(i / nu, j / nv))
    }
  const idx: number[] = []
  for (let i = 0; i < nu; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * cols + j
      const b = i * cols + ((j + 1) % cols)
      const c = (i + 1) * cols + j
      const e = (i + 1) * cols + ((j + 1) % cols)
      if (opts.flip) idx.push(a, b, c, b, e, c)
      else idx.push(a, c, b, b, c, e)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  if (opts.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** An open grid wrapped all the way round (first and last columns coincide): share their normals so the seam does not show. */
function weldSeam(g: THREE.BufferGeometry, nu: number, nv: number) {
  const n = g.getAttribute('normal')
  const cols = nv + 1
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  for (let i = 0; i <= nu; i++) {
    const i0 = i * cols
    const i1 = i * cols + nv
    a.fromBufferAttribute(n, i0).add(b.fromBufferAttribute(n, i1)).normalize()
    n.setXYZ(i0, a.x, a.y, a.z)
    n.setXYZ(i1, a.x, a.y, a.z)
  }
  n.needsUpdate = true
  return g
}

/**
 * Makes every triangle face outwards: `out(p)` gives the outward direction at
 * a point of the surface (from a known inside reference). Winding is uniform
 * across a grid, so the majority decides; normals are recomputed.
 */
function orient(g: THREE.BufferGeometry, out: (p: THREE.Vector3) => THREE.Vector3) {
  const pos = g.getAttribute('position')
  const idx = g.getIndex()!
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  let score = 0
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i))
    b.fromBufferAttribute(pos, idx.getX(i + 1))
    c.fromBufferAttribute(pos, idx.getX(i + 2))
    const n = b.clone().sub(a).cross(c.clone().sub(a))
    if (n.lengthSq() < 1e-14) continue
    score += Math.sign(n.dot(out(a.clone().add(b).add(c).multiplyScalar(1 / 3))))
  }
  if (score < 0) {
    const arr = idx.array as Uint32Array | Uint16Array
    for (let i = 0; i < arr.length; i += 3) {
      const t = arr[i + 1]
      arr[i + 1] = arr[i + 2]
      arr[i + 2] = t
    }
    idx.needsUpdate = true
  }
  g.computeVertexNormals()
  return g
}

/** A surface of revolution about the X axis through (cx, cy, cz): profile points are [x, r]. */
function lathe(profile: P2[], seg: number, center: THREE.Vector3, inward = false) {
  const g = grid(
    profile.length - 1,
    seg,
    (u, v) => {
      const k = Math.round(u * (profile.length - 1))
      const [x, r] = profile[k]
      const a = v * Math.PI * 2
      return new THREE.Vector3(center.x + x, center.y + r * Math.cos(a), center.z + r * Math.sin(a))
    },
    { closeV: true },
  )
  // Faces point away from the axis (an outer skin) or towards it (a duct seen from inside).
  return orient(g, (p) => new THREE.Vector3(0, p.y - center.y, p.z - center.z).multiplyScalar(inward ? -1 : 1))
}

const cosSpace = (k: number) => (1 - Math.cos(Math.PI * k)) / 2

class Builder {
  root = new THREE.Group()
  add(name: string, geometry: THREE.BufferGeometry, material: THREE.Material) {
    const m = new THREE.Mesh(geometry, material)
    m.name = name
    this.root.add(m)
    return m
  }
}

// ---------------------------------------------------------------- the fuselage

function makeFuselage(spec: Spec) {
  const crown = curve(spec.fuselage.crown)
  const belly = curve(spec.fuselage.belly)
  const hw = curve(spec.fuselage.halfWidth)
  const end = spec.fuselage.end
  /** Skin point at station x and angle th (0 = top, +PI/2 = port side), pushed out by `out`. */
  const point = (x: number, th: number, out = 0) => {
    const c = crown(x)
    const b = belly(x)
    const yc = (c + b) / 2
    const h = (c - b) / 2 + out
    const w = hw(x) + out
    return new THREE.Vector3(x, yc + h * Math.cos(th), w * Math.sin(th))
  }
  /** Angle of the skin at station x for height y, on the side given by `side` (+1 port, -1 starboard). */
  const angleAt = (x: number, y: number, side: 1 | -1) => {
    const c = crown(x)
    const b = belly(x)
    const k = THREE.MathUtils.clamp((y - (c + b) / 2) / ((c - b) / 2), -1, 1)
    return side * Math.acos(k)
  }
  /** Outward direction of the skin at a point: away from the fuselage's centre line. */
  const outward = (p: THREE.Vector3) => new THREE.Vector3(0, p.y - (crown(p.x) + belly(p.x)) / 2, p.z)
  /** Stations: dense at the rounded nose and the tail cone. */
  const station = (u: number) => end * (u < 0.5 ? 0.5 * Math.pow(2 * u, 1.6) : 1 - 0.5 * Math.pow(2 - 2 * u, 1.15))
  /**
   * Livery texture coordinates of a skin point: u along the length, v round the section starting
   * at the belly (th = PI), through starboard (0.25), the crown (0.5) and port (0.75), back to the belly.
   */
  const uvOf = (x: number, th: number): [number, number] => {
    let a = th
    while (a < Math.PI) a += Math.PI * 2
    while (a >= Math.PI * 3) a -= Math.PI * 2
    return [x / end, (a - Math.PI) / (Math.PI * 2)]
  }
  /** Half-width of the skin at station x and height y (0 above the crown or below the belly). */
  const skinZ = (x: number, y: number) => {
    const c = crown(x)
    const b = belly(x)
    const k = (y - (c + b) / 2) / ((c - b) / 2)
    return Math.abs(k) >= 1 ? 0 : hw(x) * Math.sqrt(1 - k * k)
  }
  return { crown, belly, hw, point, angleAt, station, end, outward, uvOf, skinZ }
}

type Fus = ReturnType<typeof makeFuselage>

/** The wing-to-body fairing under the fuselage (Spec.fairing): its surface and the outer skin under any point. */
function makeFairing(spec: Spec, f: Fus) {
  const s = spec.fairing
  const depth = curve(s.depth)
  const width = curve(s.width)
  const yc = (x: number) => f.belly(x) + s.rise
  const half = (x: number) => s.rise + depth(x)
  const e = 2 / s.p
  const pow = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), e)
  /** Surface point at station x and angle a (0 = top, PI = bottom, +PI/2 = port). */
  const point = (x: number, a: number) => new THREE.Vector3(x, yc(x) + half(x) * pow(Math.cos(a)), width(x) * pow(Math.sin(a)))
  /** Outward normal of the section at a surface point (the slope along the length is left out). */
  const normal = (p: THREE.Vector3) => {
    const dy = (p.y - yc(p.x)) / half(p.x)
    const dz = p.z / width(p.x)
    const g = (v: number, k: number) => Math.sign(v) * Math.pow(Math.abs(v), s.p - 1) / k
    return new THREE.Vector3(0, g(dy, half(p.x)), g(dz, width(p.x))).normalize()
  }
  const inside = (x: number) => x > s.x0 && x < s.x1
  /** The outer skin straight below (x, z): the fairing where it hangs lower than the fuselage, else the fuselage. */
  const below = (x: number, z = 0) => {
    const c = f.crown(x)
    const b = f.belly(x)
    const k = Math.min(1, Math.abs(z) / f.hw(x))
    const fus = new THREE.Vector3(x, (c + b) / 2 - ((c - b) / 2) * Math.sqrt(1 - k * k), z)
    if (inside(x) && Math.abs(z) < width(x)) {
      const dy = half(x) * Math.pow(1 - Math.pow(Math.abs(z) / width(x), s.p), 1 / s.p)
      const fp = new THREE.Vector3(x, yc(x) - dy, z)
      if (fp.y < fus.y) return { point: fp, normal: normal(fp) }
    }
    return { point: fus, normal: f.outward(fus.clone()).normalize() }
  }
  return { point, normal, below, yc, half, width, x0: s.x0, x1: s.x1 }
}

/** A patch of skin between stations x0..x1 and heights y0..y1 on one side, slightly proud of the skin. */
function skinPatch(f: Fus, x0: number, x1: number, y0: number, y1: number, side: 1 | -1, out: number, steps = 10) {
  const g = grid(steps, steps, (u, v) => {
    const x = x0 + (x1 - x0) * u
    const y = y0 + (y1 - y0) * v
    return f.point(x, f.angleAt(x, y, side), out)
  })
  return orient(g, f.outward)
}

/** A rounded-rectangle or oval ring (or disc) on the skin: an outline on the fuselage side. */
function skinOutline(f: Fus, cx: number, cy: number, ax: number, ay: number, side: 1 | -1, out: number, opts: { width?: number; disc?: boolean; power?: number; uv?: boolean }) {
  const power = opts.power ?? 2
  const shape = (r: number, phi: number): [number, number] => {
    // Superellipse: power 2 = ellipse, higher = rounder rectangle.
    const c = Math.cos(phi)
    const s = Math.sin(phi)
    return [cx + ax * r * Math.sign(c) * Math.pow(Math.abs(c), 2 / power), cy + ay * r * Math.sign(s) * Math.pow(Math.abs(s), 2 / power)]
  }
  const width = opts.width ?? 0.03
  const rIn = opts.disc ? 0 : 1 - width / Math.min(ax, ay)
  const at = (u: number, v: number) => {
    const r = Math.max(0.002, rIn + (1 - rIn) * u)
    const [x, y] = shape(r, v * Math.PI * 2)
    return { x, th: f.angleAt(x, y, side) }
  }
  const g = grid(
    opts.disc ? 8 : 1,
    96,
    (u, v) => {
      const { x, th } = at(u, v)
      return f.point(x, th, out)
    },
    {
      closeV: true,
      // Doors carry the livery: coordinates from the skin position, so the stripes run on across them.
      uv: opts.uv
        ? (u, v) => {
            const { x, th } = at(u, v)
            return f.uvOf(x, th)
          }
        : undefined,
    },
  )
  return orient(g, f.outward)
}

function buildFuselage(b: Builder, spec: Spec, f: Fus) {
  const seg = 144
  const skin = (name: string, x0: number, x1: number, rows: number) => {
    const g = grid(rows, seg, (u, v) => f.point(x0 + (x1 - x0) * u, v * Math.PI * 2), { closeV: true })
    b.add(name, g, mat.paint)
  }
  // Split the skin into the radome, the main fuselage and the tail cone (APU) along stations.
  const radomeEnd = spec.radome
  const apuStart = f.end - 1.15
  const rows = 300
  const stations: number[] = []
  for (let i = 0; i <= rows; i++) stations.push(f.station(i / rows))
  const between = (a: number, z: number) => stations.filter((x) => x >= a && x <= z)
  // The loft is open round the section (its texture seam runs along the belly), with the seam's normals shared.
  const loft = (name: string, x0: number, x1: number) => {
    const xs = [x0, ...between(x0 + 1e-3, x1 - 1e-3), x1]
    const nu = xs.length - 1
    const xAt = (u: number) => xs[Math.round(u * nu)]
    const g = grid(nu, seg, (u, v) => f.point(xAt(u), Math.PI + v * Math.PI * 2), { uv: (u, v) => [xAt(u) / f.end, v] })
    b.add(name, weldSeam(orient(g, f.outward), nu, seg), mat.livery)
  }
  void skin
  loft('radome', 0, radomeEnd)
  loft('fuselage', radomeEnd, apuStart)
  loft('apu', apuStart, f.end)
  // APU exhaust: a dark recessed ring closing the tail cone.
  const tail = f.point(f.end, 0)
  const ry = (f.crown(f.end) - f.belly(f.end)) / 2
  const rz = f.hw(f.end)
  const yc = (f.crown(f.end) + f.belly(f.end)) / 2
  const aft = (p: THREE.Vector3) => new THREE.Vector3(1, 0, 0).add(new THREE.Vector3(0, p.y - yc, p.z).multiplyScalar(0.01))
  b.add('apu', orient(grid(6, 48, (u, v) => new THREE.Vector3(f.end - 0.05 * u, yc + ry * (1 - u * 0.75) * Math.cos(v * Math.PI * 2), rz * (1 - u * 0.75) * Math.sin(v * Math.PI * 2)), { closeV: true }), aft), mat.exhaust)
  b.add('apu', orient(grid(1, 48, (u, v) => new THREE.Vector3(f.end - 0.05, yc + ry * 0.25 * (1 - u) * Math.cos(v * Math.PI * 2), rz * 0.25 * (1 - u) * Math.sin(v * Math.PI * 2)), { closeV: true }), aft), mat.dark)
  void tail

  // Radome seam
  b.add('radome', orient(grid(1, seg, (u, v) => f.point(radomeEnd - 0.006 + 0.012 * u, v * Math.PI * 2, 0.0025), { closeV: true }), f.outward), mat.seam)

  // Panoramic oval windows on both sides, each glass on a dark gasket.
  const w = spec.windows
  for (let i = 0; i < w.count; i++) {
    const x = w.first + i * w.pitch
    for (const side of [1, -1] as const) {
      b.add('fuselage', skinOutline(f, x, w.y, w.a + 0.035, w.b + 0.035, side, 0.004, { disc: true }), mat.gasket)
      b.add('fuselage', skinOutline(f, x, w.y, w.a, w.b, side, 0.008, { disc: true }), mat.glass)
    }
  }
  // Main entry airstair door (port, behind the flight deck).
  const d = spec.door
  const dcx = (d.x0 + d.x1) / 2
  const dcy = (d.y0 + d.y1) / 2
  b.add('passenger-doors', skinOutline(f, dcx, dcy, (d.x1 - d.x0) / 2, (d.y1 - d.y0) / 2, 1, 0.0032, { disc: true, power: 5, uv: true }), mat.livery)
  b.add('passenger-doors', skinOutline(f, dcx, dcy, (d.x1 - d.x0) / 2, (d.y1 - d.y0) / 2, 1, 0.0045, { width: 0.018, power: 5 }), mat.seam)
  // Four overwing emergency exits (two each side, over the wing), each framing one window.
  const e = spec.exit
  for (const k of w.exits)
    for (const side of [1, -1] as const) {
      const ex = w.first + k * w.pitch
      b.add('emergency-exits', skinOutline(f, ex, w.y, e.a, e.b, side, 0.0032, { disc: true, power: 5, uv: true }), mat.livery)
      b.add('emergency-exits', skinOutline(f, ex, w.y, e.a, e.b, side, 0.0045, { width: 0.018, power: 5 }), mat.seam)
      b.add('emergency-exits', skinOutline(f, ex, w.y, w.a, w.b, side, 0.009, { disc: true }), mat.glass)
    }
  // Baggage door (port, aft).
  const g = spec.baggage
  const gcx = (g.x0 + g.x1) / 2
  const gcy = (g.y0 + g.y1) / 2
  b.add('cargo-doors', skinOutline(f, gcx, gcy, (g.x1 - g.x0) / 2, (g.y1 - g.y0) / 2, 1, 0.0032, { disc: true, power: 5, uv: true }), mat.livery)
  b.add('cargo-doors', skinOutline(f, gcx, gcy, (g.x1 - g.x0) / 2, (g.y1 - g.y0) / 2, 1, 0.0045, { width: 0.016, power: 5 }), mat.seam)
}

/** Four-pane Gulfstream windshield, all in the cockpit part. */
function buildCockpit(b: Builder, spec: Spec, f: Fus) {
  // Corners in (station, angle from the top in degrees), from the centre post outwards.
  const panes: P2[][] = [spec.windshield.front, spec.windshield.side]
  const toDeg = Math.PI / 180
  for (const side of [1, -1] as const)
    for (const pane of panes) {
      const patch = (inset: number, out: number) =>
        orient(
          grid(10, 10, (u, v) => {
            // Bilinear in (x, angle) between the four corners, inset towards the centre for the glass.
            const lerp = (a: [number, number], c: [number, number], t: number): [number, number] => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t]
            const uu = inset + (1 - 2 * inset) * u
            const vv = inset + (1 - 2 * inset) * v
            const top = lerp(pane[0], pane[3], uu)
            const bottom = lerp(pane[1], pane[2], uu)
            const [x, a] = lerp(top, bottom, vv)
            return f.point(x, side * a * toDeg, out)
          }),
          f.outward,
        )
      b.add('cockpit', patch(0, 0.004), mat.gasket)
      b.add('cockpit', patch(0.045, 0.009), mat.glass)
    }
}

// ---------------------------------------------------------------- lifting surfaces

/** NACA-like section: thickness and camber at chord position c (0..1), for thickness ratio t. */
function section(c: number, t: number, camber: number) {
  const th = 5 * t * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4)
  const p = 0.42
  const yc = c < p ? (camber / (p * p)) * (2 * p * c - c * c) : (camber / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * c - c * c)
  return { up: yc + th, low: yc - th }
}

interface Planform {
  rootLE: THREE.Vector3
  tipLE: THREE.Vector3
  rootChord: number
  tipChord: number
  t: [number, number]
  camber: number
  /** Axis the surface spans along ('z' wing / tailplane, 'y' fin). */
  axis: 'z' | 'y'
  twist?: number
}

/** A point of a lifting surface: span fraction s, chord fraction c, upper (+1) or lower (-1) side. */
function surfacePoint(p: Planform, s: number, c: number, side: 1 | -1) {
  const le = p.rootLE.clone().lerp(p.tipLE, s)
  const chord = p.rootChord + (p.tipChord - p.rootChord) * s
  const t = p.t[0] + (p.t[1] - p.t[0]) * s
  const sec = section(c, t, p.camber)
  const off = (side > 0 ? sec.up : sec.low) * chord
  const tw = ((p.twist ?? 0) * s * Math.PI) / 180
  const dx = c * chord - 0.25 * chord
  const x = le.x + 0.25 * chord + dx * Math.cos(tw)
  const thick = off - dx * Math.sin(tw)
  return p.axis === 'z' ? new THREE.Vector3(x, le.y + thick, le.z) : new THREE.Vector3(x, le.y, le.z + thick)
}

const flipZ = (v: THREE.Vector3) => {
  v.z = -v.z
  return v
}
/** Chord spacing: dense at the leading edge when the cell starts there. */
const chordAt = (c0: number, c1: number, v: number) => c0 + (c1 - c0) * (c0 < 0.005 ? 1 - Math.cos((v * Math.PI) / 2) : v)

/** One rectangle of a surface in (span, chord) fractions, for the given skins, each facing outwards. */
function surfaceCell(p: Planform, s0: number, s1: number, c0: number, c1: number, mirror: boolean, skins: (1 | -1)[] = [1, -1], ns = 12, nc = 14, uv = false) {
  const geos: THREE.BufferGeometry[] = []
  for (const side of skins) {
    const g = grid(
      ns,
      nc,
      (u, v) => {
        const pt = surfacePoint(p, s0 + (s1 - s0) * u, chordAt(c0, c1, v), side)
        return mirror ? flipZ(pt) : pt
      },
      // Texture coordinates are the planform's own (span, chord) fractions.
      { uv: uv ? (u, v) => [s0 + (s1 - s0) * u, chordAt(c0, c1, v)] : undefined },
    )
    // The upper skin faces up (the fin's port skin faces port), the lower skin the other way.
    const dir = p.axis === 'z' ? new THREE.Vector3(0, side, 0) : new THREE.Vector3(0, 0, side)
    geos.push(orient(g, () => dir))
  }
  return mergeGeometries(geos)!
}

/** Spanwise direction of a planform (towards the tip), on the side being built. */
function spanDir(p: Planform, mirror: boolean) {
  const d = p.tipLE.clone().sub(p.rootLE).normalize()
  return mirror ? flipZ(d) : d
}

/** A rib closing a surface at span fraction s between two chord fractions, facing in or out along the span. */
function endCap(p: Planform, s: number, c0: number, c1: number, mirror: boolean, outboard: boolean) {
  const g = grid(16, 1, (u, v) => {
    const pt = surfacePoint(p, s, chordAt(c0, c1, u), v < 0.5 ? 1 : -1)
    return mirror ? flipZ(pt) : pt
  })
  const d = spanDir(p, mirror).multiplyScalar(outboard ? 1 : -1)
  return orient(g, () => d)
}

/** A spar-like strip across the thickness at chord fraction c, between two spans, facing aft (or forward). */
function chordCap(p: Planform, s0: number, s1: number, c: number, mirror: boolean, aft: boolean) {
  const g = grid(Math.max(2, Math.round((s1 - s0) * 40)), 1, (u, v) => {
    const pt = surfacePoint(p, s0 + (s1 - s0) * u, c, v < 0.5 ? 1 : -1)
    return mirror ? flipZ(pt) : pt
  })
  const d = new THREE.Vector3(aft ? 1 : -1, 0, 0)
  return orient(g, () => d)
}

/** A thin panel line on a skin along constant chord c (or constant span s when `along` is 's'). */
function seamLine(p: Planform, mirror: boolean, side: 1 | -1, from: [number, number], to: [number, number], width = 0.012) {
  const g = grid(Math.max(4, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) * 80)), 1, (u, v) => {
    const s = from[0] + (to[0] - from[0]) * u
    const c = from[1] + (to[1] - from[1]) * u
    const pt = surfacePoint(p, s, c, side)
    // Offset across the line within the skin, then a hair above it.
    const a = surfacePoint(p, s, c + 0.002, side).sub(surfacePoint(p, s, c - 0.002, side)).normalize()
    const b = surfacePoint(p, Math.min(1, s + 0.002), c, side).sub(surfacePoint(p, Math.max(0, s - 0.002), c, side)).normalize()
    const across = from[1] === to[1] ? a : b
    pt.addScaledVector(across, (v - 0.5) * width)
    if (p.axis === 'z') pt.y += side * 0.003
    else pt.z += side * 0.003
    return mirror ? flipZ(pt) : pt
  })
  const dir = p.axis === 'z' ? new THREE.Vector3(0, side, 0) : new THREE.Vector3(0, 0, side)
  return orient(g, () => dir)
}

/** A closed moving surface (flap, aileron, rudder, elevator): both skins, the two end ribs and the nose. */
function controlSurface(b: Builder, part: string, p: Planform, s0: number, s1: number, c0: number, mirror: boolean, look: { skin?: THREE.Material; uv?: boolean; inner?: THREE.Material; outer?: THREE.Material } = {}) {
  const e = 0.002
  const ns = Math.max(4, Math.round((s1 - s0) * 70))
  b.add(part, surfaceCell(p, s0 + e, s1 - e, c0, 1, mirror, [1, -1], ns, 10, look.uv), look.skin ?? mat.paint)
  b.add(part, endCap(p, s0 + e, c0, 1, mirror, false), look.inner ?? mat.paint)
  b.add(part, endCap(p, s1 - e, c0, 1, mirror, true), look.outer ?? mat.paint)
  b.add(part, chordCap(p, s0 + e, s1 - e, c0, mirror, false), mat.paint)
}

function buildWing(b: Builder, spec: Spec) {
  const w = spec.wing
  const p: Planform = { rootLE: new THREE.Vector3(...w.rootLE), tipLE: new THREE.Vector3(...w.tipLE), rootChord: w.rootChord, tipChord: w.tipChord, t: w.t, camber: 0.018, axis: 'z', twist: w.twist }
  const FLAP = 0.72
  const AIL = 0.74
  const SPOIL = 0.58
  // The main gear sits in a fixed trailing-edge section at the wing root (behind the rear spar, where the
  // gear beam is); the inboard flap starts just outboard of the wheels.
  const GEAR = Math.round(((spec.gear.track + 0.5 - w.rootLE[2]) / (w.tipLE[2] - w.rootLE[2])) * 1000) / 1000
  const flaps: [number, number][] = [
    [GEAR, 0.33],
    [0.33, 0.6],
  ]
  const ailerons: [number, number][] = [[0.63, 0.92]]
  const spoilers: [number, number][] = [
    [0.2, 0.33],
    [0.33, 0.46],
    [0.46, 0.6],
  ]
  const S = [0, 0.04, GEAR, 0.2, 0.33, 0.46, 0.6, 0.63, 0.92, 1]
  console.log(`${spec.id}: inboard flaps from span fraction ${GEAR}`)
  for (const mirror of [false, true]) {
    for (let i = 0; i < S.length - 1; i++) {
      const s0 = S[i]
      const s1 = S[i + 1]
      const ns = Math.max(3, Math.round((s1 - s0) * 70))
      const te = s0 >= GEAR && s1 <= 0.6 ? FLAP : s0 >= 0.63 && s1 <= 0.92 ? AIL : 1
      const spoiler = s0 >= 0.2 && s1 <= 0.6
      // Bright metal leading edge (thermally de-iced on Gulfstreams), then the painted wing box.
      b.add('wings', surfaceCell(p, s0, s1, 0, 0.07, mirror, [1, -1], ns, 14), mat.leading)
      if (spoiler) {
        b.add('wings', surfaceCell(p, s0, s1, 0.07, SPOIL, mirror, [1], ns, 14), mat.paint)
        b.add('wings', surfaceCell(p, s0, s1, 0.07, te, mirror, [-1], ns, 16), mat.paint)
      } else b.add('wings', surfaceCell(p, s0, s1, 0.07, te, mirror, [1, -1], ns, 16), mat.paint)
      // Rear spar strip closing the box ahead of the flaps and ailerons.
      if (te < 1) b.add('wings', chordCap(p, s0, s1, te, mirror, true), mat.bay)
    }
    for (const [s0, s1] of spoilers) b.add('fc-spoilers', surfaceCell(p, s0, s1, SPOIL, FLAP, mirror, [1], 10, 6), mat.paint)
    for (const [s0, s1] of flaps) controlSurface(b, 'flaps', p, s0, s1, FLAP, mirror)
    for (const [s0, s1] of ailerons) controlSurface(b, 'ailerons', p, s0, s1, AIL, mirror)
    // Panel lines: spoiler outlines and the leading-edge joint.
    b.add('fc-spoilers', seamLine(p, mirror, 1, [0.2, SPOIL], [0.6, SPOIL]), mat.seam)
    for (const s of [0.2, 0.33, 0.46, 0.6]) b.add('fc-spoilers', seamLine(p, mirror, 1, [s, SPOIL], [s, FLAP]), mat.seam)
    b.add('wings', seamLine(p, mirror, 1, [0, 0.07], [1, 0.07], 0.008), mat.seam)
    buildWinglet(b, spec, p, mirror)
  }
}

/**
 * Blended winglet: grows out of the exact tip section (same airfoil, same
 * twist), turns up through a smooth radius and continues at the cant angle.
 */
function buildWinglet(b: Builder, spec: Spec, p: Planform, mirror: boolean) {
  const wl = spec.winglet
  const tipLE = surfacePoint(p, 1, 0, 1)
  const cant = (wl.cant * Math.PI) / 180
  const sweep = Math.tan((wl.sweep * Math.PI) / 180)
  const steps = 44
  const nc = 40
  const length = wl.height / Math.sin(cant)
  // Tip section offsets from the tip leading edge, upper then lower round the loop.
  const loop: THREE.Vector3[] = []
  for (let j = 0; j <= nc; j++) {
    const t = j / nc
    const upper = t <= 0.5
    const c = upper ? 1 - (1 - Math.cos(((0.5 - t) / 0.5) * (Math.PI / 2))) : 1 - Math.cos(((t - 0.5) / 0.5) * (Math.PI / 2))
    loop.push(surfacePoint(p, 1, upper ? 1 - c : c, upper ? 1 : -1).sub(tipLE))
  }
  const rings: THREE.Vector3[][] = []
  const centres: THREE.Vector3[] = []
  let pos = tipLE.clone()
  for (let i = 0; i <= steps; i++) {
    const k = i / steps
    const bend = THREE.MathUtils.smoothstep(k, 0, 0.32)
    const ang = cant * bend
    if (i > 0) pos = pos.clone().add(new THREE.Vector3(sweep * (length / steps) * (0.25 + 0.75 * bend), Math.sin(ang) * (length / steps), Math.cos(ang) * (length / steps)))
    const scale = 1 + (wl.tipChord / p.tipChord - 1) * Math.pow(k, 0.85)
    const thin = 1 - 0.15 * k
    const ring = loop.map((o) => {
      const q = new THREE.Vector3(o.x * scale, o.y * scale * thin, 0)
      // Rotate the section about the chord line so its "up" turns inboard as the winglet rises.
      q.applyAxisAngle(new THREE.Vector3(1, 0, 0), -ang)
      return q.add(pos)
    })
    rings.push(ring)
    centres.push(ring.reduce((a, q) => a.add(q), new THREE.Vector3()).multiplyScalar(1 / ring.length))
  }
  const nearest = (q: THREE.Vector3) => centres.reduce((best, c) => (c.distanceToSquared(q) < best.distanceToSquared(q) ? c : best), centres[0])
  const g = grid(steps, nc, (u, v) => {
    const pt = rings[Math.round(u * steps)][Math.round(v * nc)].clone()
    return mirror ? flipZ(pt) : pt
  })
  // (Clone before mirroring: nearest() returns the shared centre vectors.)
  b.add('wingtips', orient(g, (q) => q.clone().sub(mirror ? flipZ(nearest(flipZ(q.clone())).clone()) : nearest(q))), mat.paint)
  const last = rings[steps]
  const centre = centres[steps]
  const cap = grid(1, nc, (u, v) => {
    const pt = last[Math.round(v * nc)].clone().lerp(centre, u)
    return mirror ? flipZ(pt) : pt
  })
  const capOut = new THREE.Vector3(0, Math.sin(cant), Math.cos(cant) * (mirror ? -1 : 1))
  b.add('wingtips', orient(cap, () => capOut), mat.paint)
  // Wingtip light assembly at the base of the winglet: the navigation light, red to port (left) and green
  // to starboard, with a white anti-collision strobe just behind it.
  const light = new THREE.SphereGeometry(0.06, 16, 10)
  light.scale(1.6, 1, 1)
  light.translate(tipLE.x + p.tipChord * 0.06, tipLE.y + 0.01, (tipLE.z + 0.06) * (mirror ? -1 : 1))
  b.add('exterior-lights', light, mirror ? mat.green : mat.red)
  const strobe = new THREE.SphereGeometry(0.045, 14, 8)
  strobe.scale(1.8, 0.9, 1)
  strobe.translate(tipLE.x + p.tipChord * 0.06 + 0.16, tipLE.y + 0.01, (tipLE.z + 0.05) * (mirror ? -1 : 1))
  b.add('exterior-lights', strobe, mat.white)
}

function buildTail(b: Builder, spec: Spec, f: Fus) {
  const fin: Planform = { rootLE: new THREE.Vector3(spec.fin.rootLE[0], spec.fin.rootLE[1], 0), tipLE: new THREE.Vector3(spec.fin.tipLE[0], spec.fin.tipLE[1], 0), rootChord: spec.fin.rootChord, tipChord: spec.fin.tipChord, t: [0.11, 0.1], camber: 0, axis: 'y' }
  const RUD = 0.7
  for (const [s0, s1] of [
    [0, 0.08],
    [0.08, 0.95],
    [0.95, 1],
  ] as const) {
    const ns = Math.max(3, Math.round((s1 - s0) * 40))
    const rudder = s0 >= 0.08 && s1 <= 0.95
    b.add('vertical-stabilizer', surfaceCell(fin, s0, s1, 0, 0.06, false, [1, -1], ns, 12), mat.leading)
    b.add('vertical-stabilizer', surfaceCell(fin, s0, s1, 0.06, rudder ? RUD : 1, false, [1, -1], ns * 2, 24, true), mat.liveryFin)
    if (rudder) b.add('vertical-stabilizer', chordCap(fin, s0, s1, RUD, false, true), mat.bay)
  }
  controlSurface(b, 'rudder', fin, 0.08, 0.95, RUD, false, { skin: mat.liveryFin, uv: true, outer: mat.navy })
  b.add('vertical-stabilizer', endCap(fin, 1, 0, 1, false, true), mat.navy)
  mat.liveryFin.userData.image = { data: paintFin(fin), mimeType: 'image/png' }
  // Dorsal fillet: a lens section standing on the tail cone (its base a little inside the skin), narrowing at both ends;
  // its aft end lies inside the fin, behind the leading edge.
  if (spec.dorsal) {
    const d = spec.dorsal
    const top = curve(d.top)
    const xa = d.top[0][0]
    const xb = d.top[d.top.length - 1][0]
    const dorsal = grid(48, 28, (u, v) => {
      const x = xa + (xb - xa) * u
      const base = f.crown(x) - 0.06
      const h = Math.max(0.002, top(x) - base)
      const phi = Math.PI * v
      const w = d.w * Math.sqrt(Math.min(1, u * 6)) * (1 - 0.4 * u)
      return new THREE.Vector3(x, base + h * Math.pow(Math.sin(phi), 0.35), w * Math.cos(phi))
    })
    b.add('vertical-stabilizer', orient(dorsal, (q) => new THREE.Vector3(0, 0.15, q.z)), mat.paint)
  }

  const hs: Planform = {
    rootLE: new THREE.Vector3(spec.hstab.rootLE[0], spec.hstab.rootLE[1], 0),
    tipLE: new THREE.Vector3(...spec.hstab.tipLE),
    rootChord: spec.hstab.rootChord,
    tipChord: spec.hstab.tipChord,
    t: [0.1, 0.085],
    camber: -0.006,
    axis: 'z',
  }
  const ELE = 0.68
  for (const mirror of [false, true]) {
    b.add('horizontal-stabilizer', surfaceCell(hs, 0, 1, 0, 0.06, mirror, [1, -1], 26, 12), mat.leading)
    b.add('horizontal-stabilizer', surfaceCell(hs, 0, 1, 0.06, ELE, mirror, [1, -1], 26, 16), mat.paint)
    b.add('horizontal-stabilizer', chordCap(hs, 0.05, 0.97, ELE, mirror, true), mat.bay)
    b.add('horizontal-stabilizer', surfaceCell(hs, 0, 0.05, ELE, 1, mirror, [1, -1], 3, 8), mat.paint)
    b.add('horizontal-stabilizer', surfaceCell(hs, 0.97, 1, ELE, 1, mirror, [1, -1], 2, 8), mat.paint)
    controlSurface(b, 'elevators', hs, 0.05, 0.97, ELE, mirror)
    b.add('horizontal-stabilizer', endCap(hs, 1, 0, 1, mirror, true), mat.paint)
  }
  // The pointed "bullet" fairing where the tailplane meets the fin, with the white tail light at its end.
  const { x0, x1, y: yc, r: rc } = spec.cap
  const prof: P2[] = []
  for (let i = 0; i <= 48; i++) {
    const t = i / 48
    prof.push([x0 + (x1 - x0) * t, rc * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.62)])
  }
  b.add('horizontal-stabilizer', lathe(prof, 48, new THREE.Vector3(0, yc, 0)), mat.navy)
  const light = new THREE.SphereGeometry(0.05, 12, 8)
  light.translate(x1 - 0.02, yc, 0)
  b.add(spec.lights.finCapLight ? 'exterior-lights' : 'horizontal-stabilizer', light, mat.white)
}

// ---------------------------------------------------------------- engines

function buildEngine(b: Builder, spec: Spec, f: Fus, side: 1 | -1) {
  const n = spec.nacelle
  const name = side > 0 ? 'engine-1' : 'engine-2'
  const c = new THREE.Vector3(n.x, n.y, side * n.z)
  const L = n.length
  const R = n.r
  // Outer cowl (paint), from behind the lip to the exhaust lip.
  const outer: P2[] = []
  for (let i = 0; i <= 56; i++) {
    const t = i / 56
    const x = 0.18 + t * (L * 0.84 - 0.18)
    const r = R * (0.92 + 0.08 * Math.sin(Math.PI * Math.min(1, t * 1.7))) * (1 - 0.24 * Math.pow(t, 2.3))
    outer.push([x, r])
  }
  b.add(name, lathe(outer, 112, c), mat.paint)
  // Polished inlet lip: a half-round from the outer cowl into the duct.
  const rOut = outer[0][1]
  const rIn = R * 0.78
  const lip: P2[] = []
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI
    lip.push([0.18 - 0.16 * Math.sin(a), (rOut + rIn) / 2 + ((rOut - rIn) / 2) * Math.cos(a)])
  }
  const lipGeo = grid(lip.length - 1, 112, (u, v) => {
    const [x, r] = lip[Math.round(u * (lip.length - 1))]
    const a = v * Math.PI * 2
    return new THREE.Vector3(c.x + x, c.y + r * Math.cos(a), c.z + r * Math.sin(a))
  }, { closeV: true })
  // The lip is a torus: faces point away from its own centre circle.
  const lipCentre = (q: THREE.Vector3) => {
    const radial = new THREE.Vector3(0, q.y - c.y, q.z - c.z).normalize().multiplyScalar((rOut + rIn) / 2)
    return new THREE.Vector3(c.x + 0.18, c.y + radial.y, c.z + radial.z)
  }
  b.add(name, orient(lipGeo, (q) => q.clone().sub(lipCentre(q))), mat.lip)
  // Inner duct to the fan, seen from inside.
  b.add(name, lathe([[0.18, rIn], [0.55, rIn * 0.975], [0.95, rIn * 0.96]], 112, c, true), mat.dark)
  // Fan face: a dark disc, a polished spinner and twisted blades.
  const disc = grid(2, 64, (u, v) => {
    const r = rIn * 0.96 * (0.05 + 0.95 * u)
    const a = v * Math.PI * 2
    return new THREE.Vector3(c.x + 0.98, c.y + r * Math.cos(a), c.z + r * Math.sin(a))
  }, { closeV: true })
  b.add(name, orient(disc, () => new THREE.Vector3(-1, 0, 0)), mat.dark)
  const spinner: P2[] = []
  for (let i = 0; i <= 22; i++) {
    const t = i / 22
    spinner.push([0.97 - 0.44 * (1 - t), rIn * 0.3 * Math.sqrt(t)])
  }
  b.add(name, lathe(spinner, 48, c), mat.chrome)
  const blades: THREE.BufferGeometry[] = []
  const count = 22
  for (let k = 0; k < count; k++) {
    const a0 = (k / count) * Math.PI * 2
    blades.push(
      grid(8, 2, (u, v) => {
        const r = rIn * (0.3 + 0.65 * u)
        const twist = 0.62 - 0.4 * u
        const a = a0 + (v - 0.5) * (0.13 + twist * 0.5)
        const x = 0.9 + (v - 0.5) * 0.13
        return new THREE.Vector3(c.x + x, c.y + r * Math.cos(a), c.z + r * Math.sin(a))
      }),
    )
  }
  b.add(name, mergeGeometries(blades)!, mat.fan)
  // Exhaust: metal nozzle (its trailing edge scalloped on engines that have it), its inner wall, and the tail plug.
  const lobes = n.scallops
  const nozzle = (inner: boolean) => {
    const r0 = inner ? R * 0.63 : outer[outer.length - 1][1]
    const r1 = inner ? R * 0.58 : R * 0.6
    const g = grid(16, 192, (u, v) => {
      const a = v * Math.PI * 2
      // Each lobe's trailing edge is a rounded tooth: the nozzle ends a little earlier between teeth.
      const cut = lobes ? 0.07 * Math.pow(0.5 - 0.5 * Math.cos(a * lobes), 1.6) : 0
      const xEnd = L * 0.96 - cut
      const x = L * (inner ? 0.85 : 0.84) + (xEnd - L * (inner ? 0.85 : 0.84)) * u
      const k = inner ? u : Math.min(1, u * 8)
      const r = inner ? r0 + (r1 - r0) * u : u < 0.125 ? r0 + (R * 0.66 - r0) * k : R * 0.66 + (r1 - R * 0.66) * ((u - 0.125) / 0.875)
      return new THREE.Vector3(c.x + x, c.y + r * Math.cos(a), c.z + r * Math.sin(a))
    }, { closeV: true })
    return orient(g, (q) => new THREE.Vector3(0, q.y - c.y, q.z - c.z).multiplyScalar(inner ? -1 : 1))
  }
  b.add(name, nozzle(false), mat.exhaust)
  b.add(name, nozzle(true), mat.dark)
  const plug: P2[] = []
  for (let i = 0; i <= 18; i++) {
    const t = i / 18
    plug.push([L * 0.86 + t * L * 0.22, R * 0.36 * Math.sqrt(1 - t * t)])
  }
  b.add(name, lathe(plug, 48, c), mat.exhaust)
  // Pylon: a lens-section strut from the fuselage side to the nacelle.
  const px0 = n.x + L * n.pylon[0]
  const px1 = n.x + L * n.pylon[1]
  const yAxis = n.y + 0.06
  const pylon = grid(12, 40, (u, v) => {
    const t = v * Math.PI * 2
    const x = px0 + (px1 - px0) * (0.5 - 0.5 * Math.cos(t))
    const thick = 0.17 * Math.sin(t) * (0.55 + 0.45 * Math.sin(Math.PI * (0.5 - 0.5 * Math.cos(t))))
    // The root follows the skin at each height (a little inside it), so no daylight shows at the joint.
    const zIn = side * (f.skinZ(x, yAxis + thick) - 0.03)
    const zOut = side * (n.z - R * 0.8)
    return new THREE.Vector3(x, yAxis + thick, zIn + (zOut - zIn) * u)
  }, { closeV: true })
  b.add(name, orient(pylon, (q) => new THREE.Vector3(0, q.y - yAxis, 0)), mat.paint)
}

// ---------------------------------------------------------------- landing gear

function wheel(radius: number, width: number) {
  // Tyre: a rounded tread profile turned about the axle (local Z).
  const prof: P2[] = []
  const hub = radius * 0.56
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI
    const bulge = Math.sin(a)
    prof.push([-(width / 2) * Math.cos(a), hub + (radius - hub) * (0.84 + 0.16 * bulge) * Math.pow(Math.max(bulge, 0.001), 0.14)])
  }
  const tyre = grid(prof.length - 1, 56, (u, v) => {
    const [x, r] = prof[Math.round(u * (prof.length - 1))]
    const a = v * Math.PI * 2
    return new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), x)
  }, { closeV: true })
  orient(tyre, (q) => new THREE.Vector3(q.x, q.y, 0).multiplyScalar(1).add(new THREE.Vector3(0, 0, q.z * 0.5)))
  const rim = new THREE.CylinderGeometry(hub, hub, width * 0.9, 40, 1, false)
  rim.rotateX(Math.PI / 2)
  const cap = new THREE.CylinderGeometry(hub * 0.42, hub * 0.6, width * 0.98, 24)
  cap.rotateX(Math.PI / 2)
  return { tyre, rim: mergeGeometries([rim, cap])! }
}

function cylinderBetween(a: THREE.Vector3, c: THREE.Vector3, r: number, seg = 16) {
  const g = new THREE.CylinderGeometry(r, r, a.distanceTo(c), seg)
  g.translate(0, a.distanceTo(c) / 2, 0)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), c.clone().sub(a).normalize())
  g.applyQuaternion(q)
  g.translate(a.x, a.y, a.z)
  return g
}

function buildGear(b: Builder, spec: Spec, f: Fus) {
  const g = spec.gear
  // Nose gear: twin wheels, oleo strut, torque link, two open doors.
  {
    const r = g.noseR
    const w = wheel(r, r * 0.62)
    for (const z of [0.15 + r * 0.31, -(0.15 + r * 0.31)]) {
      const t = w.tyre.clone().translate(g.noseX, r, z)
      const h = w.rim.clone().translate(g.noseX, r, z)
      b.add('nose-gear', t, mat.rubber)
      b.add('nose-gear', h, mat.hub)
    }
    const axleTop = new THREE.Vector3(g.noseX - 0.05, r, 0)
    const top = new THREE.Vector3(g.noseX - 0.16, f.belly(g.noseX) + 0.25, 0)
    b.add('nose-gear', cylinderBetween(axleTop, axleTop.clone().lerp(top, 0.45), 0.06), mat.chrome)
    b.add('nose-gear', cylinderBetween(axleTop.clone().lerp(top, 0.4), top, 0.085), mat.strut)
    b.add('nose-gear', cylinderBetween(new THREE.Vector3(g.noseX, r, -0.24), new THREE.Vector3(g.noseX, r, 0.24), 0.035), mat.strut)
    b.add('nose-gear', cylinderBetween(axleTop.clone().lerp(top, 0.25).add(new THREE.Vector3(0.13, 0, 0)), axleTop.clone().lerp(top, 0.55).add(new THREE.Vector3(0.1, 0, 0)), 0.025), mat.strut)
    // Nose-wheel steering actuator on the upper strut.
    {
      const collar = axleTop.clone().lerp(top, 0.62)
      b.add('nose-gear', cylinderBetween(collar.clone().add(new THREE.Vector3(0, 0, 0.11)), collar.clone().add(new THREE.Vector3(0.28, 0.05, 0.16)), 0.03, 10), mat.strut)
      const ring = new THREE.TorusGeometry(0.1, 0.022, 8, 20)
      ring.rotateX(Math.PI / 2)
      ring.translate(collar.x, collar.y, collar.z)
      b.add('nose-gear', ring, mat.strut)
    }
    for (const side of [1, -1]) {
      const door = new THREE.BoxGeometry(1.15, 0.5, 0.02)
      door.translate(g.noseX + 0.1, f.belly(g.noseX) - 0.2, side * 0.33)
      b.add('nose-gear', door, mat.paint)
    }
    const bay = new THREE.BoxGeometry(1.2, 0.04, 0.6)
    bay.translate(g.noseX + 0.1, f.belly(g.noseX) + 0.02, 0)
    b.add('nose-gear', bay, mat.bay)
  }
  // Main gear: one leg per side, twin wheels, side brace, and the leg door.
  for (const side of [1, -1]) {
    const r = g.mainR
    const z = side * g.track
    const w = wheel(r, r * 0.6)
    for (const dz of [0.2 + r * 0.3, -(0.2 + r * 0.3)]) {
      b.add('main-gear', w.tyre.clone().translate(g.mainX, r, z + dz), mat.rubber)
      b.add('main-gear', w.rim.clone().translate(g.mainX, r, z + dz), mat.hub)
    }
    const axle = new THREE.Vector3(g.mainX, r, z)
    const top = new THREE.Vector3(g.mainX - 0.12, spec.wing.rootLE[1] + 0.18 + (Math.abs(z) - spec.wing.rootLE[2]) * 0.05, z * 0.92)
    b.add('main-gear', cylinderBetween(axle, axle.clone().lerp(top, 0.45), 0.075), mat.chrome)
    b.add('main-gear', cylinderBetween(axle.clone().lerp(top, 0.4), top, 0.11), mat.strut)
    b.add('main-gear', cylinderBetween(new THREE.Vector3(g.mainX, r, z - 0.42), new THREE.Vector3(g.mainX, r, z + 0.42), 0.045), mat.strut)
    b.add('main-gear', cylinderBetween(axle.clone().lerp(top, 0.6), new THREE.Vector3(g.mainX + 0.35, top.y + 0.05, z * 0.55), 0.05), mat.strut)
    // Carbon brake stacks inside each wheel, and the scissor (torque) link that keeps the piston from turning.
    for (const dz of [0.2 + r * 0.3, -(0.2 + r * 0.3)]) {
      const brake = new THREE.CylinderGeometry(r * 0.52, r * 0.52, r * 0.42, 24)
      brake.rotateX(Math.PI / 2)
      brake.translate(g.mainX, r, z + dz * 0.72)
      b.add('main-gear', brake, mat.dark)
    }
    {
      const lower = axle.clone().lerp(top, 0.12)
      const upper = axle.clone().lerp(top, 0.5)
      const knee = lower.clone().lerp(upper, 0.5).add(new THREE.Vector3(0.2, 0, 0))
      b.add('main-gear', cylinderBetween(lower, knee, 0.024, 10), mat.strut)
      b.add('main-gear', cylinderBetween(knee, upper, 0.024, 10), mat.strut)
    }
    const door = new THREE.BoxGeometry(1.05, 1.0, 0.025)
    door.translate(g.mainX - 0.08, (r * 2 + top.y) / 2 + 0.25, z + side * 0.62)
    b.add('main-gear', door, mat.paint)
  }
}

// ---------------------------------------------------------------- small details

function buildDetails(b: Builder, spec: Spec, f: Fus) {
  const up = new THREE.Vector3(0, 1, 0)
  const fairing = makeFairing(spec, f)
  /** A shape standing at a point with the given outward normal: `g` is built around the origin with +Y as that normal. */
  const stand = (g: THREE.BufferGeometry, at: THREE.Vector3, n: THREE.Vector3, out = 0) => {
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, n))
    g.translate(at.x + n.x * out, at.y + n.y * out, at.z + n.z * out)
    return g
  }
  /** A shape standing on the skin at (x, th): `g` is built around the origin with +Y as the outward normal. */
  const onSkin = (g: THREE.BufferGeometry, x: number, th: number, out = 0) => {
    const at = f.point(x, th, out)
    return stand(g, at, f.outward(at.clone()).normalize())
  }
  /** A shape standing on the outer skin underneath (the fairing where it hangs below the fuselage). */
  const onBelly = (g: THREE.BufferGeometry, x: number, z: number, out = 0) => {
    const { point, normal } = fairing.below(x, z)
    return stand(g, point, normal, out)
  }
  const sides = [1, -1] as const

  // ---- Exterior lights (the wingtip navigation lights and strobes are added with the winglets).
  // Red anti-collision beacons: under the belly, and on the crown where the aircraft has one.
  const beacon = (x: number, top: boolean) => {
    const g = new THREE.SphereGeometry(0.075, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)
    g.scale(1.4, 0.8, 1)
    b.add('exterior-lights', top ? onSkin(g, x, 0, -0.005) : onBelly(g, x, 0, -0.005), mat.red)
  }
  if (spec.lights.topBeacon) beacon(spec.windows.first + spec.windows.pitch * 3.5, true)
  beacon(spec.wing.rootLE[0] + spec.wing.rootChord * 0.75, false)
  // White aft position light on the tail cone, above the APU exhaust.
  if (spec.lights.tailCone) {
    const x = f.end - 0.55
    const g = new THREE.SphereGeometry(0.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    g.scale(1.5, 0.8, 1)
    b.add('exterior-lights', onSkin(g, x, 0, -0.004), mat.white)
  }
  // Taxi lights at the front of the nose-gear well, and wing inspection lights on the fuselage sides
  // ahead of the wing roots, aimed at the leading edges.
  for (const side of sides) {
    const x = spec.gear.noseX - 0.5
    const lamp = new THREE.CylinderGeometry(0.05, 0.05, 0.03, 18)
    lamp.rotateZ(Math.PI / 2)
    lamp.translate(x, f.belly(x) + 0.04, side * 0.14)
    b.add('exterior-lights', lamp, mat.white)
    const xi = spec.wing.rootLE[0] - 1.1
    const insp = new THREE.SphereGeometry(0.04, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    insp.scale(1, 0.5, 1)
    b.add('exterior-lights', onSkin(insp, xi, f.angleAt(xi, spec.windows.y - 0.55, side), -0.004), mat.white)
    // Landing lights behind clear covers in the wing-to-body fairing, ahead of each wing root (Figure 33-28 of the G650
    // manual: low on the fairing's flank).
    const xl = spec.wing.rootLE[0] - 0.25
    const land = new THREE.SphereGeometry(0.075, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2)
    land.scale(1, 0.45, 1.3)
    const lp = fairing.point(xl, side * Math.PI * 0.62)
    b.add('exterior-lights', stand(land, lp, fairing.normal(lp), -0.01), mat.white)
  }

  // ---- Antennas: blades for VHF, transponders and the ELT, flat TCAS antennas, GPS patches on the crown
  // and radio-altimeter pads on the belly.
  const blade = (x: number, top: boolean, h: number, len = 0.32) => {
    const shape = new THREE.Shape()
    shape.moveTo(0, 0)
    shape.lineTo(len, 0)
    shape.lineTo(len * 0.94, h)
    shape.lineTo(len * 0.62, h)
    shape.closePath()
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 })
    g.translate(0, 0, -0.015)
    if (!top) g.scale(1, -1, 1)
    g.translate(x, top ? f.crown(x) - 0.01 : fairing.below(x + len / 2).point.y + 0.01, 0)
    b.add('antennas', g, mat.antenna)
  }
  const w0 = spec.windows.first
  const pitch = spec.windows.pitch
  blade(w0 + 1.0, true, 0.24) // VHF 1
  blade(w0 + pitch * 6, true, 0.2) // VHF 3
  blade(spec.layout.vhf2, false, 0.2) // VHF 2
  blade(w0 + pitch * 2.2, true, 0.12, 0.18) // transponder (top)
  blade(w0 + pitch * 2.2, false, 0.12, 0.18) // transponder (bottom)
  blade(spec.elt - 0.12, true, 0.16, 0.24) // ELT, its 0.24 m base centred on spec.elt
  const disc = (x: number, top: boolean, r: number, h: number) => {
    const g = new THREE.SphereGeometry(r, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    g.scale(1.25, h / r, 1)
    b.add('antennas', top ? onSkin(g, x, 0, -0.006) : onBelly(g, x, 0, -0.006), mat.antenna)
  }
  disc(w0 + pitch * 4.6, true, 0.16, 0.05) // TCAS (top)
  disc(spec.wing.rootLE[0] - 1.6, false, 0.16, 0.05) // TCAS (bottom)
  disc(w0 + pitch * 1.4, true, 0.07, 0.025) // GPS 1
  disc(w0 + pitch * 2.9, true, 0.07, 0.025) // GPS 2
  for (const dz of [0.32, -0.32]) {
    const x = spec.wing.rootLE[0] + spec.wing.rootChord + 0.9
    for (const dx of [0, 0.55]) {
      const pad = new THREE.BoxGeometry(0.22, 0.02, 0.14)
      b.add('antennas', onBelly(pad, x + dx, dz, 0.004), mat.antenna)
    }
  }

  // ---- Air data sensors on the nose.
  for (const side of sides) {
    for (const [x, y] of spec.airData.probes) {
      const th = f.angleAt(x, y, side)
      if (spec.airData.kind === 'smart') {
        // Multifunction probe: a base plate, a swept strut, and a forward-pointing pressure head.
        const base = new THREE.CylinderGeometry(0.05, 0.055, 0.012, 20)
        b.add('air-data-probes', onSkin(base, x, th, 0.002), mat.chrome)
        const at = f.point(x, th)
        const n = f.outward(at.clone()).normalize()
        const tip = at.clone().addScaledVector(n, 0.1).add(new THREE.Vector3(-0.03, 0, 0))
        b.add('air-data-probes', cylinderBetween(at.clone().addScaledVector(n, 0.005), tip, 0.014, 10), mat.chrome)
        b.add('air-data-probes', cylinderBetween(tip, tip.clone().add(new THREE.Vector3(-0.16, 0, 0)), 0.011, 10), mat.chrome)
      } else {
        // Pitot-static probe: a strut and a long forward tube.
        const at = f.point(x, th)
        const n = f.outward(at.clone()).normalize()
        const tip = at.clone().addScaledVector(n, 0.08)
        b.add('air-data-probes', cylinderBetween(at, tip, 0.013, 10), mat.chrome)
        b.add('air-data-probes', cylinderBetween(tip, tip.clone().add(new THREE.Vector3(-0.22, 0, 0)), 0.011, 10), mat.chrome)
      }
    }
    for (const [x, y] of spec.airData.vanes ?? []) {
      // Angle-of-attack vane: a round base plate and a small swept fin standing out of it.
      const th = f.angleAt(x, y, side)
      const base = new THREE.CylinderGeometry(0.055, 0.055, 0.01, 20)
      b.add('air-data-probes', onSkin(base, x, th, 0.002), mat.chrome)
      const shape = new THREE.Shape()
      shape.moveTo(-0.04, 0)
      shape.lineTo(0.05, 0)
      shape.lineTo(0.06, 0.075)
      shape.lineTo(0.015, 0.075)
      shape.closePath()
      const fin = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false })
      fin.translate(0, 0, -0.004)
      b.add('air-data-probes', onSkin(fin, x, th, 0.006), mat.chrome)
    }
  }
  // Wing-to-body fairing: a rounded tube under the fuselage whose top half stays inside the skin; its ends shrink into it.
  const nu = Math.ceil((fairing.x1 - fairing.x0) * 10)
  const tube = grid(nu, 96, (u, v) => fairing.point(fairing.x0 + (fairing.x1 - fairing.x0) * u, v * Math.PI * 2), { closeV: true })
  b.add('fuselage', orient(tube, (q) => new THREE.Vector3(0, q.y - fairing.yc(q.x), q.z)), mat.paint)
}

// ---------------------------------------------------------------- livery

const PEARL: RGB = [244, 246, 249]
const MIDNIGHT: RGB = [14, 27, 48]
const CHAMPAGNE: RGB = [206, 170, 101]
type RGB = [number, number, number]
const clamp01 = (k: number) => Math.min(1, Math.max(0, k))
const smooth = (k: number) => {
  const t = clamp01(k)
  return t * t * (3 - 2 * t)
}
const mix = (a: RGB, b: RGB, k: number): RGB => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
/** Coverage of a band [lo, hi] (metres) at distance d, with a one-pixel soft edge `aa`. */
const band = (d: number, lo: number, hi: number, aa: number) => Math.min(clamp01(0.5 + (d - lo) / aa), clamp01(0.5 + (hi - d) / aa))

function encode(png: PNG) {
  return new Uint8Array(PNG.sync.write(png, { colorType: 2 }))
}

/**
 * The fuselage texture (station along x, angle round the section): pearl white, the midnight
 * sweep (a point behind the radome, a band below the windows, rising and widening into the tail
 * cone until it wraps under it), the champagne pinstripe above it, and faint skin joints.
 */
function paintFuselage(spec: Spec, f: Fus) {
  const W = 4096
  const H = 1024
  const png = new PNG({ width: W, height: H })
  const L = f.end
  const w = spec.windows
  const aa = 0.011
  // Band edges in the cabin, as shares of the local height (0 at the belly line, 1 at the crown).
  const xc = w.first + w.pitch * 2
  const hc = f.crown(xc) - f.belly(xc)
  const yTop = w.y - w.b - 0.035 - 0.15
  const kTopC = (yTop - f.belly(xc)) / hc
  const kBotC = (yTop - 0.44 - f.belly(xc)) / hc
  const kMid = (kTopC + kBotC) / 2
  const xs0 = 1.95
  const xs1 = spec.layout.sweepEnd
  const xt0 = 0.6 * L
  const xt1 = 0.975 * L
  const GAP = 0.034
  const PIN = 0.052
  // Skin joints: behind the flight deck, between window pairs, and on the tail cone.
  const joints = [spec.layout.firstJoint, w.first + w.pitch * 1.5, w.first + w.pitch * 3.5, w.first + w.pitch * 5.5, w.first + w.pitch * (w.count - 0.4), 0.78 * L, 0.88 * L]
  const yLap = w.y + w.b + 0.42
  const col = Array.from({ length: W }, (_, i) => {
    const x = ((i + 0.5) / W) * L
    const belly = f.belly(x)
    const h = f.crown(x) - belly
    let kt = kTopC
    let kb = kBotC
    let pin = 1
    if (x < xs1) {
      const t = smooth((x - xs0) / (xs1 - xs0))
      kt = kMid + (kTopC - kMid) * t
      kb = kMid - (kMid - kBotC) * t
      pin = smooth((x - xs0 - 0.6) / (xs1 - xs0))
    }
    if (x > xt0) {
      const t = smooth((x - xt0) / (xt1 - xt0))
      kb = kBotC + (-0.08 - kBotC) * t
      kt = kTopC + (0.6 - kTopC) * t
    }
    const joint = joints.reduce((m, xj) => Math.max(m, clamp01(1 - Math.abs(x - xj) / 0.007)), 0)
    const lap = x > joints[0] && x < joints[joints.length - 3] ? (yLap - belly) / h : -9
    return { h, kt, kb, pin, open: x > xs0, joint, lap }
  })
  for (let j = 0; j < H; j++) {
    const th = Math.PI + ((j + 0.5) / H) * Math.PI * 2
    const k = (1 + Math.cos(th)) / 2
    for (let i = 0; i < W; i++) {
      const c = col[i]
      let rgb = PEARL
      if (c.open) {
        const d = k * c.h
        rgb = mix(rgb, MIDNIGHT, band(d, c.kb * c.h, c.kt * c.h, aa))
        const g0 = c.kt * c.h + GAP * c.pin
        rgb = mix(rgb, CHAMPAGNE, band(d, g0, g0 + PIN * c.pin, aa) * c.pin)
      }
      // Faint skin joints: a hair darker than whatever paint they cross.
      const lap = clamp01(1 - Math.abs((k - c.lap) * c.h) / 0.006)
      const dark = Math.max(c.joint, lap) * 0.11
      const o = (j * W + i) * 4
      png.data[o] = rgb[0] * (1 - dark)
      png.data[o + 1] = rgb[1] * (1 - dark)
      png.data[o + 2] = rgb[2] * (1 - dark)
      png.data[o + 3] = 255
    }
  }
  return encode(png)
}

/** The fin texture (span along u, chord along v): midnight above a rising diagonal, a champagne pinstripe under it. */
function paintFin(fin: Planform) {
  const W = 1024
  const H = 1024
  const png = new PNG({ width: W, height: H })
  const a = surfacePoint(fin, 0.03, 0.99, 1)
  const b = surfacePoint(fin, 0.68, 0.0, 1)
  const tip = surfacePoint(fin, 1, 0.5, 1)
  const ab = new THREE.Vector2(b.x - a.x, b.y - a.y)
  const len = ab.length()
  const side = (x: number, y: number) => (ab.x * (y - a.y) - ab.y * (x - a.x)) / len
  const up = Math.sign(side(tip.x, tip.y))
  const aa = 0.008
  for (let j = 0; j < H; j++) {
    const c = (j + 0.5) / H
    for (let i = 0; i < W; i++) {
      const p = surfacePoint(fin, (i + 0.5) / W, c, 1)
      const d = up * side(p.x, p.y)
      let rgb = mix(PEARL, MIDNIGHT, clamp01(0.5 + d / aa))
      rgb = mix(rgb, CHAMPAGNE, band(d, -0.125, -0.06, aa))
      const o = (j * W + i) * 4
      png.data[o] = rgb[0]
      png.data[o + 1] = rgb[1]
      png.data[o + 2] = rgb[2]
      png.data[o + 3] = 255
    }
  }
  return encode(png)
}

// ---------------------------------------------------------------- assemble

async function build(spec: Spec) {
  const b = new Builder()
  const f = makeFuselage(spec)
  mat.livery.userData.image = { data: paintFuselage(spec, f), mimeType: 'image/png' }
  buildFuselage(b, spec, f)
  buildCockpit(b, spec, f)
  buildWing(b, spec)
  buildTail(b, spec, f)
  buildEngine(b, spec, f, 1)
  buildEngine(b, spec, f, -1)
  buildGear(b, spec, f)
  buildDetails(b, spec, f)
  const root = resolve(import.meta.dirname, '..')
  const dir = join(root, 'assets-src', spec.id)
  mkdirSync(dir, { recursive: true })
  const out = join(dir, 'source.glb')
  await writeGlb(b.root, out, { title: spec.title, author: 'Aircraft Explorer (procedural, scripts/build-gulfstream.ts)', license: 'Project code' })
  let tris = 0
  b.root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3
  })
  console.log(`${spec.id}: ${b.root.children.length} meshes, ${Math.round(tris).toLocaleString()} triangles → ${out}`)
}

const wanted = process.argv.slice(2)
for (const spec of [G650, G500]) if (!wanted.length || wanted.includes(spec.id)) await build(spec)
