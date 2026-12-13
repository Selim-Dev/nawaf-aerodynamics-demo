/**
 * A320-200 walk-around items the source model lacks: the antennas on the crown and the belly, and the exterior
 * handles of the four passenger doors.
 *
 * Stations come from Airbus "A320 Aircraft Characteristics" (AC320, Jul 01/26) PDF p.119, figure 2-11-0-991-003-A01,
 * measured on its vector paths: left profile nose at 160.97 pt, 341.72 pt = 37.57 m (as in a320AirData.ts); right
 * profile nose at 463.15 pt, 341.52 pt = 37.57 m. Sizes are the drawn symbols' path extents (no stroke).
 * Shapes follow the photographs and sketches of the Airbus Single Aisle training manual, ATA 34 (Documentation/
 * Aircraft Explorer A320 Files/34 NAVIGATION.pdf). Blade thickness is a generic 12 % of chord (side views only).
 *
 * - ant-gps: two low plates on the crown centreline at 4.29 m and 4.62 m (p.119 GPS(2), GPS(1) at 199.98 and 203.02 pt),
 *   0.20 m long (1.80 pt), 0.05 m high (0.8-0.9 pt symbols on the sloping crown); rounded-rectangle plate with
 *   the 1.5 : 1 planform of the GPS antenna sketch, NAVIGATION.pdf p.39 (manual p.35): 0.13 m wide.
 * - ant-atc-top: two blades at 6.68 m (p.119 ATC(4) left view 221.62 pt = 6.67 m, ATC(3) right view 402.24 pt = 6.70 m),
 *   one each side ("2 top antennas, one on each side", NAVIGATION.pdf p.99, manual p.95). Their bases are drawn
 *   0.19-0.20 m below the crown line in both profiles, so each stands where the skin is 0.194 m below the crown
 *   (the p.95 front sketch shows them about 22° off the top). Blade 0.137 m root chord, 0.074 m high (1.25 x 0.67 pt),
 *   on a 0.30 m base plate (2.73 pt); plate width 0.10 m from the 3 : 1 base of the ATC antenna photo (p.77, manual p.73).
 * - ant-atc-bottom: the same pair under the nose at 6.23 m (ATC(1) left 217.78 pt = 6.25 m, ATC(2) right 406.68 pt =
 *   6.21 m), bases drawn 0.14-0.15 m above the belly line: each stands where the skin is 0.145 m above the belly.
 * - ant-tcas-top: low oval fairing on the crown at 8.78 m (240.82 pt), 0.475 m long, 0.13 m high (4.32 x 1.20 pt);
 *   width 0.26 m from the 1.8 : 1 planform of the TCAS top antenna photo (p.77, manual p.73).
 * - ant-tcas-bottom: the same under the belly at 8.79 m (240.91 pt), 0.47 m x 0.127 m (4.27 x 1.16 pt), 0.26 m wide.
 * - ant-dme-1: blade under the nose at 2.19 m (180.91 pt), side profile 0.32 m x 0.117 m (2.91 x 1.06 pt, a rounded hump).
 * - ant-dme-2: blade under the belly at 7.16 m (226.10 pt), side profile 0.245 m x 0.089 m (2.23 x 0.81 pt).
 * - ant-marker: flat bar under the belly at 11.02 m (261.18 pt), 0.51 m long, 0.084 m deep (4.63 x 0.76 pt); a long
 *   flat bar in the marker antenna photo (p.121, manual p.117), 0.08 m wide (its narrow face).
 * - ant-ra-1, ant-ra-2: four square plates under the aft belly at 22.85, 23.48 m (RADIO ALTIMETER(1): 368.78, 374.57 pt)
 *   and 24.53, 25.03 m (RADIO ALTIMETER(2): 384.12, 388.61 pt), 0.14 m square (three of the four symbols 1.27-1.28 pt;
 *   square plate in the photo of p.61, manual p.57), 0.035 m high (the symbols are 0.064 m deep; the photo shows a
 *   flat plate).
 *   VHF 1-3, the ADF and the ELT are the source model's own (p.119 places them where the source has them).
 * - passenger-doors: the keyhole seam of the flush exterior handle, its lower push-in flap and the painted markings on
 *   doors 1L, 1R, 4L and 4R. Shape, size and place from the photograph "Normal opening and closing from outside",
 *   Airbus Single Aisle training manual ATA 52 (Documentation/Aircraft Explorer A320 Files/52 DOORS.pdf p.21, manual p.17;
 *   text p.20: "push the flap in and grasp the handle"). Scale: the door outline, 0.97 m wide as AC320 p.80 draws door 1L
 *   (FIGURE-2-7-0-991-003-A01: 8.6 pt at 8.83 pt/m; the 0.81 m of p.81 is the clear opening), spans 409 px between the
 *   red seam lines at handle height in the embedded 2134 px image: 422 px/m. The separate horizontal paint spans
 *   about 0.20 m. The closed keyhole seam is about 0.36 m high and the lower flap about 0.17 m across. The painted
 *   bar is 0.364 m forward of and 0.121 m above the centre of the observation window. AC320 p.81 shows the handle
 *   forward of the window on door 1L; retain that relationship on both sides.
 */
import * as THREE from 'three'
import { Collector, V, material, paint, type Add, type Cast } from './detailAirbusKit.ts'
import { band, blade, centreline, decal, fairing, flatTop, offCentre, spot } from './walkKit.ts'

/** Observation windows of the source model's passenger doors (centre x, y; side). */
const doorWindows: [number, number, 1 | -1][] = [[5.33, 4.684, 1], [5.325, 4.686, -1], [30.065, 4.678, 1], [30.065, 4.672, -1]]
/** Photograph scale correction: 475 px/m was read for the outline below, the 0.97 m door outline gives 422 px/m. */
const HANDLE_SCALE = 475 / 422
/** Handle seam relative to the painted bar, x aft and y up, in metres. */
const handle: [number, number][] = [
  [-0.024, -0.012], [-0.034, -0.02], [-0.026, -0.10], [-0.03, -0.253],
  [-0.084, -0.307], [-0.084, -0.35], [-0.072, -0.369], [0.072, -0.369],
  [0.084, -0.35], [0.084, -0.307], [0.03, -0.253], [0.026, -0.10],
  [0.034, -0.02], [0.024, -0.012],
]

export function buildA320Walkaround(cast: Cast, add: Add) {
  const out = new Collector()
  const white = paint('white'), radome = paint('radome')
  const notes: string[] = []
  const need = <T,>(v: T | null, what: string) => {
    if (!v) throw new Error('A320 walk-around: no skin for ' + what)
    return v
  }

  // GPS: two plates on the crown.
  for (const x of [4.289, 4.623]) {
    const s = spot(need(centreline(cast, x, true), 'GPS ' + x))
    out.add('ant-gps', fairing(cast, s, 0.198, 0.13, 0.05, { p: 3.2, profile: flatTop(0.35) }), radome)
  }
  // ATC: blades on a base plate, one each side, top and bottom.
  const atc = (x: number, top: boolean, drop: number, side: 1 | -1, name: string) => {
    const hit = need(offCentre(cast, x, top, drop, side), name)
    const s = spot(hit)
    out.add(name, fairing(cast, s, 0.3, 0.1, 0.006, { p: 4, profile: flatTop(0.3), sink: 0.002 }), white)
    out.add(name, blade(cast, s, { le0: -0.068, te0: 0.069, le1: 0.012, te1: 0.062, height: 0.074, round: 0.25, sink: 0.004 }), white)
    notes.push(`${name} ${side > 0 ? 'L' : 'R'} at y ${hit.point.y.toFixed(2)} z ${hit.point.z.toFixed(2)}`)
  }
  for (const side of [1, -1] as const) {
    atc(6.68, true, 0.194, side, 'ant-atc-top')
    atc(6.23, false, 0.145, side, 'ant-atc-bottom')
  }
  // TCAS: low oval fairings, top and bottom.
  out.add('ant-tcas-top', fairing(cast, spot(need(centreline(cast, 8.78, true), 'TCAS top')), 0.475, 0.26, 0.13, { p: 2.8, profile: (r) => Math.sqrt(Math.max(0, 1 - r ** 2.4)) }), white)
  out.add('ant-tcas-bottom', fairing(cast, spot(need(centreline(cast, 8.79, false), 'TCAS bottom')), 0.47, 0.26, 0.127, { p: 2.8, profile: (r) => Math.sqrt(Math.max(0, 1 - r ** 2.4)) }), white)
  // DME: blades with a rounded hump profile.
  for (const [name, x, len, h] of [['ant-dme-1', 2.19, 0.32, 0.117], ['ant-dme-2', 7.16, 0.245, 0.089]] as const) {
    const s = spot(need(centreline(cast, x, false), name))
    out.add(name, fairing(cast, s, len + 0.04, 0.07, 0.005, { p: 4, profile: flatTop(0.3), sink: 0.002 }), white)
    out.add(name, blade(cast, s, { le0: -len / 2, te0: len / 2, le1: -len * 0.12, te1: len * 0.12, height: h, round: 0.55, thick: 0.13, sink: 0.004 }), white)
  }
  // Marker: a long flat bar.
  out.add('ant-marker', fairing(cast, spot(need(centreline(cast, 11.02, false), 'marker')), 0.509, 0.08, 0.084, { p: 6, profile: flatTop(0.22) }), white)
  // Radio altimeters: four square plates, R T T R from the front.
  for (const [name, x] of [['ant-ra-1', 22.847], ['ant-ra-1', 23.483], ['ant-ra-2', 24.533], ['ant-ra-2', 25.027]] as const) {
    const s = spot(need(centreline(cast, x, false), name))
    out.add(name, fairing(cast, s, 0.14, 0.14, 0.035, { p: 7, profile: flatTop(0.25) }), radome)
  }

  // Exterior handles of the passenger doors.
  const joint = paint('seam')
  const well = material('a320-door-handle-well', '#606669', 0.48, 0.25)
  const flap = material('a320-door-handle-flap', '#aeb3b4', 0.38, 0.3)
  const k = HANDLE_SCALE
  for (const [xw, yw, side] of doorWindows) {
    const x = xw - 0.323 * k, y = yw + 0.107 * k
    const hit = need(cast(V(x, y, side * 8), V(0, 0, -side), 8), 'door handle at ' + x)
    if (Math.abs(hit.point.z) < 1.5) throw new Error('A320 walk-around: door handle ray missed the door at ' + x)
    const s = spot(hit), up = Math.sign(s.w.y) || 1
    const plane = (pts: [number, number][]) => pts.map(([a, b]) => [a, b * up] as [number, number])
    out.add('passenger-doors', decal(cast, s, plane(handle), 0.002), well)
    out.add('passenger-doors', band(cast, s, plane(handle), 0.0035, 0.004), joint)
    out.add('passenger-doors', decal(cast, s, plane([
      [-0.025, -0.035], [-0.021, -0.254], [-0.074, -0.311], [-0.074, -0.352],
      [0.074, -0.352], [0.074, -0.311], [0.021, -0.254], [0.025, -0.035],
    ]), 0.0045), flap)
    for (const [from, to] of [[-0.0985, -0.038], [0.038, 0.0985]]) {
      out.add('passenger-doors', decal(cast, s, plane([[from, 0.003], [to, 0.003], [to, -0.004], [from, -0.004]]), 0.0025), joint)
    }
  }

  let tris = 0
  out.flush((name: string, g: THREE.BufferGeometry, m: THREE.Material) => {
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    add(name, g, m)
  })
  console.log(`a320 walk-around: ${tris} triangles; ${notes.join('; ')}`)
}
