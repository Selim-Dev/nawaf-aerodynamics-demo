/**
 * 787-8 walk-around items that the source model lacks or has only as a crude block. build-details.ts calls
 * buildB787Walk; meshes are named for mapping.json. Frame: metres, nose X=0, +X aft, +Y up, +Z left.
 * One line per item: what, mesh (part), source, what was measured.
 *
 * - Entry/service door external handle on all eight doors: 'handle-passenger-doors' (passenger-doors). Boeing ARFF
 *   787.0.2 (30 Apr 2024, assets-src/docs/b787/Boeing_arff787.pdf p.2), "Entry/service door external handle (typical)":
 *   outline of the recess, handle slot, red push flap and screws measured on the vector drawing. Centre 0.347 of the
 *   door width aft of its forward edge and 0.616 of its height below its top, length 0.394 of the door width (door
 *   outlines as drawn in lib/detailB787.ts). Right doors are the mirror image (their windows are, too). No markings.
 * - Fuel vent scoop with its surge-tank access panel, and the surge-tank pressure relief valve with its panel, under
 *   each wing: 'fuel-vent-left|right' and 'fuel-relief-left|right' (wings). Stations: B787 Locator (Documentation, Aircraft Explorer
 *   B787 Files, p.282): flame arrestor STA 1407 BL 907, relief valve STA 1418 BL 930; x = 0.0254 STA - 1.42 m, the
 *   offset that puts the ACAP's TWLU, potable water and aft power points on their Locator stations. 787 ACAP Rev Q
 *   (Oct 2025) p.100 gives the fuel vents 34.6 m aft and 23.7 m out, the relief valve's station. Shapes and sizes:
 *   Locator p.279 photograph, scaled by the 0.65 m between the two Locator points: stadium-shaped panels 0.25 x 0.45 m
 *   inside their fastener rows, scoop about 0.16 m long with a mouth about 0.11 m wide, relief disc about 0.13 m. The lower panel is only half
 *   in the photograph: it is drawn the same size as the upper one.
 * - Antenna blades over the source's seven box antennas (Cube.020-.026): 'antenna-blades' (antennas). Place and size:
 *   each box as measured in the shipped model (the model's own bump); the shell keeps the box's outline and thickness,
 *   rounds the leading edge and top corners and tapers the trailing edge. Blade layout: B787 Locator p.16.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Collector, V, loft, material, paint, seam, type Add, type Cast } from './detailAirbusKit.ts'
import { fitWingStation, wingSpanFits } from './registerWingSpan.ts'
import { band, decal, roundedOutline, spot } from './walkKit.ts'

type Skin = { cast: Cast; originalWing: boolean }
export type XY = [number, number]

export const seamGrey = () => material('walk-joint', '#596067', 0.72, 0.08)
const recess = () => material('walk-recess', '#2a2d31', 0.66, 0.15)
const flapRed = () => material('walk-push-flap', '#b0251c', 0.45, 0.05, 0.3)
const screw = () => material('walk-screw', '#9aa0a6', 0.4, 0.75)
export const scoopDark = () => material('walk-scoop-mouth', '#17191c', 0.8, 0.2)
export const ramp = () => material('walk-scoop-ramp', '#5b6168', 0.55, 0.1)
const relief = () => material('walk-relief-disc', '#7c2a22', 0.5, 0.15, 0.2)

/** A flat outline laid on the skin: rings shrunk toward the centre, each point dropped along `dir`. */
export function fill(cast: Cast, origin: (u: number, v: number) => THREE.Vector3, outline: XY[], dir: THREE.Vector3, lift: number, outward: THREE.Vector3, rings = [0.34, 0.68, 1], minRise = 0) {
  const [cu, cv] = outline.reduce(([a, b], [u, v]) => [a + u / outline.length, b + v / outline.length], [0, 0])
  const rows: THREE.Vector3[][] = []
  const d = dir.clone().normalize(), out = d.clone().negate(), mean = V(0, 0, 0)
  // Points on the outermost skin under each ray; the whole patch then stands clear of anything that sticks out
  // within 8 mm of them (door leaves and hull, or facets, can interleave), without folding.
  let rise = 0
  for (const k of rings) {
    const row: THREE.Vector3[] = []
    for (const [u, v] of outline) {
      const uu = cu + (u - cu) * k, vv = cv + (v - cv) * k
      const o = origin(uu, vv)
      const h = cast(o, d, 6)
      if (!h) return null
      mean.add(h.normal)
      const reach = h.point.clone().sub(o).dot(d)
      for (const [du, dv] of [[0.008, 0], [-0.008, 0], [0, 0.008], [0, -0.008]]) {
        const q = origin(uu + du, vv + dv), e = cast(q, d, 6)
        if (e) rise = Math.max(rise, reach - e.point.clone().sub(q).dot(d))
      }
      row.push(o.clone().addScaledVector(d, reach))
    }
    rows.push(row)
  }
  rise = Math.max(Math.min(rise, 0.012), minRise)
  const lifted = lift + rise
  for (const row of rows) for (const q of row) q.addScaledVector(out, lifted)
  const g = loft(rows, { closed: true, capStart: true, orient: 'none' })
  // Face outward.
  const pos = g.getAttribute('position'), idx = g.index!
  const a = V(0, 0, 0).fromBufferAttribute(pos, idx.getX(0)), b = V(0, 0, 0).fromBufferAttribute(pos, idx.getX(1)), c = V(0, 0, 0).fromBufferAttribute(pos, idx.getX(2))
  if (b.sub(a).cross(c.sub(a)).dot(outward) < 0) {
    for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, t) }
  }
  // One normal for the whole small patch, the skin's own: folds over interleaved skin layers then cast no highlight.
  mean.normalize()
  const nrm = new Float32Array(pos.count * 3)
  for (let i = 0; i < pos.count; i++) nrm.set([mean.x, mean.y, mean.z], i * 3)
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  g.userData.rise = rise
  return g
}

/** Rays against one patch (a part laid on another, such as a flap in its recess); misses go to `fallback`. */
export function castOn(g: THREE.BufferGeometry, fallback: Cast): Cast {
  const pos = g.getAttribute('position'), idx = g.index!
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), at = V(0, 0, 0)
  return (origin, dir, far = 6) => {
    const ray = new THREE.Ray(origin, dir.clone().normalize())
    let best: { point: THREE.Vector3; normal: THREE.Vector3; node: string } | null = null
    for (let i = 0; i < idx.count; i += 3) {
      a.fromBufferAttribute(pos, idx.getX(i)); b.fromBufferAttribute(pos, idx.getX(i + 1)); c.fromBufferAttribute(pos, idx.getX(i + 2))
      const p = ray.intersectTriangle(a, b, c, false, at)
      if (!p || p.distanceTo(origin) > far || (best && p.distanceTo(origin) >= best.point.distanceTo(origin))) continue
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
      if (n.dot(ray.direction) > 0) n.negate()
      best = { point: p.clone(), normal: n, node: 'patch' }
    }
    return best ?? fallback(origin, dir, far)
  }
}

/** Points of a closed outline at n steps between the given vertices (straight runs). */
function densify(points: XY[], n = 3): XY[] {
  const out: XY[] = []
  points.forEach(([u, v], i) => {
    const [u2, v2] = points[(i + 1) % points.length]
    for (let k = 0; k < n; k++) out.push([u + ((u2 - u) * k) / n, v + ((v2 - v) * k) / n])
  })
  return out
}

/** Stadium (rectangle with round ends): width w across, length l along +u. */
function stadium(w: number, l: number, n = 10): XY[] {
  const r = w / 2, s = l / 2 - r, out: XY[] = []
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (Math.PI * i) / n; out.push([s + r * Math.cos(a), r * Math.sin(a)]) }
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (Math.PI * i) / n; out.push([-s + r * Math.cos(a), r * Math.sin(a)]) }
  return out
}

/** NACA flush inlet planform along +u, between fractions t0 and 1: narrow end forward at u = -l/2, mouth of width w at u = +l/2. */
export function nacaPlan(l: number, w: number, nose: number, t0 = 0, n = 9): XY[] {
  const half = (t: number) => nose / 2 + (w / 2 - nose / 2) * (t * t * (3 - 2 * t)) ** 0.8
  const up: XY[] = [], down: XY[] = []
  for (let i = 0; i <= n; i++) { const t = t0 + ((1 - t0) * i) / n; up.push([-l / 2 + l * t, half(t)]); down.push([-l / 2 + l * t, -half(t)]) }
  return [...up, ...down.reverse()]
}

// ---------------------------------------------------------------- door handles

// ARFF 787.0.2, detail of the handle: vector paths in 110 dpi pixels (page turned upright).
const H_CENTRE: XY = [488.7, 310.7]
const H_LENGTH = 263.2
const H_OUTER: XY[] = [[487.4, 366.8], [496.7, 366.7], [551.2, 352.6], [572.4, 345.3], [594.6, 334.1], [610.3, 324.4], [618.7, 315.4], [620.3, 309.3], [619.4, 304.0], [613.9, 297.5], [596.8, 286.9], [568.5, 275.3], [546.9, 266.4], [507.6, 255.9], [497.2, 254.7], [483.4, 254.6], [471.4, 256.5], [429.4, 266.5], [406.0, 273.8], [385.1, 283.9], [372.5, 290.6], [362.8, 298.6], [357.7, 306.3], [357.2, 312.8], [361.9, 320.5], [373.4, 328.7], [389.5, 338.2], [411.0, 347.3], [436.8, 355.6], [480.9, 366.3]]
const H_SLOT: XY[] = [[481.7, 339.9], [500.5, 339.9], [514.2, 336.0], [559.5, 322.5], [579.7, 319.0], [585.6, 317.4], [588.3, 314.0], [589.6, 310.4], [589.0, 305.4], [586.8, 301.9], [583.3, 300.6], [573.0, 298.6], [517.4, 284.3], [509.1, 281.4], [503.3, 279.7], [498.3, 278.5], [482.9, 278.5], [476.7, 279.1], [461.2, 283.3], [394.8, 299.9], [390.3, 302.0], [387.1, 305.9], [386.5, 309.7], [387.7, 314.5], [391.0, 317.7], [396.9, 319.7], [409.6, 320.7], [416.4, 321.6], [443.5, 329.8], [452.7, 331.3], [461.3, 335.2], [466.4, 337.0], [477.8, 339.6]]
const H_FLAP = { u0: 462.1, u1: 515.9, v0: 305.8, v1: 327.5 }
const H_SCREWS: XY[] = [[370.4, 309.1], [412.1, 332.95], [412.45, 284.95], [457.45, 272.8], [458.0, 345.15], [478.7, 285.1], [478.8, 332.1], [498.9, 285.2], [499.2, 331.95], [519.45, 346.5], [519.8, 272.5], [565.35, 286.2], [565.5, 333.15], [607.6, 309.8]]
const H_SCREW_D = 7.6
/** Door outlines (x0, x1, y0, y1) as drawn in lib/detailB787.ts. */
const DOORS: [number, number, number, number][] = [
  [5.711, 7.033, 4.878, 6.893], [14.843, 16.163, 4.826, 6.841], [32.158, 33.478, 4.783, 6.797], [43.478, 44.798, 4.737, 6.751],
]

function doorHandles(out: Collector, cast: Cast) {
  const name = 'handle-passenger-doors'
  for (const side of [1, -1] as const) {
    const dir = V(0, 0, -side), outward = V(0, 0, side)
    for (const [x0, x1, y0, y1] of DOORS) {
      const L = 0.394 * (x1 - x0)
      const cx = x0 + 0.347 * (x1 - x0), cy = y1 - 0.616 * (y1 - y0)
      // Drawing pixels to the skin: the drawing shows a left door from outside, forward to the left.
      const toUV = ([px, py]: XY): XY => [((px - H_CENTRE[0]) / H_LENGTH) * L, (-(py - H_CENTRE[1]) / H_LENGTH) * L]
      const origin = (u: number, v: number) => V(cx + side * u, cy + v, side * 4.5)
      const onDoor = (p: THREE.Vector3) => Math.abs(p.z) > 1.2
      const ring = H_OUTER.map(toUV)
      const g = seam(cast, ring.map(([u, v]) => origin(u, v)), () => dir, { closed: true, width: 0.007, step: 0.02, lift: 0.004, far: 4, keep: onDoor })
      if (g) out.add(name, g, seamGrey())
      const slot = fill(cast, origin, H_SLOT.map(toUV), dir, 0.0042, outward)
      if (slot) out.add(name, slot, recess())
      const f = H_FLAP, r = 0.25 * (f.v1 - f.v0)
      const flapPx: XY[] = []
      for (const [ccx, ccy, a0] of [[f.u1 - r, f.v0 + r, -90], [f.u1 - r, f.v1 - r, 0], [f.u0 + r, f.v1 - r, 90], [f.u0 + r, f.v0 + r, 180]] as const)
        for (let i = 0; i <= 3; i++) { const a = ((a0 + 30 * i) * Math.PI) / 180; flapPx.push([ccx + r * Math.cos(a), ccy + r * Math.sin(a)]) }
      // The flap and the screws inside the slot lie on the slot; the others on the skin, as high as the slot.
      const inSlot = slot ? castOn(slot, cast) : cast
      const under = slot?.userData.rise ?? 0
      const flap = fill(inSlot, origin, flapPx.map(toUV), dir, 0.0013, outward)
      if (flap) out.add(name, flap, flapRed())
      const rs = ((H_SCREW_D / 2) / H_LENGTH) * L
      for (const s of H_SCREWS) {
        const [u, v] = toUV(s)
        const circle: XY[] = Array.from({ length: 6 }, (_, i) => [u + rs * Math.cos((i / 6) * Math.PI * 2), v + rs * Math.sin((i / 6) * Math.PI * 2)])
        const inside = s[1] > 278 && s[1] < 340 && s[0] > 470 && s[0] < 505
        const d = inside ? fill(inSlot, origin, circle, dir, 0.0008, outward, [1]) : fill(cast, origin, circle, dir, 0.0048, outward, [1], under)
        if (d) out.add(name, d, screw())
      }
    }
  }
}

// ---------------------------------------------------------------- fuel vents

const toX = (sta: number) => 0.0254 * sta - 1.42
const toZ = (bl: number) => 0.0254 * bl

function fuelVents(out: Collector, skin: Skin) {
  const { cast } = skin
  const scoop = V(toX(1407), 0, toZ(907)), valve = V(toX(1418), 0, toZ(930))
  for (const side of [1, -1] as const) {
    const name = 'fuel-vent-' + (side > 0 ? 'left' : 'right')
    const station = (z: number) => side * (skin.originalWing ? fitWingStation(z, wingSpanFits.b787, true) : z)
    // Long axis of both panels: along the line between the two points.
    const along = V(valve.x - scoop.x, 0, (valve.z - scoop.z) * side).normalize()
    const across = V(-along.z, 0, along.x)
    const up = V(0, 1, 0), down = V(0, -1, 0)
    const panel = (cx: number, cz: number, u: number, v: number) => {
      const p = V(cx, 3.2, station(cz)).addScaledVector(along, u).addScaledVector(across, v)
      return p
    }
    const below = (p: THREE.Vector3) => p.y > 5.5
    // Upper panel of the photograph, the scoop inside it.
    const pc = scoop
    const g1 = seam(cast, stadium(0.25, 0.45, 12).map(([u, v]) => panel(pc.x, pc.z, u, v)), () => up, { closed: true, width: 0.007, step: 0.025, lift: 0.0025, far: 6, keep: below })
    if (g1) out.add(name, g1, seamGrey())
    // Scoop: flush NACA planform along the airflow, the dark mouth at its aft end.
    const sx = (u: number, v: number) => V(scoop.x + u, 3.2, station(scoop.z) + side * v)
    const plan = nacaPlan(0.16, 0.11, 0.03)
    const ramped = fill(cast, sx, plan, up, 0.002, down)
    if (ramped) out.add(name, ramped, ramp())
    const mouth = fill(ramped ? castOn(ramped, cast) : cast, sx, nacaPlan(0.16, 0.11, 0.03, 0.62, 5), up, 0.0012, down)
    if (mouth) out.add(name, mouth, scoopDark())
    // Lip over the mouth: a thin arc standing off the skin by a few millimetres.
    const lipPts: THREE.Vector3[] = []
    for (let i = 0; i <= 10; i++) {
      const v = -0.055 + 0.011 * i
      const h = cast(sx(0.08, v), up, 6)
      if (h) lipPts.push(h.point.addScaledVector(h.normal, 0.004 + 0.006 * Math.cos((v / 0.055) * Math.PI / 2)))
    }
    if (lipPts.length > 3) {
      const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lipPts), 12, 0.004, 6, false)
      out.add(name, tube, ramp())
    }
    // Lower panel and its relief valve disc (a mesh of its own, so the span registration moves each panel whole).
    const reliefName = 'fuel-relief-' + (side > 0 ? 'left' : 'right')
    const g2 = seam(cast, stadium(0.25, 0.45, 12).map(([u, v]) => panel(valve.x, valve.z, u, v)), () => up, { closed: true, width: 0.007, step: 0.025, lift: 0.0025, far: 6, keep: below })
    if (g2) out.add(reliefName, g2, seamGrey())
    const disc: XY[] = Array.from({ length: 24 }, (_, i) => [0.067 * Math.cos((i / 24) * Math.PI * 2), 0.067 * Math.sin((i / 24) * Math.PI * 2)])
    const d = fill(cast, (u, v) => panel(valve.x, valve.z, u, v), disc, up, 0.0035, down)
    if (d) out.add(reliefName, d, relief())
  }
}

// ---------------------------------------------------------------- antenna blades

/** The source's box antennas, measured in the shipped model: x0, x1, y0, y1, z0, z1, and +1 on the crown, -1 on the belly. */
const BOXES: [number, number, number, number, number, number, 1 | -1][] = [
  [14.380, 14.887, 8.199, 8.687, -0.015, 0.019, 1],
  [43.047, 43.429, 8.023, 8.322, -0.009, 0.012, 1],
  [41.737, 42.244, 8.053, 8.540, -0.015, 0.019, 1],
  [37.743, 38.250, 1.716, 2.204, -0.015, 0.019, -1],
  [11.908, 12.378, 2.151, 2.271, -0.427, -0.400, -1],
  [11.427, 11.610, 2.094, 2.267, -0.006, 0.012, -1],
  [12.669, 12.833, 2.094, 2.267, -0.426, -0.401, -1],
]

function antennaBlades(out: Collector, cast: Cast) {
  const pieces: THREE.BufferGeometry[] = []
  for (const [x0, x1, y0, y1, z0, z1, up] of BOXES) {
    const zc = (z0 + z1) / 2, T = z1 - z0 + 0.006
    const xm = (x0 + x1) / 2
    // Skin at the root, found beside the box (the box is part of the skin): the shell starts just inside it.
    let skinY: number | null = null
    for (const x of [x0 - 0.02, xm, x1 + 0.03]) for (const dz of [-0.06, 0.06]) {
      const h = cast(V(x, up > 0 ? 14 : -2, zc + dz), V(0, -up, 0), 16)
      if (h) skinY = skinY === null ? h.point.y : up > 0 ? Math.min(skinY, h.point.y) : Math.max(skinY, h.point.y)
    }
    if (skinY === null) continue
    const rootY = skinY - up * 0.015
    const tip = up > 0 ? y1 + 0.008 : y0 - 0.008
    const H = Math.abs(tip - rootY)
    const nose = 0.02, tail = 0.03, r = Math.min(0.04, 0.3 * H)
    const LE0 = x0 - nose, TE0 = x1 + tail
    const heights: number[] = []
    const straight = H - r
    for (const t of [0, 0.35, 0.7, 1]) heights.push(straight * t)
    for (let i = 1; i <= 4; i++) heights.push(straight + r * Math.sin((i / 4) * Math.PI / 2))
    const rows = heights.map((s) => {
      const dy = s - straight
      const k = dy > 0 ? r - Math.sqrt(Math.max(0, r * r - dy * dy)) : 0
      const LE = LE0 + k, TE = TE0 - k
      const xa = Math.max(x0, LE + 0.004), xb = Math.min(x1, TE - 0.004)
      const half = (x: number) => {
        if (x <= xa) return (T / 2) * Math.sqrt(Math.max(0, 1 - ((xa - x) / Math.max(1e-4, xa - LE)) ** 2))
        if (x <= xb) return T / 2
        return (T / 2) * (1 - 0.8 * ((x - xb) / Math.max(1e-4, TE - xb)))
      }
      const xs: number[] = []
      for (let i = 0; i <= 4; i++) xs.push(LE + (xa - LE) * (1 - Math.cos((i / 4) * Math.PI / 2)))
      for (let i = 1; i <= 2; i++) xs.push(xa + ((xb - xa) * i) / 3)
      for (let i = 0; i <= 3; i++) xs.push(xb + ((TE - xb) * i) / 3)
      const y = rootY + up * s
      const upper = xs.map((x) => V(x, y, zc + Math.max(half(x), 0.0004)))
      const lower = xs.map((x) => V(x, y, zc - Math.max(half(x), 0.0004)))
      return [...upper.reverse(), ...lower.slice(1, -1)].concat([lower[lower.length - 1]])
    })
    pieces.push(loft(rows, { closed: true, capEnd: true }))
  }
  if (pieces.length) out.add('antenna-blades', mergeGeometries(pieces)!, paint('white'))
}

/** Mark the photo/locator apertures on the outside of the cabin pressure shell. */
function outflowApertures(out: Collector, cast: Cast) {
  // B787 Locator pp.55–56: STA 354 / LBL 36 and STA 1781 / RBL 79. The forward
  // footprint follows JTSB AI2014-4 Fig. 5; the aft outline follows the inboard
  // aperture on AVIET ATA 21 p.788. Sizes follow the representative valve bodies.
  const forward = cast(V(toX(354), 0.5, toZ(36)), V(0, 1, 0), 4)
  const aft = cast(V(toX(1781), 3.675, -toZ(79) - 2), V(0, 0, 1), 4)
  for (const [id, hit, halfWidth] of [
    ['outflow-forward-skin', forward, 0.12],
    ['outflow-aft-skin', aft, 0.15],
  ] as const) {
    if (!hit) throw new Error(`No 787 fuselage skin at ${id}`)
    const frame = spot(hit)
    const outline = roundedOutline(0.225, halfWidth, 0.026)
    out.add(id, decal(cast, frame, outline, 0.0035), recess())
    out.add(id, band(cast, frame, outline, 0.018, 0.005), seamGrey())
  }
}

export function buildB787Walk(skin: Skin, add: Add) {
  const out = new Collector()
  doorHandles(out, skin.cast)
  fuelVents(out, skin)
  antennaBlades(out, skin.cast)
  outflowApertures(out, skin.cast)
  out.flush(add)
}
