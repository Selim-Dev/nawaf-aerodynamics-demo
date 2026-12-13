/**
 * Detailed shapes for the equipment inside the aircraft: pumps, valves,
 * computers, actuators, bottles, cabin units and so on.
 *
 * A component with a `model` keeps its position, size, rotation and simple
 * pick shape. Only the visible mesh changes: one merged geometry with vertex
 * colours that fills the component's size exactly.
 *
 * Every family is drawn in its own frame and then turned into the component:
 *  - 'axis' families (pumps, actuators, bottles) lie along +Y. The working end
 *    (rod, drive shaft, valve head) is at +Y. Feet are at -X, connectors at +X.
 *  - 'front' families (computers, galleys, screens) face +Z with +Y up.
 *  - 'skin' families (probes, aerials, couplings) stand on the skin at -Y and
 *    point outward along +Y. Forward is -X.
 * `face` on the component names the local direction of the working end or
 * front. See resolveFace() for the defaults.
 *
 * Shapes are typical of their kind, not copies of one maker's part. They carry
 * no text, numbers or placards.
 */
import * as THREE from 'three'
import type { Component } from '../data/schema'
import { pathStations, SolidKit, type Dir, type Finish, type Section } from './geometry'
import { filletedPath } from './routeCurve'

export type EquipmentModel = NonNullable<Component['model']>
type Face = NonNullable<Component['face']>
type Kind = 'axis' | 'front' | 'skin'
interface Family {
  kind: Kind
  /** Default face. 'thin' follows the thinnest side of a box, 'aisle' looks towards the centreline. */
  face?: Face | 'thin' | 'aisle'
  /** Triangle limit, when a large unit deserves more than the usual one. */
  limit?: number
  /** Large housings (panels, stands): a gentler highlight, so a selected flight deck does not glow. */
  soft?: boolean
  build: (k: SolidKit, w: number, h: number, d: number, circuit?: string) => void
}

// ---------- Finishes ----------

const fin = (hex: string, rough: number, metal: number, extra: Partial<Finish> = {}): Finish =>
  ({ color: new THREE.Color(hex), rough, metal, ...extra })
/** The same finish, but repainted when the component has its own documented colour. */
const main = (f: Finish): Finish => ({ ...f, paint: 1 })

export const FINISH = {
  alu: fin('#a0a7ac', 0.32, 0.7),
  aluDark: fin('#6b7278', 0.4, 0.62),
  steel: fin('#868d92', 0.25, 0.82),
  steelDark: fin('#4f5459', 0.36, 0.7),
  chrome: fin('#cfd5da', 0.1, 0.92),
  cast: fin('#70777a', 0.58, 0.4),
  castLight: fin('#868c8e', 0.55, 0.38),
  castDark: fin('#4d5356', 0.62, 0.38),
  black: fin('#22262a', 0.5, 0.05),
  blackGloss: fin('#14171a', 0.28, 0.1),
  anodised: fin('#2f3439', 0.4, 0.4),
  grey: fin('#737b82', 0.55, 0.05),
  greyLight: fin('#8f969b', 0.55, 0.05),
  greyDark: fin('#474d53', 0.55, 0.08),
  white: fin('#c9cbc8', 0.55, 0),
  cream: fin('#b0a993', 0.6, 0),
  brass: fin('#b98f4a', 0.34, 0.6),
  bronze: fin('#8d6b42', 0.42, 0.55),
  copper: fin('#b5683f', 0.36, 0.6),
  olive: fin('#5c5e42', 0.5, 0.25),
  rubber: fin('#1b1d1f', 0.9, 0),
  hole: fin('#08090b', 0.95, 0),
  red: fin('#a8281f', 0.42, 0.05),
  green: fin('#3c7250', 0.5, 0.05),
  yellow: fin('#d8a91e', 0.6, 0),
  orange: fin('#c8601c', 0.6, 0),
  blue: fin('#2f5f8f', 0.45, 0.15),
  glass: fin('#0d141c', 0.12, 0.1),
  lens: fin('#c4d3dc', 0.1, 0.1),
  fabric: fin('#566070', 0.95, 0),
  fabricLight: fin('#8b949c', 0.95, 0),
  strap: fin('#34383d', 0.95, 0),
  webbing: fin('#9a9788', 0.95, 0),
  /** The circuit colour: rings, caps and fittings. */
  circuit: fin('#8f969b', 0.42, 0.1, { circuit: 1, paint: 1 }),
} as const
const F = FINISH

// ---------- Small assemblies shared by many families ----------

/** Elliptical dome from (y0, r) to (y1, 0): `n` sections. */
const dome = (y0: number, r: number, y1: number, n = 5): Section[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI / 2
    return [y0 + (y1 - y0) * Math.sin(a), i === n ? 0 : r * Math.cos(a)] as Section
  })
/** The lower dome, listed from its pole at y1 up to its rim at (y0, r). */
const domeUp = (y0: number, r: number, y1: number, n = 5): Section[] => dome(y0, r, y1, n).reverse()

/** Raised ring with rounded shoulders around a turned body. */
function band(k: SolidKit, y: number, r: number, width: number, f: Finish = F.circuit, proud = 0.05, seg = 24) {
  const o = r * (1 + proud), b = Math.min(width * 0.25, r * proud)
  k.lathe([[y - width / 2, r * 0.98], [y - width / 2 + b, o], [y + width / 2 - b, o], [y + width / 2, r * 0.98]], f, seg)
}

/** Plate flange with bolt heads. */
function flange(k: SolidKit, y: number, r: number, t: number, n: number, f: Finish = F.alu, down = false, seg = 22) {
  const b = t * 0.22
  const inner = r * 0.45
  k.lathe(down ? [[y - t / 2, inner], [y - t / 2, r - b], [y - t / 2 + b, r], [y + t / 2, r], [y + t / 2, inner]]
    : [[y - t / 2, inner], [y - t / 2, r], [y + t / 2 - b, r], [y + t / 2, r - b], [y + t / 2, inner]], f, seg)
  if (n) k.bolts(n, r * 0.86, down ? y - t / 2 : y + t / 2, Math.min(r * 0.085, t * 0.8), F.steel, down)
}

/** V-band clamp around a duct joint, with its T-bolt and latch. */
export function vBand(k: SolidKit, y: number, r: number, width: number, f: Finish = F.steel, seg = 18) {
  const w = width / 2, o = r * 1.09
  k.lathe([[y - w, r], [y - w * 0.45, o], [y + w * 0.45, o], [y + w, r]], f, seg)
  k.box(0, y, r * 1.13, r * 0.2, width * 0.75, r * 0.1, F.steelDark, 0)
  k.aim(-r * 0.2, y, r * 1.13, [1, 0, 0], () => {
    k.cyl(0, 0, 0, r * 0.035, r * 0.42, F.steel, 6, 0, true)
    k.bolt(0, r * 0.36, 0, r * 0.065, F.brass, r * 0.06)
  })
}

/** Round electrical connector standing on a surface along +Y of `dir`. */
function connector(k: SolidKit, x: number, y: number, z: number, dir: Dir, r: number, len = r * 2.6) {
  k.aim(x, y, z, dir, () => {
    k.box(0, len * 0.04, 0, r * 2.3, len * 0.08, r * 2.3, F.alu, 0)
    k.lathe([[0, r * 0.82], [len * 0.28, r * 0.82]], F.olive, 9)
    k.lathe([[len * 0.28, r], [len * 0.6, r], [len * 0.6, r * 0.78]], F.steelDark, 8, true)
    k.lathe([[len * 0.6, r * 0.82], [len * 0.84, r * 0.72], [len, r * 0.48], [len, 0]], F.anodised, 8)
  })
}

/** Pipe port: machined boss, union nut and a stub in the circuit colour. */
function port(k: SolidKit, x: number, y: number, z: number, dir: Dir, r: number, len: number, boss: Finish = F.alu) {
  k.aim(x, y, z, dir, () => {
    k.lathe([[0, r * 1.5], [len * 0.22, r * 1.45], [len * 0.25, r * 1.1]], boss, 9)
    k.lathe([[len * 0.22, r * 1.28], [len * 0.52, r * 1.28], [len * 0.56, r * 0.8]], F.brass, 6, true)
    k.lathe([[len * 0.5, r * 0.86], [len, r * 0.84], [len, 0]], F.circuit, 10)
  })
}

/** Dial gauge or sight glass, without markings. */
function gauge(k: SolidKit, x: number, y: number, z: number, dir: Dir, r: number) {
  k.aim(x, y, z, dir, () => {
    k.lathe([[0, r * 0.85], [r * 0.7, r], [r * 0.78, r * 0.84, F.white], [r * 0.72, r * 0.8], [r * 0.72, 0]], F.steel, 12)
    k.box(0, r * 0.74, 0, r * 0.16, r * 0.06, r * 0.16, F.black, 0)
  })
}

/** Rod end: round eye with a spherical bearing, hole axis along Z. */
function eye(k: SolidKit, x: number, y: number, z: number, r: number, t: number, f: Finish = F.steel) {
  k.aim(x, y, z, [0, 0, 1], () => {
    const a = t / 2
    k.lathe([[-a, r * 0.6], [-a, r * 0.92], [-a * 0.7, r], [a * 0.7, r], [a, r * 0.92], [a, r * 0.6]], f, 18)
    k.lathe([[-a * 1.15, r * 0.34], [-a * 1.15, r * 0.5], [-a * 0.6, r * 0.62]], F.brass, 12)
    k.lathe([[a * 0.6, r * 0.62], [a * 1.15, r * 0.5], [a * 1.15, r * 0.34]], F.brass, 12)
    k.lathe([[a * 1.1, r * 0.34], [-a * 1.1, r * 0.34]], F.hole, 12)
  })
}

/** Bolted mounting foot on the -X side of a lying unit. */
function foot(k: SolidKit, x: number, y: number, w: number, depth: number, t: number, f: Finish = F.aluDark) {
  k.box(x, y, 0, t, w, depth, f)
  for (const s of [-1, 1]) k.aim(x + t / 2, y, s * depth * 0.38, [1, 0, 0], () => k.bolt(0, 0, 0, Math.min(w, depth) * 0.13, F.steel))
}

/** U-shaped carrying handle standing out along +Z, from (x0, y) to (x1, y) or vertical. */
function handle(k: SolidKit, x0: number, y0: number, x1: number, y1: number, z: number, out: number, r: number, f: Finish = F.steel) {
  k.rod([[x0, y0, z], [x0, y0, z + out], [x1, y1, z + out], [x1, y1, z]], r, f, 7, out * 0.6)
}

/** Row of plates across a body: cooling fins. Plates lie in XZ, stacked along Y. */
function finsY(k: SolidKit, x: number, y0: number, y1: number, z: number, w: number, d: number, n: number, f: Finish) {
  const pitch = (y1 - y0) / n
  for (let i = 0; i < n; i++) k.box(x, y0 + (i + 0.5) * pitch, z, w, pitch * 0.4, d, f, 0)
}

/** Rounded rectangle outline in XY. */
function roundRect(w: number, h: number, r: number, n = 4, x = 0, y = 0): [number, number][] {
  const out: [number, number][] = []
  for (let c = 0; c < 4; c++) {
    const cx = (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r), cy = (c < 2 ? 1 : -1) * (h / 2 - r)
    for (let i = 0; i <= n; i++) {
      const a = ((c + i / n) * Math.PI) / 2
      out.push([x + cx + r * Math.cos(a), y + cy + r * Math.sin(a)])
    }
  }
  return out
}

// ---------- Hydraulic power ----------

const pumpFamilies: Record<string, Family> = {
  // 777 ATA 29-10-00. The turbine drives the smaller hydraulic head through a
  // reduction gearbox. Port spacing is schematic. The two duct runs and the
  // separately selectable modulating shutoff valve are authored in the bay.
  'air-driven-pump': { kind: 'axis', build(k, W, H, D) {
    const r = Math.min(W, D) / 2
    k.lathe([[-0.45 * H, 0], [-0.45 * H, 0.38 * r], [-0.39 * H, 0.58 * r],
      [-0.18 * H, 0.58 * r], [-0.14 * H, 0.7 * r], [-0.14 * H, 0]], F.castLight, 24)
    k.lathe([[-0.15 * H, 0], [-0.15 * H, 0.78 * r], [-0.09 * H, 0.83 * r],
      [0.06 * H, 0.87 * r], [0.11 * H, 0.72 * r], [0.11 * H, 0]], F.alu, 24)
    k.lathe([[0.08 * H, 0], [0.08 * H, 0.74 * r], [0.13 * H, 0.95 * r],
      [0.27 * H, r], [0.36 * H, 0.85 * r], [0.41 * H, 0.49 * r],
      [0.45 * H, 0.49 * r], [0.45 * H, 0]], main(F.cast), 28)
    band(k, -0.14 * H, 0.79 * r, 0.025 * H)
    band(k, 0.11 * H, 0.85 * r, 0.028 * H)
    port(k, 0, -0.44 * H, 0, [0, -1, 0], 0.21 * r, 0.055 * H)
    port(k, 0, -0.30 * H, 0.52 * r, [0, 0, 1], 0.15 * r, 0.2 * r)
  } },

  'engine-driven-pump': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, body = main(F.cast)
    // Splined drive shaft, quick-attach mounting flange, barrel, valve block.
    k.cyl(0, H * 0.36, 0, R * 0.16, H * 0.14, F.steel, 14)
    k.around(10, () => k.box(0, H * 0.43, R * 0.16, R * 0.04, H * 0.11, R * 0.04, F.steelDark, 0))
    k.lathe([[H * 0.25, R * 0.62], [H * 0.27, R * 0.9], [H * 0.3, R * 0.98], [H * 0.335, R * 0.98], [H * 0.35, R * 0.9], [H * 0.37, R * 0.6], [H * 0.39, R * 0.34], [H * 0.39, 0]], F.alu, 28)
    k.bolts(8, R * 0.76, H * 0.355, R * 0.06, F.steel)
    k.lathe([[-H * 0.2, 0], [-H * 0.2, R * 0.72], [-H * 0.17, R * 0.77], [H * 0.02, R * 0.78], [H * 0.14, R * 0.7], [H * 0.2, R * 0.62], [H * 0.26, R * 0.66], [H * 0.26, 0]], body, 28)
    k.around(6, () => k.box(0, H * 0.19, R * 0.68, R * 0.07, H * 0.16, R * 0.2, body, 0), 30)
    band(k, H * 0.04, R * 0.78, H * 0.045)
    // Valve block with split line bolts.
    k.box(0, -H * 0.325, 0, R * 1.35, H * 0.25, R * 1.2, main(F.castLight), R * 0.14)
    flange(k, -H * 0.21, R * 0.82, H * 0.035, 10, F.alu)
    // Suction: large split flange. Pressure and case drain: union fittings.
    port(k, R * 0.6, -H * 0.31, 0, [1, 0, 0], R * 0.21, R * 0.42)
    for (const [y, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.aim(R * 0.67, -H * 0.31 + y * R * 0.3, z * R * 0.3, [1, 0, 0], () => k.bolt(0, 0, 0, R * 0.07, F.steel))
    port(k, -R * 0.3, -H * 0.44, 0, [0, -1, 0], R * 0.14, H * 0.075)
    port(k, R * 0.3, -H * 0.44, R * 0.1, [0, -1, 0], R * 0.1, H * 0.06)
    // Pressure compensator and depressurisation solenoid.
    k.aim(0, -H * 0.36, R * 0.55, [0, 0, 1], () => {
      k.cyl(0, 0, 0, R * 0.22, R * 0.25, F.alu, 16)
      k.cyl(0, R * 0.22, 0, R * 0.17, R * 0.2, F.brass, 6, R * 0.02, true)
    })
    k.aim(-R * 0.66, -H * 0.33, R * 0.05, [-1, 0, 0], () => k.cyl(0, 0, 0, R * 0.2, R * 0.16, F.anodised, 16))
    connector(k, -R * 0.78, -H * 0.33, R * 0.05, [-1, 0, 0], R * 0.1, R * 0.2)
    k.aim(0, H * 0.1, -R * 0.74, [0, 0, -1], () => k.cyl(0, 0, 0, R * 0.1, R * 0.22, F.brass, 6, R * 0.01, true))
    k.around(2, () => k.rod([[0, -H * 0.2, R * 0.68], [0, -H * 0.2, R * 0.82], [0, H * 0.1, R * 0.82], [0, H * 0.1, R * 0.68]], R * 0.04, F.steel, 5), 55)
  } },

  'electric-motor-pump': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, body = main(F.greyDark)
    // Motor with cooling fins and a fan cowl.
    k.lathe([[-H * 0.5, 0], [-H * 0.5, R * 0.6], [-H * 0.485, R * 0.68], [-H * 0.4, R * 0.74], [-H * 0.4, R * 0.7, body], [H * 0.08, R * 0.7], [H * 0.08, 0]], F.black, 28)
    k.around(9, () => k.box(0, -H * 0.495, R * 0.34, R * 0.045, H * 0.02, R * 0.5, F.hole, 0))
    k.around(18, () => k.box(0, -H * 0.16, R * 0.74, R * 0.04, H * 0.4, R * 0.16, body, 0))
    band(k, -H * 0.375, R * 0.74, H * 0.04, F.circuit, 0.1)
    flange(k, H * 0.1, R * 0.84, H * 0.05, 10)
    // Pump head.
    k.lathe([[H * 0.12, R * 0.6], [H * 0.2, R * 0.62], [H * 0.3, R * 0.55], [H * 0.31, 0]], main(F.castLight), 24)
    k.box(0, H * 0.37, 0, R * 1.05, H * 0.17, R * 1.05, main(F.cast), R * 0.12)
    k.around(4, () => k.box(0, H * 0.21, R * 0.6, R * 0.08, H * 0.16, R * 0.16, main(F.castLight), R * 0.02), 45)
    port(k, R * 0.5, H * 0.37, 0, [1, 0, 0], R * 0.17, R * 0.5)
    port(k, 0, H * 0.37, R * 0.5, [0, 0, 1], R * 0.14, R * 0.46)
    port(k, 0, H * 0.45, 0, [0, 1, 0], R * 0.11, H * 0.05)
    k.aim(0, H * 0.37, -R * 0.5, [0, 0, -1], () => k.cyl(0, 0, 0, R * 0.2, R * 0.3, F.brass, 6, R * 0.03, true))
    // Terminal box and mounting feet.
    k.box(R * 0.78, -H * 0.12, 0, R * 0.36, H * 0.22, R * 0.62, F.anodised)
    for (const y of [-1, 1]) for (const z of [-1, 1]) k.aim(R * 0.96, -H * 0.12 + y * H * 0.09, z * R * 0.24, [1, 0, 0], () => k.bolt(0, 0, 0, R * 0.04, F.steel))
    connector(k, R * 0.78, -H * 0.23, 0, [0, -1, 0], R * 0.14, H * 0.12)
    for (const y of [-H * 0.3, H * 0.02]) {
      k.box(-R * 0.82, y, 0, R * 0.2, H * 0.055, R * 1.2, F.alu)
      foot(k, -R * 0.94, y, H * 0.11, R * 1.7, R * 0.1, F.alu)
    }
  } },

  'hydraulic-reservoir': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.86, dh = Math.min(r * 0.75, H * 0.2), body = main(F.alu)
    const top = H * 0.44, bot = -H * 0.42
    k.lathe([...domeUp(bot + dh, r, bot), ...dome(top - dh, r, top)], body, 32)
    // Girth weld rings, circuit ring, straps.
    for (const y of [bot + dh, top - dh]) k.lathe([[y - H * 0.012, r * 0.995], [y, r * 1.025], [y + H * 0.012, r * 0.995]], F.steel, 28)
    band(k, 0, r, H * 0.05, F.circuit, 0.03, 32)
    for (const y of [-H * 0.17, H * 0.17]) {
      band(k, y, r, H * 0.035, F.steel, 0.05, 32)
      k.box(-r * 1.04, y, 0, R * 0.18, H * 0.07, R * 0.5, F.aluDark)
      k.box(0, y, r * 1.08, R * 0.2, H * 0.04, R * 0.12, F.steelDark, 0)
    }
    // Pressurisation head with relief valve and air fitting.
    flange(k, top - H * 0.012, R * 0.46, H * 0.03, 8)
    k.cyl(0, top, 0, R * 0.26, H * 0.04, F.alu, 18)
    k.cyl(0, top + H * 0.03, 0, R * 0.13, H * 0.045, F.brass, 6, R * 0.02, true)
    k.aim(R * 0.2, top + H * 0.02, 0, [1, 0, 0], () => k.cyl(0, 0, 0, R * 0.09, R * 0.3, F.steel, 10))
    port(k, 0, top - H * 0.06, r * 0.75, [0, 0.45, 1], R * 0.1, R * 0.28)
    // Sump with suction and return ports.
    k.lathe([[bot - H * 0.02, 0], [bot - H * 0.02, R * 0.36], [bot + H * 0.04, R * 0.46]], F.alu, 20)
    k.bolts(8, R * 0.3, bot - H * 0.02, R * 0.04, F.steel, true)
    port(k, 0, bot - H * 0.005, 0, [0, -1, 0], R * 0.19, H * 0.075)
    port(k, r * 0.62, bot + dh * 0.45, 0, [1, -0.55, 0], R * 0.14, R * 0.36)
    port(k, -r * 0.5, bot + dh * 0.4, r * 0.4, [-0.8, -0.6, 0.6], R * 0.1, R * 0.28)
    // Level gauge with sight tube, and the quantity transmitter.
    gauge(k, r * 0.94, H * 0.09, 0, [1, 0, 0], R * 0.2)
    k.box(r * 0.96, -H * 0.11, 0, R * 0.14, H * 0.2, R * 0.2, F.aluDark)
    k.box(r * 1.04, -H * 0.11, 0, R * 0.04, H * 0.16, R * 0.08, F.lens, 0)
    k.cyl(-r * 0.45, top - H * 0.06, 0, R * 0.16, H * 0.06, F.aluDark, 14)
    connector(k, -r * 0.45, top, 0, [0, 1, 0], R * 0.1, H * 0.05)
  } },

  'hydraulic-reservoir-a320': { kind: 'axis', limit: 3400, build(k, W, H, D, circuit) {
    // SA29 pp.81/97 show domed ends, two circumferential bands and separate
    // gauge and transmitter faces. The structure behind the bands is out of view.
    const r = Math.min(W, D) * 0.45
    const top = H * 0.32, bottom = -H * 0.35, shoulder = H * 0.14
    k.startSection('tank')
    k.lathe([...domeUp(-shoulder, r, bottom), ...dome(shoulder, r, top)], F.alu, 28)
    k.startSection('bands')
    for (const y of [-shoulder * 0.90, shoulder * 0.90]) {
      band(k, y, r, H * 0.042, F.rubber, 0.04)
      band(k, y, r * 1.04, H * 0.026, F.steel, 0.035)
      k.box(r * 0.75, y, r * 0.75, r * 0.24, H * 0.036, r * 0.19, F.steel)
    }
    k.startSection('quantity')
    const faceOf = (side: number): Dir => [0.91, 0, 0.42 * side]
    const instrument = r * 0.25
    for (const side of [-1, 1]) {
      k.aim(r * 0.87, 0, r * 0.42 * side, faceOf(side), () =>
        flange(k, instrument * 0.36, instrument * 1.32, instrument * 0.68, 4))
    }
    // The blue quantity dial appears to the left in the source. Green and
    // yellow show the transmitter lead below the dial on the opposite side.
    const dial = circuit === 'blue' ? 1 : -1
    gauge(k, r * 0.92, 0, dial * r * 0.44, faceOf(dial), instrument)
    connector(k, r * 0.98, 0, -dial * r * 0.45, faceOf(-dial), instrument * 0.62, instrument * 0.8)
    if (dial < 0) {
      connector(k, r * 1.04, -instrument * 0.63, -r * 0.5, [0, -1, 0], instrument * 0.32, instrument * 0.61)
      k.rod([[r * 1.04, -instrument, -r * 0.5], [r * 1.1, -instrument * 1.45, -r * 0.55],
        [r * 1.08, -instrument * 1.8, -r * 0.75], [r * 0.83, -instrument * 2.2, -r * 0.95]], instrument * 0.088, F.black, 8)
    }
    k.startSection('upper')
    port(k, 0, top * 0.97, -r * 0.20, [0, 1, 0], r * 0.15, H * 0.14)
    k.startSection('lower')
    port(k, 0, bottom * 0.96, 0, [0, -1, 0], r * 0.21, H * 0.13)
    port(k, -r * 0.48, bottom * 0.84, r * 0.15, [-0.4, -1, 0], r * 0.10, H * 0.06)
  } },

  accumulator: { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.94, body = main(F.steelDark)
    const round = H < R * 2.6
    const top = H * 0.4, bot = -H * 0.41, dh = round ? (top - bot) / 2 : Math.min(r * 0.8, H * 0.22)
    const br = round ? Math.min(r, (top - bot) / 2) : r
    k.lathe([...domeUp(bot + dh, br, bot, 6), ...dome(top - dh, br, top, 6)], body, 30)
    if (round) {
      band(k, (top + bot) / 2, br, H * 0.05, F.steel, 0.04, 30)
      k.around(4, () => k.box(0, (top + bot) / 2, (br + R) / 2, R * 0.24, H * 0.06, R - br + R * 0.08, F.alu))
    }
    band(k, round ? H * 0.11 : 0, br * (round ? 0.965 : 1), H * 0.07, F.circuit, 0.04, 30)
    if (!round) for (const y of [-H * 0.2, H * 0.2]) {
      band(k, y, r, H * 0.04, F.alu, 0.06, 30)
      k.box(-r * 1.02, y, 0, R * 0.12, H * 0.06, R * 0.9, F.alu)
      k.box(0, y, r * 1.06, R * 0.24, H * 0.045, R * 0.12, F.steelDark)
    }
    // Gas end: charging valve with cap and a pressure gauge on a tee.
    k.cyl(0, top - H * 0.02, 0, R * 0.3, H * 0.05, F.steel, 6, R * 0.03, true)
    k.cyl(0, top + H * 0.03, 0, R * 0.15, H * 0.04, F.brass, 12)
    k.cyl(0, top + H * 0.06, 0, R * 0.1, H * 0.04, F.steel, 6, R * 0.01, true)
    k.aim(0, top + H * 0.045, 0, [1, 0, 0], () => k.cyl(0, 0, 0, R * 0.06, R * 0.34, F.steel, 8))
    gauge(k, R * 0.34, top + H * 0.045, 0, [0.5, 0, 0.9], R * 0.2)
    // Fluid end.
    k.cyl(0, bot - H * 0.015, 0, R * 0.32, H * 0.05, F.steel, 6, R * 0.03, true)
    port(k, 0, bot, 0, [0, -1, 0], R * 0.18, H * 0.09)
  } },

  'filter-manifold': { kind: 'front', build(k, W, H, D) {
    const body = main(F.castLight), n = Math.max(2, Math.min(4, Math.round(W / H * 1.6)))
    const bh = H * 0.5, y = H * 0.18
    k.box(0, y, 0, W * 0.94, bh, D * 0.76, body, Math.min(W, bh, D) * 0.08)
    k.box(0, y + bh * 0.42, 0, W * 0.98, bh * 0.16, D * 0.8, F.alu)
    // Machined pockets and ports on the front.
    for (let i = 0; i < n; i++) {
      const x = W * 0.92 * ((i + 0.5) / n - 0.5), r = Math.min((W / n) * 0.32, D * 0.3)
      // Filter bowl.
      k.lathe([[-H * 0.5, 0], [-H * 0.5, r * 0.36], [-H * 0.45, r * 0.36, F.steel], [-H * 0.45, r * 0.8], [-H * 0.42, r * 0.95], [y - bh * 0.5, r]], F.brass, 20, false, x)
      k.lathe([[-H * 0.13, r], [-H * 0.13, r * 1.12], [-H * 0.07, r * 1.12]], F.alu, 20, false, x)
      k.lathe([[-H * 0.32, r * 0.98], [-H * 0.32, r * 1.04], [-H * 0.27, r * 1.04], [-H * 0.27, r * 0.98]], F.circuit, 20, false, x)
      port(k, x, y - bh * 0.06, D * 0.37, [0, 0, 1], r * 0.42, D * 0.13)
      k.cyl(x, y + bh * 0.5, 0, r * 0.4, H * 0.045, F.alu, 6, r * 0.04, true)
      // Clogging indicator button.
      k.cyl(x, y + bh * 0.5, D * 0.24, r * 0.16, H * 0.07, F.brass, 12)
      for (const s of [-1, 1]) k.aim(x + s * r * 0.95, y + bh * 0.3, D * 0.38, [0, 0, 1], () => k.bolt(0, 0, 0, r * 0.12, F.steel))
    }
    port(k, W * 0.45, y, 0, [1, 0, 0], Math.min(bh, D) * 0.17, W * 0.07)
    port(k, -W * 0.45, y, 0, [-1, 0, 0], Math.min(bh, D) * 0.17, W * 0.07)
    // Pressure transducer and solenoid on the back.
    for (const s of [-1, 1]) connector(k, s * W * 0.24, y, -D * 0.37, [0, 0, -1], Math.min(W, H) * 0.06, D * 0.13)
    // Mounting lugs.
    for (const s of [-1, 1]) {
      k.box(s * W * 0.44, y + bh * 0.46, -D * 0.4, W * 0.12, bh * 0.12, D * 0.14, F.alu)
      k.bolt(s * W * 0.44, y + bh * 0.52, -D * 0.43, W * 0.022, F.steel)
    }
  } },

  'power-transfer-unit': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2
    // Two pump-motors back to back on one shaft housing.
    k.lathe([[-H * 0.08, R * 0.6], [-H * 0.06, R * 0.5], [H * 0.06, R * 0.5], [H * 0.08, R * 0.6]], F.castDark, 24)
    k.around(6, () => k.box(0, 0, R * 0.55, R * 0.08, H * 0.16, R * 0.16, F.castDark, 0))
    for (const s of [-1, 1]) k.turn('x', s < 0 ? 180 : 0, () => {
      flange(k, H * 0.1, R * 0.84, H * 0.045, 8, F.alu, true)
      k.lathe([[H * 0.12, R * 0.74], [H * 0.2, R * 0.76], [H * 0.27, R * 0.66], [H * 0.28, 0]], main(F.cast), 28)
      band(k, H * 0.18, R * 0.755, H * 0.035)
      k.around(5, () => k.box(0, H * 0.24, R * 0.66, R * 0.07, H * 0.1, R * 0.2, main(F.cast), 0), 20)
      k.box(0, H * 0.36, 0, R * 1.3, H * 0.17, R * 1.15, main(F.castLight), R * 0.12)
      flange(k, H * 0.28, R * 0.76, H * 0.025, 0, F.alu)
      port(k, R * 0.55, H * 0.36, R * 0.2, [1, 0, 0], R * 0.17, R * 0.44)
      port(k, R * 0.2, H * 0.36, R * 0.5, [0, 0, 1], R * 0.13, R * 0.4)
      k.cyl(0, H * 0.44, 0, R * 0.26, H * 0.06, F.alu, 12)
      k.cyl(0, H * 0.48, 0, R * 0.1, H * 0.02, F.brass, 6, 0, true)
    })
    connector(k, 0, 0, R * 0.5, [0.4, 0, 1], R * 0.13, R * 0.4)
    foot(k, -R * 0.92, 0, H * 0.2, R * 1.5, R * 0.12, F.alu)
    k.box(-R * 0.7, 0, 0, R * 0.4, H * 0.12, R * 0.9, F.castDark)
    k.rod([[-R * 0.4, -H * 0.36, R * 0.55], [-R * 0.4, -H * 0.36, R * 0.85], [-R * 0.4, H * 0.36, R * 0.85], [-R * 0.4, H * 0.36, R * 0.55]], R * 0.06, F.steel)
  } },
}

// ---------- Actuators and drives ----------

/** Cylinder barrel with gland nut, polished rod and eyes at both ends. `ox` shifts it sideways. */
function ram(k: SolidKit, H: number, R: number, ox = 0, rodShare = 0.3) {
  const yb = -H * 0.4, yg = H * (0.5 - rodShare) - R * 0.6, body = main(F.castLight), eyeR = Math.min(R * 0.82, H * 0.09)
  eye(k, ox, -H * 0.5 + eyeR, 0, eyeR, R * 0.7, F.alu)
  k.lathe([[-H * 0.5 + eyeR * 1.4, R * 0.5], [yb, R * 0.86]], F.alu, 20, false, ox)
  k.lathe([[yb, 0], [yb, R * 0.92], [yb + R * 0.16, R], [yb + R * 0.5, R], [yb + R * 0.55, R * 0.86, body], [yg - R * 0.75, R * 0.86], [yg - R * 0.7, R, F.alu], [yg - R * 0.1, R], [yg, R * 0.92], [yg, R * 0.6]], F.alu, 24, false, ox)
  k.lathe([[yg, R * 0.62], [yg + R * 0.3, R * 0.62], [yg + R * 0.36, R * 0.54], [yg + R * 0.36, 0]], F.bronze, 6, true, ox)
  k.lathe([[yg + R * 0.36, R * 0.36], [H * 0.5 - eyeR * 1.9, R * 0.36]], F.chrome, 18, false, ox)
  k.lathe([[H * 0.5 - eyeR * 2.5, R * 0.46], [H * 0.5 - eyeR * 1.5, R * 0.46], [H * 0.5 - eyeR * 1.4, R * 0.36]], F.steel, 6, true, ox)
  eye(k, ox, H * 0.5 - eyeR, 0, eyeR, R * 0.6)
  return { yb, yg }
}

const actuatorFamilies: Record<string, Family> = {
  'linear-actuator': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = Math.min(R * 0.8, H * 0.16)
    const { yb, yg } = ram(k, H, r)
    const span = yg - yb
    for (const y of [yb + span * 0.28, yb + span * 0.34]) band(k, y, r * 0.87, Math.min(H * 0.02, r * 0.3), F.steel, 0.03)
    band(k, (yb + yg) / 2, r * 0.86, Math.min(H * 0.07, r * 0.7))
    // Ports at both ends joined by a transfer pipe.
    for (const y of [yb + r * 0.35, yg - r * 0.4]) {
      k.box(r * 0.82, y, 0, r * 0.5, r * 0.6, r * 0.8, F.alu)
      port(k, r * 0.5, y, r * 0.5, [0.1, 0, 1], r * 0.2, R - r * 0.5)
    }
    k.rod([[r * 0.9, yb + r * 0.35, -r * 0.2], [R * 0.98 - r * 0.11, yb + r * 0.9, -r * 0.2], [R * 0.98 - r * 0.11, yg - r * 0.95, -r * 0.2], [r * 0.9, yg - r * 0.4, -r * 0.2]], r * 0.11, F.steel, 8)
    k.box(-r * 0.86, yb + span * 0.16, 0, r * 0.3, r * 0.5, r * 0.6, F.alu)
    connector(k, -r * 0.95, yb + span * 0.16, 0, [-1, 0, 0], r * 0.16, R - r * 0.95)
  } },

  'servo-actuator': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, stubby = H < R * 4
    const r = Math.min(R * 0.5, H * 0.16), ox = -W / 2 + r * 1.02
    const { yb, yg } = ram(k, H, r, ox, stubby ? 0.24 : 0.28)
    // Manifold block bolted along the barrel.
    const len = (yg - yb) * 0.86, mid = (yb + yg) / 2 - len * 0.02, bw = W - r * 2.3, bx = W / 2 - bw / 2 - W * 0.1
    k.box(bx, mid, 0, bw, len, D * 0.5, main(F.cast), Math.min(bw, D) * 0.07)
    k.box(bx - bw * 0.3, mid - len * 0.36, 0, bw * 0.7, len * 0.14, D * 0.6, F.alu)
    k.box(bx - bw * 0.3, mid + len * 0.36, 0, bw * 0.7, len * 0.14, D * 0.6, F.alu)
    for (const y of [-1, 1]) for (const z of [-1, 1]) k.aim(bx + bw * 0.5, mid + y * len * 0.36, z * D * 0.16, [1, 0, 0], () => k.bolt(0, 0, 0, D * 0.045, F.steel))
    // Electro-hydraulic servo valve: torque motor cap across two spool ends.
    k.aim(bx, mid + len * 0.16, D * 0.25, [0, 0, 1], () => {
      k.box(0, D * 0.05, 0, bw * 0.95, D * 0.1, len * 0.22, F.aluDark)
      k.box(0, D * 0.15, 0, bw * 0.6, D * 0.12, len * 0.17, F.anodised)
    })
    for (const s of [-1, 1]) k.aim(bx, mid - len * 0.1 + s * len * 0.12, D * 0.25, [0, 0, 1], () => {
      k.cyl(0, 0, 0, Math.min(bw * 0.3, len * 0.09), D * 0.12, F.alu, 16)
      k.cyl(0, D * 0.11, 0, Math.min(bw * 0.2, len * 0.06), D * 0.09, F.brass, 6, 0, true)
    })
    // Solenoid, connectors, ports.
    k.aim(bx, mid - len * 0.14, -D * 0.25, [0, 0, -1], () => k.cyl(0, 0, 0, Math.min(bw * 0.36, len * 0.12), D * 0.14, F.anodised, 16))
    connector(k, bx, mid + len * 0.16, -D * 0.25, [0, 0, -1], Math.min(bw * 0.2, len * 0.07), D * 0.2)
    connector(k, bx + bw * 0.5, mid + len * 0.12, 0, [1, 0, 0], Math.min(D * 0.1, len * 0.07), W * 0.1)
    for (const s of [-1, 1]) port(k, bx + s * bw * 0.22, mid - len * 0.5, 0, [0, -1, 0], Math.min(bw, D) * 0.13, H * 0.08)
    // Position sensor beside the rod.
    k.cyl(bx - bw * 0.1, mid + len * 0.5, 0, Math.min(bw * 0.2, r * 0.4), H * 0.06, F.steel, 14)
    band(k, (yb + yg) / 2 - len * 0.04, r * 0.87, Math.min(H * 0.06, r * 0.9), F.circuit, 0.06)
    k.at(ox, 0, 0, () => band(k, (yb + yg) / 2 + len * 0.22, r * 0.87, Math.min(H * 0.06, r * 0.8), F.circuit, 0.07))
  } },

  'rotary-actuator': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.84, n = 5, body = main(F.castLight)
    // Slices: fixed casings with feet, and turning arms between them.
    for (let i = 0; i < n; i++) {
      const w = (H * 0.84) / n, y = -H * 0.42 + (i + 0.5) * w, turning = i % 2 === 1
      const f = turning ? F.steelDark : body, b = w * 0.1
      k.lathe([[y - w / 2 + b * 0.3, i ? r * 0.8 : 0], [y - w / 2 + b * 0.3, r - b], [y - w / 2 + b, r], [y + w / 2 - b, r], [y + w / 2 - b * 0.3, r - b], [y + w / 2 - b * 0.3, i < n - 1 ? r * 0.8 : 0]], f, 26)
      if (!turning) k.around(6, () => k.aim(0, y, r * 0.99, [0, 0, 1], () => k.bolt(0, 0, 0, Math.min(w * 0.14, r * 0.06), F.steel, r * 0.03)), 22)
      // Lugs: feet on -X for the fixed slices, arms on +X for the turning ones.
      const s = turning ? 1 : -1
      k.turn('x', 90, () => k.prism([[s * r * 0.3, -r * 0.62], [s * (R * 0.82), -r * 0.2], [s * R * 0.98, -r * 0.16], [s * R * 0.98, r * 0.16], [s * (R * 0.82), r * 0.2], [s * r * 0.3, r * 0.62]], -w * 0.4, w * 0.4, f, w * 0.06), 0, y, 0)
      k.aim(s * R * 0.88, y - w * 0.46, 0, [0, 1, 0], () => k.pin(0, 0, 0, R * 0.07, w * 0.92, F.brass, 8))
    }
    band(k, 0, r, H * 0.07, F.circuit, 0.03, 30)
    for (const s of [-1, 1]) k.aim(0, 0, s * r * 0.9, [0, 0, s], () => k.cyl(0, 0, 0, R * 0.12, R - r * 0.9, F.brass, 6, R * 0.02, true))
    for (const s of [-1, 1]) k.turn('x', s < 0 ? 180 : 0, () => {
      flange(k, H * 0.43, r * 0.7, H * 0.03, 8)
      k.cyl(0, H * 0.43, 0, r * 0.36, H * 0.04, F.alu, 18)
      k.cyl(0, H * 0.45, 0, r * 0.18, H * 0.05, F.steel, 12, 0, true)
    })
  } },

  'ball-screw-actuator': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.3, nutY = -H * 0.2
    // Screw with a visible thread.
    k.lathe([[-H * 0.44, 0], [-H * 0.44, r * 0.86], [H * 0.2, r * 0.86]], F.steel, 16)
    const turns = Math.min(10, Math.max(6, Math.round((H * 0.62) / (r * 0.95))))
    const helix: Dir[] = []
    for (let i = 0; i <= turns * 6; i++) {
      const a = (i / 6) * Math.PI * 2
      helix.push([r * 0.86 * Math.sin(a), -H * 0.43 + (H * 0.6 * i) / (turns * 6), r * 0.86 * Math.cos(a)])
    }
    k.sweep(helixStations(helix), r * 0.24, F.chrome, 4)
    k.lathe([[-H * 0.5, 0], [-H * 0.5, r * 1.1], [-H * 0.49, r * 1.25], [-H * 0.45, r * 1.25], [-H * 0.44, r * 1.1], [-H * 0.44, 0]], F.steelDark, 18)
    // Ball nut in a gimbal ring with trunnions.
    k.lathe([[nutY - H * 0.07, 0], [nutY - H * 0.07, r * 1.5], [nutY - H * 0.06, r * 1.7], [nutY + H * 0.05, r * 1.7], [nutY + H * 0.07, r * 1.4], [nutY + H * 0.07, 0]], F.castLight, 24)
    flange(k, nutY, R * 0.74, H * 0.035, 6, F.alu)
    k.rod([[r * 1.6, nutY - H * 0.045, 0], [r * 2.0, nutY - H * 0.03, 0], [r * 2.0, nutY + H * 0.03, 0], [r * 1.6, nutY + H * 0.045, 0]], r * 0.16, F.steel, 6)
    for (const s of [-1, 1]) k.aim(0, nutY, s * R * 0.6, [0, 0, s], () => {
      k.cyl(0, 0, 0, R * 0.24, R * 0.2, F.steel, 12)
      k.cyl(0, R * 0.18, 0, R * 0.17, R * 0.2, F.brass, 12)
    })
    // Gearbox head with two motors and the upper attachment lug.
    const gy = H * 0.28
    k.lathe([[gy - H * 0.09, r], [gy - H * 0.09, R * 0.62], [gy - H * 0.07, R * 0.68], [gy + H * 0.05, R * 0.68], [gy + H * 0.08, R * 0.56], [gy + H * 0.08, 0]], main(F.castLight), 28)
    flange(k, gy - H * 0.02, R * 0.8, H * 0.025, 8, F.alu)
    band(k, gy + H * 0.03, R * 0.68, H * 0.028, F.circuit, 0.03, 28)
        for (const s of [-1, 1]) {
      k.pin(s * R * 0.66, gy - H * 0.14, 0, R * 0.24, H * 0.24, F.anodised, 14)
      k.cyl(s * R * 0.66, gy + H * 0.1, 0, R * 0.18, H * 0.02, F.alu, 10, 0)
      for (const y of [-0.1, 0.05]) k.lathe([[gy + H * y, R * 0.24], [gy + H * (y + 0.006), R * 0.265], [gy + H * (y + 0.012), R * 0.24]], F.black, 14, false, s * R * 0.66)
      port(k, s * R * 0.66, gy - H * 0.06, R * 0.2, [0, 0, 1], R * 0.09, R * 0.2)
      connector(k, s * R * 0.66, gy + H * 0.12, 0, [0, 1, 0], R * 0.1, H * 0.06)
    }
    k.cyl(0, gy + H * 0.07, 0, R * 0.3, H * 0.06, F.steel, 20)
    k.cyl(0, gy + H * 0.1, 0, R * 0.17, H * 0.12 - R * 0.4, F.steel, 14)
    eye(k, 0, H * 0.5 - R * 0.28, 0, R * 0.28, R * 0.4)
  } },

  'power-drive-unit': { kind: 'front', build(k, W, H, D) {
    // Gearbox in the middle, output shafts to both sides, two motors to the front.
    const r = Math.min(H, D) * 0.34, body = main(F.castLight)
    k.aim(0, 0, -D * 0.12, [1, 0, 0], () => {
      k.lathe([[-W * 0.17, 0], [-W * 0.17, r * 0.8], [-W * 0.14, r * 1.02], [W * 0.14, r * 1.02], [W * 0.17, r * 0.8], [W * 0.17, 0]], body, 28)
      flange(k, 0, r * 1.22, W * 0.04, 10, F.alu)
      k.around(6, () => k.box(0, W * 0.09, r * 1.02, r * 0.08, W * 0.14, r * 0.12, body, 0), 10)
      for (const s of [-1, 1]) k.turn('x', s < 0 ? 180 : 0, () => {
        k.lathe([[W * 0.16, r * 0.62], [W * 0.26, r * 0.42], [W * 0.28, r * 0.42], [W * 0.28, 0]], body, 24)
        k.around(5, () => k.box(0, W * 0.21, r * 0.46, r * 0.06, W * 0.1, r * 0.2, body, 0))
        flange(k, W * 0.29, r * 0.56, W * 0.025, 6)
        k.cyl(0, W * 0.3, 0, r * 0.2, W * 0.14, F.steel, 12, 0)
        k.lathe([[W * 0.42, r * 0.28], [W * 0.5, r * 0.28], [W * 0.5, 0]], F.steelDark, 10, true)
        band(k, W * 0.36, r * 0.2, W * 0.03, F.brass, 0.25, 10)
      })
    })
    for (const s of [-1, 1]) {
      const x = s * W * 0.15, mr = Math.min(W * 0.12, H * 0.22)
      k.aim(x, 0, 0, [0, 0, 1], () => {
        k.lathe([[0, mr * 1.1], [D * 0.06, mr * 1.1], [D * 0.06, mr, F.anodised], [D * 0.32, mr], [D * 0.36, mr * 0.84], [D * 0.36, 0]], F.alu, 22)
        k.lathe([[D * 0.135, mr], [D * 0.15, mr * 1.07], [D * 0.19, mr * 1.07], [D * 0.205, mr]], F.circuit, 22)
        k.cyl(0, D * 0.35, 0, mr * 0.5, D * 0.06, F.alu, 12)
      })
      connector(k, x, 0, D * 0.4, [0, 0, 1], mr * 0.3, D * 0.1)
      port(k, x, mr * 0.9, D * 0.24, [0, 1, 0], mr * 0.22, H * 0.5 - mr * 0.9)
      // Feet.
      k.box(s * W * 0.17, -H * 0.4, -D * 0.12, W * 0.1, H * 0.18, D * 0.44, body, 0)
      k.box(s * W * 0.17, -H * 0.47, -D * 0.12, W * 0.16, H * 0.06, D * 0.6, F.alu)
      for (const z of [-1, 1]) k.bolt(s * W * 0.17, -H * 0.44, -D * 0.12 + z * D * 0.25, W * 0.022, F.steel)
    }
    k.cyl(0, r * 0.9, -D * 0.2, r * 0.2, H * 0.5 - r * 0.9, F.brass, 6, r * 0.03, true)
    k.box(0, -r * 0.2, D * 0.1, W * 0.12, H * 0.4, D * 0.14, body)
  } },

  gearbox: { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, body = main(F.castLight)
    k.lathe([[-H * 0.34, 0], [-H * 0.34, R * 0.5], [-H * 0.3, R * 0.6], [-H * 0.06, R * 0.8], [H * 0.06, R * 0.8], [H * 0.3, R * 0.6], [H * 0.34, R * 0.5], [H * 0.34, 0]], body, 28)
    flange(k, 0, R * 0.96, H * 0.07, 12, F.alu)
    k.around(7, () => {
      for (const s of [-1, 1]) k.turn('x', -s * Math.atan2(R * 0.2, H * 0.24) * 180 / Math.PI, () => k.box(0, 0, 0, R * 0.08, H * 0.24, R * 0.12, body, 0), 0, s * H * 0.18, R * 0.7)
    })
    for (const s of [-1, 1]) k.turn('x', s < 0 ? 180 : 0, () => {
      flange(k, H * 0.35, R * 0.52, H * 0.04, 6)
      k.cyl(0, H * 0.36, 0, R * 0.3, H * 0.06, F.alu, 14)
      k.cyl(0, H * 0.4, 0, R * 0.17, H * 0.1, F.steel, 10, 0)
      k.around(8, () => k.box(0, H * 0.46, R * 0.17, R * 0.05, H * 0.07, R * 0.05, F.steelDark, 0))
    })
    band(k, H * 0.2, R * 0.69, H * 0.04, F.circuit, 0.06)
    k.aim(R * 0.6, H * 0.12, 0, [1, 0.3, 0], () => k.cyl(0, 0, 0, R * 0.14, R * 0.36, F.brass, 6, R * 0.02, true))
    gauge(k, 0, -H * 0.14, R * 0.7, [0, -0.3, 1], R * 0.15)
    k.box(-R * 0.75, 0, 0, R * 0.3, H * 0.42, R * 0.9, body)
    foot(k, -R * 0.94, 0, H * 0.5, R * 1.5, R * 0.1, F.alu)
  } },
}

/** Stations of a helix: its frame must follow the axis, so it is built point by point. */
function helixStations(points: Dir[]) {
  let s = 0
  return points.map((q, i) => {
    const p = new THREE.Vector3(...q)
    const a = new THREE.Vector3(...points[Math.max(0, i - 1)]), b = new THREE.Vector3(...points[Math.min(points.length - 1, i + 1)])
    const t = b.sub(a).normalize()
    // Outward: away from the chord between the two neighbours, square to the thread.
    const j = Math.min(points.length - 2, Math.max(1, i))
    const n = new THREE.Vector3(...points[j]).addScaledVector(new THREE.Vector3(...points[j - 1]).add(new THREE.Vector3(...points[j + 1])), -0.5)
    n.addScaledVector(t, -n.dot(t)).normalize()
    if (i) s += p.distanceTo(new THREE.Vector3(...points[i - 1]))
    return { p, t, n, b: new THREE.Vector3().crossVectors(t, n), s }
  })
}

// ---------- Electrical power, computers ----------

const electricalFamilies: Record<string, Family> = {
  generator: { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, body = main(F.castLight)
    // Drive end: spline and quick-attach ring.
    k.cyl(0, H * 0.4, 0, R * 0.2, H * 0.1, F.steel, 14)
    k.around(9, () => k.box(0, H * 0.455, R * 0.2, R * 0.05, H * 0.07, R * 0.05, F.steelDark, 0))
    k.lathe([[H * 0.28, R * 0.7], [H * 0.3, R * 0.92], [H * 0.34, R * 0.96], [H * 0.38, R * 0.92], [H * 0.4, R * 0.6], [H * 0.41, 0]], F.alu, 28)
    // Gear case, generator frame, end bell.
    k.lathe([[-H * 0.02, R * 0.8], [H * 0.06, R * 0.84], [H * 0.2, R * 0.82], [H * 0.29, R * 0.7]], body, 30)
    k.around(8, () => k.box(0, H * 0.15, R * 0.82, R * 0.06, H * 0.26, R * 0.1, body, 0), 18)
    flange(k, -H * 0.03, R * 0.92, H * 0.035, 10, F.alu, true)
    k.lathe([[-H * 0.36, R * 0.72], [-H * 0.04, R * 0.76]], main(F.cast), 30)
    for (let i = 0; i < 5; i++) {
      const y = -H * 0.33 + i * H * 0.054
      k.lathe([[y - H * 0.014, R * 0.73], [y + H * 0.006, R * 0.82], [y + H * 0.026, R * 0.73]], main(F.cast), 24)
    }
    k.lathe([[-H * 0.48, 0], [-H * 0.48, R * 0.42], [-H * 0.45, R * 0.58], [-H * 0.4, R * 0.72], [-H * 0.36, R * 0.74]], body, 28)
    band(k, H * 0.02, R * 0.84, H * 0.035, F.circuit, 0.05, 30)
    // Three-phase terminal block with studs and cover.
    k.box(R * 0.74, -H * 0.2, 0, R * 0.34, H * 0.24, R * 0.9, F.black)
    for (let i = -1; i <= 1; i++) {
      k.aim(R * 0.9, -H * 0.2, i * R * 0.28, [1, 0, 0], () => {
        k.bolt(0, 0, 0, R * 0.1, F.copper, R * 0.06)
        k.bolt(0, R * 0.06, 0, R * 0.06, F.brass, R * 0.04)
      })
      k.box(R * 0.9, -H * 0.2, i * R * 0.28 + R * 0.14, R * 0.12, H * 0.2, R * 0.03, F.black, 0)
    }
    // Oil ports, filter bowl, sight glass, sensor connector.
    port(k, R * 0.66, H * 0.2, R * 0.3, [1, 0, 0.5], R * 0.13, R * 0.34)
    port(k, R * 0.66, H * 0.2, -R * 0.3, [1, 0, -0.5], R * 0.13, R * 0.34)
    k.aim(-R * 0.55, H * 0.14, 0, [-1, 0, 0], () => k.lathe([[0, R * 0.26], [R * 0.3, R * 0.24], [R * 0.4, R * 0.16], [R * 0.4, 0]], F.aluDark, 18))
    k.aim(-R * 0.94, H * 0.14, 0, [-1, 0, 0], () => k.bolt(0, 0, 0, R * 0.08, F.steel))
    gauge(k, 0, H * 0.12, R * 0.78, [0, 0, 1], R * 0.16)
    connector(k, 0, -H * 0.2, R * 0.76, [0, 0, 1], R * 0.14, R * 0.2)
    k.aim(0, H * 0.08, -R * 0.8, [0, 0, -1], () => k.cyl(0, 0, 0, R * 0.12, R * 0.18, F.brass, 6, R * 0.02, true))
  } },

  'starter-generator': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, body = main(F.cast)
    k.cyl(0, H * 0.4, 0, R * 0.22, H * 0.1, F.steel, 14)
    k.around(9, () => k.box(0, H * 0.455, R * 0.22, R * 0.05, H * 0.07, R * 0.05, F.steelDark, 0))
    k.lathe([[H * 0.3, R * 0.66], [H * 0.33, R * 0.86], [H * 0.37, R * 0.86], [H * 0.39, R * 0.6], [H * 0.41, R * 0.34], [H * 0.41, 0]], F.alu, 30)
    k.bolts(8, R * 0.74, H * 0.38, R * 0.05, F.steel)
    k.lathe([[-H * 0.4, 0], [-H * 0.4, R * 0.6], [-H * 0.37, R * 0.7], [H * 0.28, R * 0.7], [H * 0.32, R * 0.62]], body, 30)
    // Finned stator frame between two end rings.
    for (let i = 0; i < 8; i++) {
      const y = -H * 0.235 + i * H * 0.056
      k.lathe([[y - H * 0.016, R * 0.7], [y + H * 0.006, R * 0.8], [y + H * 0.028, R * 0.7]], body, 24)
    }
    flange(k, -H * 0.28, R * 0.84, H * 0.03, 8, F.alu, true)
    flange(k, H * 0.25, R * 0.84, H * 0.03, 8, F.alu)
    band(k, H * 0.29, R * 0.72, H * 0.03, F.circuit, 0.06, 30)
    band(k, -H * 0.33, R * 0.7, H * 0.035, F.circuit, 0.05, 30)
    k.lathe([[-H * 0.5, 0], [-H * 0.5, R * 0.36], [-H * 0.48, R * 0.42], [-H * 0.4, R * 0.46]], F.aluDark, 24)
    k.around(6, () => k.box(0, -H * 0.44, R * 0.44, R * 0.06, H * 0.07, R * 0.06, F.hole, 0))
    // Two terminal blocks: main leads and exciter leads.
    for (const [a, n, dd] of [[0, 3, 0.95], [64, 3, 0.7]] as const) k.turn('y', a, () => {
      k.box(R * 0.8, H * 0.0, 0, R * 0.26, H * 0.2, R * dd, F.black)
      for (let i = 0; i < n; i++) for (const y of [-0.05, 0.05]) k.aim(R * 0.92, H * y, (i - 1) * R * dd * 0.32, [1, 0, 0], () => k.bolt(0, 0, 0, R * 0.065, F.copper, R * 0.07))
    })
    port(k, 0, H * 0.14, -R * 0.74, [0, 0, -1], R * 0.11, R * 0.24)
    port(k, 0, -H * 0.16, -R * 0.74, [0, 0, -1], R * 0.11, R * 0.24)
    connector(k, -R * 0.76, H * 0.06, 0, [-1, 0, 0], R * 0.13, R * 0.22)
    k.box(-R * 0.76, -H * 0.12, 0, R * 0.2, H * 0.12, R * 0.4, F.alu)
  } },

  battery: { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H, D), body = main(F.greyDark)
    k.box(0, -H * 0.1, -D * 0.02, W * 0.94, H * 0.72, D * 0.86, body, b * 0.05)
    k.box(0, H * 0.33, -D * 0.02, W * 0.98, H * 0.14, D * 0.9, F.grey, b * 0.04)
    k.box(0, H * 0.43, -D * 0.02, W * 0.86, H * 0.08, D * 0.78, F.grey, b * 0.03)
    for (const x of [-0.25, 0, 0.25]) k.box(W * x, H * 0.475, -D * 0.02, W * 0.05, H * 0.03, D * 0.7, F.greyDark, b * 0.01)
    // Circuit stripe, lid latches, ribs.
    k.box(0, H * 0.2, -D * 0.02, W * 0.955, H * 0.07, D * 0.875, F.circuit, b * 0.015)
    for (const s of [-1, 1]) {
      k.box(s * W * 0.32, H * 0.28, D * 0.43, W * 0.08, H * 0.16, D * 0.04, F.steel)
      k.box(s * W * 0.32, H * 0.32, D * 0.455, W * 0.06, H * 0.05, D * 0.03, F.steelDark)
      for (const z of [-0.26, 0, 0.22]) k.box(s * W * 0.475, -H * 0.12, D * z, W * 0.025, H * 0.6, D * 0.08, body, b * 0.01)
      // Folding handles on the ends.
      k.box(s * W * 0.485, H * 0.1, 0, W * 0.02, H * 0.1, D * 0.36, F.steel)
      k.rod([[s * W * 0.49, H * 0.1, -D * 0.15], [s * W * 0.495, -H * 0.04, -D * 0.15], [s * W * 0.495, -H * 0.04, D * 0.15], [s * W * 0.49, H * 0.1, D * 0.15]], b * 0.02, F.steel, 6)
    }
    // Main quick-release connector with its turning handle.
    k.box(0, 0, D * 0.42, W * 0.36, H * 0.26, D * 0.06, F.black)
    k.aim(0, 0, D * 0.44, [0, 0, 1], () => {
      k.cyl(0, 0, 0, Math.min(W * 0.12, H * 0.12), D * 0.05, F.anodised, 18)
      k.box(0, D * 0.05, 0, W * 0.26, D * 0.025, H * 0.06, F.orange)
    })
    connector(k, W * 0.34, -H * 0.12, D * 0.41, [0, 0, 1], b * 0.07, D * 0.09)
    // Vent elbows.
    for (const s of [-1, 1]) k.rod([[s * W * 0.38, -H * 0.3, D * 0.4], [s * W * 0.38, -H * 0.3, D * 0.47], [s * W * 0.38, -H * 0.42, D * 0.47]], b * 0.035, F.aluDark, 8)
    k.box(0, -H * 0.475, -D * 0.02, W * 0.98, H * 0.05, D * 0.8, F.steelDark)
  } },

  'transformer-rectifier': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H, D), body = main(F.greyLight)
    k.box(0, H * 0.03, -D * 0.04, W * 0.76, H * 0.86, D * 0.84, body, b * 0.04)
    // Heat sink fins on both sides.
    const n = 11
    for (const s of [-1, 1]) for (let i = 0; i < n; i++)
      k.box(s * W * 0.42, H * 0.03 + H * 0.78 * ((i + 0.5) / n - 0.5), -D * 0.04, W * 0.12, (H * 0.78 / n) * 0.42, D * 0.74, F.aluDark, 0)
    // Front: cooling fan behind a grille, terminals, connector, circuit strip.
    const r = Math.min(W * 0.25, H * 0.26)
    k.aim(0, H * 0.14, D * 0.36, [0, 0, 1], () => {
      k.lathe([[0, r * 1.14], [D * 0.06, r * 1.14], [D * 0.08, r * 1.06], [D * 0.08, r * 0.96], [D * 0.02, r * 0.94, F.hole], [D * 0.02, 0]], F.alu, 28)
      k.around(7, () => k.turn('z', 38, () => k.box(0, 0, 0, r * 0.3, D * 0.008, r * 0.56, F.black, 0), 0, D * 0.04, r * 0.58))
      k.cyl(0, D * 0.02, 0, r * 0.28, D * 0.05, F.black, 18)
      for (const q of [0.36, 0.62, 0.88]) k.lathe([[D * 0.085, r * q - r * 0.02], [D * 0.1, r * q], [D * 0.085, r * q + r * 0.02]], F.steel, 28)
      k.around(4, () => k.box(0, D * 0.088, r * 0.55, r * 0.05, D * 0.014, r * 0.95, F.steel, 0), 45)
    })
    k.box(0, H * 0.43, D * 0.385, W * 0.7, H * 0.05, D * 0.02, F.circuit, b * 0.01)
    k.box(0, -H * 0.27, D * 0.4, W * 0.62, H * 0.2, D * 0.08, F.black)
    for (let i = 0; i < 5; i++) k.aim(W * 0.12 * (i - 2), -H * 0.27, D * 0.44, [0, 0, 1], () => {
      k.cyl(0, 0, 0, b * 0.03, D * 0.06, F.brass, 10)
      k.bolt(0, D * 0.01, 0, b * 0.045, F.copper)
    })
    for (const s of [-1, 1]) {
      handle(k, s * W * 0.33, -H * 0.1, s * W * 0.33, H * 0.28, D * 0.38, D * 0.1, b * 0.025)
      connector(k, s * W * 0.2, -H * 0.1 - H * 0.02, D * 0.375, [0, 0, 1], b * 0.055, D * 0.1)
      k.box(s * W * 0.4, -H * 0.46, -D * 0.04, W * 0.2, H * 0.08, D * 0.84, F.aluDark)
      for (const z of [-0.36, 0.3]) k.bolt(s * W * 0.46, -H * 0.42, D * z, b * 0.03, F.steel)
    }
    k.box(0, H * 0.48, -D * 0.04, W * 0.6, H * 0.04, D * 0.6, body)
    for (let i = 0; i < 7; i++) k.box(W * 0.075 * (i - 3), H * 0.492, -D * 0.04, W * 0.03, H * 0.02, D * 0.5, F.hole, 0)
  } },

  'power-panel': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H, D), body = main(F.greyLight)
    k.box(0, 0, -D * 0.06, W, H, D * 0.86, body, b * 0.035)
    k.box(0, 0, D * 0.385, W * 0.95, H * 0.96, D * 0.05, F.greyDark, b * 0.02)
    k.box(0, H * 0.45, D * 0.415, W * 0.88, H * 0.025, D * 0.02, F.circuit, b * 0.005)
    // Contactor bay above, breaker rows below.
    const cols = Math.max(3, Math.min(6, Math.round(W / (H * 0.22)))), cw = (W * 0.86) / cols
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * cw
      k.box(x, H * 0.29, D * 0.43, cw * 0.78, H * 0.2, D * 0.1, F.anodised, 0)
      k.box(x, H * 0.29, D * 0.485, cw * 0.5, H * 0.1, D * 0.03, F.black, 0)
      for (const s of [-1, 1]) k.aim(x, H * 0.29 + s * H * 0.076, D * 0.48, [0, 0, 1], () => k.bolt(0, 0, 0, Math.min(cw, H) * 0.07, F.copper, D * 0.02))
    }
    k.box(0, H * 0.165, D * 0.42, W * 0.86, H * 0.018, D * 0.03, F.copper, 0)
    const rows = 4, n = Math.max(6, Math.min(12, Math.round((W / H) * 14)))
    for (let j = 0; j < rows; j++) {
      const y = H * (0.07 - j * 0.12)
      k.box(0, y - H * 0.045, D * 0.415, W * 0.86, H * 0.012, D * 0.02, F.greyLight, 0)
      for (let i = 0; i < n; i++) k.aim(W * 0.84 * ((i + 0.5) / n - 0.5), y, D * 0.41, [0, 0, 1], () => {
        const r = Math.min((W * 0.84 / n) * 0.34, H * 0.034)
        k.lathe([[0, r], [D * 0.015, r * 0.6, F.black], [D * 0.06, r * 0.5], [D * 0.06, 0]], F.steelDark, 6)
      })
    }
    for (const s of [-1, 1]) {
      for (const y of [-0.47, 0.47]) k.aim(s * W * 0.46, H * y, D * 0.41, [0, 0, 1], () => k.bolt(0, 0, 0, b * 0.018, F.steel))
      connector(k, s * W * 0.25, -H * 0.43, D * 0.4, [0, 0, 1], b * 0.04, D * 0.1)
    }
    for (let i = 0; i < 3; i++) connector(k, W * 0.25 * (i - 1), H * 0.3, -D * 0.49, [0, 0, -1], b * 0.045, D * 0.01)
  } },

  computer: { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H, D), body = main(F.greyDark)
    k.box(0, 0, -D * 0.02, W * 0.96, H * 0.94, D * 0.86, body, b * 0.04)
    // Cooling slots on the top and the sides.
    for (let i = 0; i < 9; i++) {
      const z = -D * 0.36 + i * D * 0.085
      k.box(0, H * 0.468, z, W * 0.62, H * 0.012, D * 0.03, F.hole, 0)
      if (i % 2) for (const s of [-1, 1]) k.box(s * W * 0.478, H * 0.1, z, W * 0.012, H * 0.5, D * 0.03, F.hole, 0)
    }
    for (const s of [-1, 1]) k.box(s * W * 0.478, -H * 0.36, -D * 0.02, W * 0.02, H * 0.03, D * 0.84, F.alu, 0)
    // Front panel, circuit strip, handle, test lamp, hold-down hooks.
    k.box(0, 0, D * 0.425, W, H * 0.98, D * 0.04, F.grey, b * 0.03)
    k.box(0, H * 0.4, D * 0.448, W * 0.86, H * 0.07, D * 0.012, F.circuit, b * 0.01)
    k.box(0, H * 0.1, D * 0.448, W * 0.62, H * 0.3, D * 0.012, F.greyDark, b * 0.012)
    for (const x of [-0.18, 0, 0.18]) k.aim(W * x, H * 0.1, D * 0.452, [0, 0, 1], () => {
      k.lathe([[0, b * 0.045], [D * 0.012, b * 0.04], [D * 0.012, 0]], F.steel, 12)
    })
    handle(k, -W * 0.28, -H * 0.2, W * 0.28, -H * 0.2, D * 0.44, D * 0.055, b * 0.03)
    for (const s of [-1, 1]) {
      k.box(s * W * 0.3, -H * 0.42, D * 0.45, W * 0.14, H * 0.1, D * 0.05, F.alu)
      k.aim(s * W * 0.3, -H * 0.42, D * 0.465, [0, 0, 1], () => k.cyl(0, 0, 0, b * 0.055, D * 0.035, F.steel, 10, b * 0.01, true))
      for (const y of [-1, 1]) k.aim(s * W * 0.45, H * 0.45 * y, D * 0.44, [0, 0, 1], () => k.bolt(0, 0, 0, b * 0.02, F.steelDark))
    }
    // Rear connector shell with its keying posts.
    k.box(0, 0, -D * 0.455, W * 0.7, H * 0.8, D * 0.04, F.alu, b * 0.02)
    k.box(0, 0, -D * 0.48, W * 0.56, H * 0.66, D * 0.04, F.anodised, b * 0.02)
    for (const y of [-0.2, 0.02, 0.24]) k.box(0, H * y, -D * 0.498, W * 0.42, H * 0.16, D * 0.01, F.olive, 0)
  } },

  'equipment-rack': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H, D), post = b * 0.05, rows = Math.max(2, Math.min(4, Math.round(H / (W * 0.42))))
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * (W - post) / 2, 0, z * (D - post) / 2, post, H, post, F.alu, post * 0.15)
    k.box(0, H * 0.5 - post * 0.5, 0, W, post, D, F.alu, post * 0.15)
    const pitch = (H - post * 2) / rows
    for (let j = 0; j < rows; j++) {
      const y = -H / 2 + post + j * pitch
      k.box(0, y, 0, W * 0.98, post * 0.8, D * 0.96, F.aluDark, post * 0.12)
      k.box(0, y + post * 0.7, D * 0.46, W * 0.92, post * 0.6, post * 0.5, F.circuit, post * 0.08)
      const widths = j % 2 ? [0.3, 0.2, 0.2, 0.26] : [0.22, 0.22, 0.3, 0.22]
      let x = -W * 0.46
      widths.forEach((share, i) => {
        const w = share * W * 0.92, h = pitch * (0.68 + 0.08 * ((i + j) % 2)), cx = x + w / 2
        k.box(cx, y + post + h / 2, -D * 0.04, w * 0.9, h, D * 0.74, i % 2 ? main(F.greyDark) : main(F.grey), 0)
        k.box(cx, y + post + h / 2, D * 0.34, w * 0.94, h * 0.98, D * 0.03, F.greyLight, w * 0.03)
        k.box(cx, y + post + h * 0.45, D * 0.4, w * 0.56, post * 0.4, post * 0.4, F.steel, 0)
        for (const s of [-1, 1]) k.box(cx + s * w * 0.26, y + post + h * 0.45, D * 0.375, post * 0.4, post * 0.4, D * 0.05, F.steel, 0)
        k.box(cx, y + post + h * 0.82, D * 0.357, w * 0.6, h * 0.1, D * 0.01, F.greyDark, 0)
        for (const s of [-1, 1]) k.aim(cx + s * w * 0.3, y + post * 1.6, D * 0.36, [0, 0, 1], () => k.bolt(0, 0, 0, post * 0.4, F.steel, D * 0.05))
        x += w + W * 0.02 * 0.6
      })
    }
    // Wiring trunks behind.
    for (const x of [-0.3, 0.3]) k.rod([[W * x, -H * 0.48, -D * 0.46], [W * x, H * 0.48, -D * 0.46]], b * 0.04, F.strap, 8)
    k.box(0, H * 0.1, -D * 0.48, W * 0.7, post * 0.4, post * 0.4, F.alu, 0)
  } },

  'external-power-receptacle': { kind: 'front', face: 'thin', build(k, W, H, D) {
    const b = Math.min(W, H)
    // Mounting plate, oval shell with four large and two small contact pins.
    k.prism(roundRect(W, H, b * 0.12, 4), -D * 0.1, D * 0.06, main(F.alu), D * 0.03)
    for (const x of [-1, 1]) for (const y of [-1, 1]) k.aim(x * W * 0.42, y * H * 0.4, D * 0.06, [0, 0, 1], () => k.bolt(0, 0, 0, b * 0.035, F.steel))
    k.prism(roundRect(W * 0.8, H * 0.7, H * 0.34, 6), D * 0.02, D * 0.12, F.circuit, D * 0.02)
    k.prism(roundRect(W * 0.74, H * 0.62, H * 0.3, 6), D * 0.02, D * 0.3, F.black, D * 0.05)
    k.prism(roundRect(W * 0.66, H * 0.52, H * 0.25, 6), D * 0.25, D * 0.306, F.rubber, 0.001)
    const r = Math.min(W * 0.055, H * 0.1)
    const pins: [number, number, number][] = [[-0.23, 0.07, 1], [-0.08, 0.07, 1], [0.08, 0.07, 1], [0.23, 0.07, 1], [-0.07, -0.16, 0.6], [0.07, -0.16, 0.6]]
    for (const [x, y, s] of pins) k.aim(W * x, H * y, D * 0.3, [0, 0, 1], () => {
      k.lathe([[0, r * s * 1.35], [D * 0.03, r * s * 1.3], [D * 0.03, r * s, F.brass], [D * 0.15 * s + D * 0.02, r * s], [D * 0.19 * s + D * 0.02, r * s * 0.7], [D * 0.19 * s + D * 0.02, 0]], F.anodised, 14)
    })
    // Body and cables behind.
    k.prism(roundRect(W * 0.7, H * 0.58, H * 0.28, 6), -D * 0.36, -D * 0.1, F.anodised, D * 0.03)
    for (const x of [-0.22, -0.07, 0.08, 0.23]) k.aim(W * x, 0, -D * 0.36, [0, 0, -1], () => k.cyl(0, 0, 0, r * 1.1, D * 0.14, F.strap, 10))
  } },
}

// ---------- Fuel, valves ----------

/** Straight valve body with two pipe flanges along Y: `r` is the bore radius at the ends. */
function valveBody(k: SolidKit, H: number, r: number, body: Finish, bulge = 1.25, clamps = false) {
  for (const s of [-1, 1]) k.turn('x', s < 0 ? 180 : 0, () =>
    k.lathe([[H * 0.5, r * 0.86, F.steelDark], [H * 0.5 - r * 0.3, r * 0.8, F.hole], [H * 0.5 - r * 0.32, 0]], F.steelDark, 20))
  const e = Math.min(H * 0.06, r * 0.22)
  k.lathe([[-H * 0.5, r * 0.84], [-H * 0.5, r * 1.2], [-H * 0.5 + e, r * 1.24], [-H * 0.5 + e * 1.4, r], [-H * 0.28, r * 1.02, body], [-H * 0.14, r * bulge], [H * 0.14, r * bulge], [H * 0.28, r * 1.02], [H * 0.5 - e * 1.4, r, F.alu], [H * 0.5 - e, r * 1.24], [H * 0.5, r * 1.2], [H * 0.5, r * 0.84]], F.alu, 26)
  for (const s of [-1, 1]) {
    if (clamps) vBand(k, s * (H * 0.5 - e * 1.1), r * 1.16, e * 2, F.steel, 22)
    else k.bolts(8, r * 1.12, s * (H * 0.5 - e * 1.1), r * 0.07, F.steel, s > 0)
  }
}

const valveFamilies: Record<string, Family> = {
  'fuel-boost-canister-a320': { kind: 'axis', build(k, W, H, D) {
    // SA28 pp.35/71. A low side inlet feeds the cartridge inside the
    // canister. The upper outlet carries the discharge check valve.
    const r = Math.min(W, D) * 0.37
    k.lathe([[-H * 0.44, r * 0.73], [-H * 0.34, r], [H * 0.32, r],
      [H * 0.41, r * 0.78], [H * 0.41, 0]], F.castLight, 28)
    flange(k, -H * 0.37, r * 1.22, H * 0.06, 8, F.alu, true)
    band(k, H * 0.16, r, H * 0.06, F.steel)
    k.aim(r * 0.9, -H * 0.16, 0, [1, 0, 0], () => {
      flange(k, r * 0.17, r * 0.56, r * 0.15, 4)
      k.lathe([[r * 0.18, r * 0.44], [r * 0.49, r * 0.44], [r * 0.61, r * 0.36],
        [r * 0.62, 0]], F.steel, 18)
      k.around(8, () => k.box(0, r * 0.39, r * 0.445, r * 0.035, r * 0.30, r * 0.034, F.black, 0))
    })
    port(k, -r * 0.88, H * 0.14, 0, [-1, 0, 0], r * 0.27, r * 0.60)
    connector(k, 0, -H * 0.42, 0, [0, -1, 0], r * 0.18, H * 0.13)
  } },

  'fuel-pump': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2
    // Motor canister, mounting flange, pump volute and inlet screen.
    k.lathe([[-H * 0.48, 0], [-H * 0.48, R * 0.5], [-H * 0.46, R * 0.58], [-H * 0.06, R * 0.6]], main(F.aluDark), 26)
    for (let i = 0; i < 5; i++) k.lathe([[-H * 0.425 + i * H * 0.06, R * 0.58], [-H * 0.41 + i * H * 0.06, R * 0.66], [-H * 0.395 + i * H * 0.06, R * 0.58]], main(F.aluDark), 22)
    k.cyl(0, -H * 0.5, 0, R * 0.3, H * 0.03, F.steel, 6, 0, true)
    flange(k, -H * 0.04, R * 0.96, H * 0.06, 10, F.alu)
    band(k, H * 0.04, R * 0.68, H * 0.05, F.circuit, 0.06, 26)
    k.lathe([[-H * 0.01, R * 0.66], [H * 0.1, R * 0.68], [H * 0.2, R * 0.76], [H * 0.25, R * 0.76], [H * 0.29, R * 0.62], [H * 0.29, 0]], main(F.castLight), 26)
    // Wire screen around the inlet.
    k.lathe([[H * 0.28, R * 0.56], [H * 0.45, R * 0.56], [H * 0.45, 0]], F.hole, 24)
    k.around(16, () => k.box(0, H * 0.365, R * 0.57, R * 0.04, H * 0.17, R * 0.04, F.steel, 0))
    for (const y of [0.31, 0.36, 0.41]) k.lathe([[H * y, R * 0.6], [H * (y + 0.014), R * 0.6]], F.steel, 20)
    k.lathe([[H * 0.45, R * 0.64], [H * 0.485, R * 0.64], [H * 0.5, R * 0.56], [H * 0.5, 0]], F.alu, 24)
    // Discharge elbow with a union in the circuit colour, and the sealed cable gland.
    k.rod([[0, H * 0.2, R * 0.4], [0, H * 0.2, R * 0.84], [0, H * 0.06, R * 0.84]], R * 0.17, F.castLight, 12, R * 0.3)
    port(k, 0, H * 0.22, R * 0.68, [0, 0.15, 1], R * 0.17, R * 0.32)
    connector(k, R * 0.6, -H * 0.2, 0, [1, 0, 0], R * 0.17, R * 0.4)
    k.box(-R * 0.6, -H * 0.2, 0, R * 0.18, H * 0.2, R * 0.4, F.alu)
  } },

  'butterfly-valve': { kind: 'axis', face: '+x', build(k, W, H, D) {
    const r = Math.min(D * 0.32, W * 0.26), ox = -W / 2 + r * 1.36
    k.at(ox, 0, 0, () => {
      valveBody(k, H * 0.92, r, main(F.steel), 1.1, true)
      band(k, -H * 0.2, r * 1.04, H * 0.06)
      // Shaft bosses.
      for (const s of [-1, 1]) k.aim(s * r, 0, 0, [s, 0, 0], () => k.cyl(0, 0, 0, r * 0.3, r * 0.28, F.steelDark, 16))
    })
    // Diaphragm actuator beside the duct: two dished halves with a bolted rim.
    const ax = W / 2 - (W - r * 2.6) * 0.5 - W * 0.01, ar = Math.min(D * 0.46, H * 0.36)
    const ah = Math.max(W - r * 2.9, W * 0.2)
    k.aim(ax, 0, 0, [1, 0, 0], () => {
      k.lathe([[-ah * 0.42, 0], [-ah * 0.42, ar * 0.4], [-ah * 0.2, ar * 0.74], [-ah * 0.08, ar * 0.84]], main(F.castLight), 26)
      flange(k, 0, ar, ah * 0.16, 14, F.alu)
      k.lathe([[ah * 0.08, ar * 0.84], [ah * 0.2, ar * 0.74], [ah * 0.36, ar * 0.42], [ah * 0.42, 0]], main(F.castLight), 26)
      k.cyl(0, ah * 0.38, 0, ar * 0.16, ah * 0.12, F.brass, 6, ar * 0.02, true)
    })
    k.aim(ox + r * 1.2, 0, 0, [1, 0, 0], () => k.cyl(0, 0, 0, r * 0.24, W * 0.14, F.steel, 14))
    // Linkage arm, solenoid and sense pipe.
    k.box(ox + r * 1.4, H * 0.08, 0, W * 0.05, H * 0.2, D * 0.1, F.steelDark)
    k.aim(ax - ah * 0.1, -H * 0.16, D * 0.22, [0, 0, 1], () => k.cyl(0, 0, 0, H * 0.075, D * 0.18, F.anodised, 16))
    connector(k, ax - ah * 0.1, -H * 0.16, D * 0.4, [0, 0, 1], H * 0.05, D * 0.1)
    k.rod([[ox, -H * 0.3, r * 0.9], [ox, -H * 0.3, r * 1.5], [ax - ah * 0.1, -H * 0.3, r * 1.5], [ax - ah * 0.1, -H * 0.16, D * 0.3]], r * 0.07, F.steel, 6)
  } },

  'motor-valve': { kind: 'axis', face: '+x', build(k, W, H, D) {
    const r = Math.min(D * 0.36, W * 0.24), ox = -W / 2 + r * 1.3
    k.at(ox, 0, 0, () => {
      valveBody(k, H * 0.96, r, main(F.castLight), 1.22)
      band(k, -H * 0.26, r * 1.02, H * 0.06)
      band(k, H * 0.26, r * 1.02, H * 0.06)
      k.aim(r * 0.9, 0, 0, [1, 0, 0], () => k.lathe([[0, r * 0.8], [r * 0.3, r * 0.62], [r * 0.5, r * 0.62], [r * 0.5, 0]], main(F.castLight), 20))
    })
    for (const z of [-1, 1]) k.aim(ox, 0, z * r * 1.1, [0, 0, z], () => {
      k.cyl(0, 0, 0, r * 0.36, (D * 0.5 - r * 1.1) * 0.7, F.alu, 16)
      k.cyl(0, 0, 0, r * 0.2, D * 0.5 - r * 1.1, F.steel, 6, 0, true)
    })
    // Electric actuator on top: gear housing, motor, two connectors, position lever.
    const x0 = ox + r * 1.4, aw = W / 2 - x0
    k.box(x0 + aw * 0.1, 0, 0, aw * 0.16, H * 0.42, D * 0.66, F.alu)
    for (const y of [-1, 1]) for (const z of [-1, 1]) k.aim(x0 + aw * 0.18, y * H * 0.16, z * D * 0.26, [1, 0, 0], () => k.bolt(0, 0, 0, D * 0.04, F.steel))
    k.box(x0 + aw * 0.52, -H * 0.03, 0, aw * 0.7, H * 0.36, D * 0.62, F.anodised, aw * 0.05)
    k.aim(x0 + aw * 0.5, H * 0.14, 0, [0, 1, 0], () => k.lathe([[0, D * 0.22], [H * 0.2, D * 0.22], [H * 0.23, D * 0.16], [H * 0.23, 0]], F.anodised, 20))
    for (const z of [-1, 1]) connector(k, x0 + aw * 0.55, -H * 0.21, z * D * 0.16, [0, -1, 0], Math.min(D, aw) * 0.1, H * 0.2)
    k.aim(x0 + aw * 0.3, 0, D * 0.31, [0, 0, 1], () => {
      k.cyl(0, 0, 0, D * 0.07, D * 0.1, F.steel, 12)
      k.box(0, D * 0.12, H * 0.07, D * 0.09, D * 0.04, H * 0.2, F.red)
    })
    k.box(x0 + aw * 0.9, -H * 0.03, 0, aw * 0.14, H * 0.28, D * 0.5, F.aluDark)
  } },

  'pressure-valve': { kind: 'axis', face: '+x', build(k, W, H, D) {
    const r = Math.min(D * 0.36, W * 0.2), ox = -W / 2 + r * 1.3
    k.at(ox, 0, 0, () => {
      valveBody(k, H * 0.96, r, main(F.castLight), 1.3)
      band(k, -H * 0.28, r * 1.02, H * 0.06)
      band(k, H * 0.28, r * 1.02, H * 0.06)
    })
    // Spring bonnet with adjusting screw and lock nut.
    const x0 = ox + r * 1.1, aw = W / 2 - x0
    k.aim(x0, 0, 0, [1, 0, 0], () => {
      const q = Math.min(D * 0.4, H * 0.28)
      k.lathe([[0, q * 0.8], [aw * 0.1, q], [aw * 0.2, q], [aw * 0.22, q * 0.72, main(F.castLight)], [aw * 0.6, q * 0.66], [aw * 0.72, q * 0.4], [aw * 0.74, 0]], F.alu, 24)
      k.bolts(8, q * 0.86, aw * 0.2, q * 0.1, F.steel)
      k.around(8, () => k.box(0, aw * 0.42, q * 0.68, q * 0.07, aw * 0.34, q * 0.1, main(F.castLight), 0))
      k.cyl(0, aw * 0.7, 0, q * 0.34, aw * 0.1, F.steel, 6, 0, true)
      k.cyl(0, aw * 0.78, 0, q * 0.16, aw * 0.22, F.brass, 12)
    })
    k.rod([[ox, H * 0.3, r], [ox, H * 0.3, D * 0.44], [x0 + aw * 0.15, H * 0.3, D * 0.44], [x0 + aw * 0.15, H * 0.14, D * 0.3]], r * 0.1, F.steel, 6)
    port(k, ox, -H * 0.02, -r * 1.2, [0, 0, -1], r * 0.26, D * 0.5 - r * 1.2)
  } },

  'non-return-valve': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.72
    valveBody(k, H * 0.98, r, main(F.castLight), 1.2)
    k.bolts(12, r * 1.06, H * 0.0, r * 0.001 + 1e-5, F.steel)
    flange(k, 0, r * 1.34, H * 0.06, 12, F.alu)
    band(k, -H * 0.24, r * 1.06, H * 0.07)
    // Flap hinge bosses and stop.
    for (const s of [-1, 1]) k.aim(r * 0.55, H * 0.12, s * r * 0.9, [0, 0, s], () => k.cyl(0, 0, 0, r * 0.2, r * 0.4, F.brass, 6, r * 0.03, true))
    k.aim(r * 1.0, H * 0.16, 0, [1, 0, 0], () => k.cyl(0, 0, 0, r * 0.17, r * 0.34, F.steel, 6, r * 0.02, true))
    // Cast ribs along the body.
    k.around(6, () => k.box(0, H * 0.13, r * 1.12, r * 0.1, H * 0.18, r * 0.16, main(F.castLight), r * 0.02), 30)
  } },

  'outflow-valve': { kind: 'skin', face: 'thin', build(k, W, H, D) {
    // Frame in the skin with two gates; gearbox and motors on the inside.
    const t = H * 0.1, y = H * 0.5 - t, o = Math.min(W, D) * 0.1
    for (const s of [-1, 1]) {
      k.box(s * (W - o) / 2, y, 0, o, t * 2, D, main(F.alu), o * 0.12)
      k.box(0, y, s * (D - o) / 2, W - o * 1.8, t * 2, o, main(F.alu), o * 0.12)
      for (let i = 0; i < 5; i++) {
        k.bolt(s * (W - o) / 2, H * 0.5, D * 0.4 * (i / 2 - 1), o * 0.16, F.steel, o * 0.06)
        k.bolt(W * 0.4 * (i / 2 - 1), H * 0.5, s * (D - o) / 2, o * 0.16, F.steel, o * 0.06)
      }
    }
    k.box(0, H * 0.31, 0, W * 0.84, t * 0.3, D * 0.84, F.hole, 0)
    for (const s of [-1, 1]) {
      k.turn('z', s * 5, () => k.box(0, 0, 0, W * 0.37, t * 0.7, D * 0.76, F.aluDark, t * 0.2), s * W * 0.2, y + t * 0.1)
      for (const z of [-0.25, 0, 0.25]) k.box(s * W * 0.2, y - t * 0.6, D * z, W * 0.36, t * 0.8, D * 0.03, F.alu, 0)
      k.aim(s * W * 0.38, y - t * 0.6, -D * 0.46, [0, 0, 1], () => k.cyl(0, 0, 0, t * 0.22, D * 0.92, F.steel, 10))
    }
    k.box(0, y + t * 0.5, 0, W * 0.018, t * 0.5, D * 0.76, F.rubber, 0)
    k.box(0, H * 0.27, 0, W * 0.94, H * 0.04, D * 0.94, F.circuit, H * 0.008)
    k.box(0, H * 0.235, 0, W * 0.9, H * 0.04, D * 0.9, F.castDark, 0)
    // Linkages, gearbox, three motors.
    k.box(0, -H * 0.06, 0, W * 0.36, H * 0.36, D * 0.34, F.castLight)
    for (const s of [-1, 1]) {
      k.rod([[s * W * 0.16, H * 0.0, D * 0.2], [s * W * 0.36, H * 0.2, D * 0.2]], Math.min(W, D) * 0.022, F.steel)
      k.aim(s * W * 0.17, -H * 0.1, 0, [s, 0, 0], () => k.lathe([[0, D * 0.13], [W * 0.2, D * 0.13], [W * 0.22, D * 0.1], [W * 0.22, 0]], F.anodised, 18))
    }
    k.aim(0, -H * 0.2, 0, [0, -1, 0], () => k.lathe([[0, Math.min(W, D) * 0.15], [H * 0.2, Math.min(W, D) * 0.15], [H * 0.23, Math.min(W, D) * 0.11], [H * 0.23, 0]], F.anodised, 18))
    k.box(0, -H * 0.44, 0, W * 0.1, H * 0.05, D * 0.1, F.alu)
    for (const z of [-1, 1]) connector(k, 0, -H * 0.08, z * D * 0.17, [0, 0, z], Math.min(W, D) * 0.05, D * 0.14)
    for (const z of [-1, 1]) connector(k, W * 0.12, -H * 0.3, z * D * 0.08, [0, -1, 0], Math.min(W, D) * 0.045, H * 0.2)
  } },

  'safety-valve': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2
    // Round poppet on a bolted ring, spring cage and filter dome behind.
    flange(k, H * 0.2, R, H * 0.1, 16, main(F.alu))
    k.lathe([[H * 0.24, R * 0.78], [H * 0.36, R * 0.72], [H * 0.36, R * 0.66]], F.aluDark, 28)
    k.lathe([[H * 0.36, R * 0.66], [H * 0.44, R * 0.64], [H * 0.49, R * 0.4], [H * 0.5, 0]], F.castLight, 28)
    band(k, H * 0.3, R * 0.75, H * 0.05)
    k.around(8, () => k.box(0, H * 0.06, R * 0.72, R * 0.1, H * 0.24, R * 0.06, F.alu))
    k.lathe([[-H * 0.06, R * 0.5], [H * 0.18, R * 0.5]], F.hole, 24)
    for (let i = 0; i < 5; i++) k.lathe([[-H * 0.04 + i * H * 0.045, R * 0.54], [-H * 0.03 + i * H * 0.045, R * 0.6], [-H * 0.015 + i * H * 0.045, R * 0.54]], F.steel, 24)
    k.lathe([[-H * 0.22, R * 0.52], [-H * 0.2, R * 0.8], [-H * 0.06, R * 0.84], [-H * 0.05, R * 0.6]], main(F.castLight), 28)
    k.bolts(10, R * 0.66, -H * 0.055, R * 0.04, F.steel)
    k.lathe([...domeUp(-H * 0.2, R * 0.6, -H * 0.4, 4)], main(F.castLight), 28)
    k.cyl(0, -H * 0.5, 0, R * 0.2, H * 0.12, F.brass, 6, R * 0.03, true)
    connector(k, R * 0.55, -H * 0.28, 0, [1, -0.6, 0], R * 0.1, R * 0.3)
    port(k, -R * 0.5, -H * 0.28, 0, [-1, -0.6, 0], R * 0.09, R * 0.28)
  } },
}

// ---------- Air ----------

/** Short round duct stub with a V-band, along `dir`. */
function stub(k: SolidKit, x: number, y: number, z: number, dir: Dir, r: number, len: number, f: Finish = F.steel, coloured = true) {
  k.aim(x, y, z, dir, () => {
    k.lathe([[0, r * 1.12], [len * 0.12, r], [len * 0.88, r, F.steel], [len * 0.88, r * 1.1], [len, r * 1.1], [len, r * 0.9, F.hole], [len * 0.8, r * 0.84], [len * 0.8, 0]], f, 14)
    if (coloured) k.lathe([[len * 0.3, r], [len * 0.33, r * 1.06], [len * 0.5, r * 1.06], [len * 0.53, r]], F.circuit, 14)
  })
}

/** Finned heat-exchanger core, air passing along Z, plates stacked along Y. */
function core(k: SolidKit, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(x, y, z, w * 0.96, h * 0.98, d * 0.94, F.castDark, 0)
  finsY(k, x, y - h / 2, y + h / 2, z, w, d, Math.max(6, Math.min(16, Math.round(h / Math.max(w, d) * 22))), F.alu)
  for (const s of [-1, 1]) for (const t of [-1, 1]) k.box(x + s * w * 0.49, y, z + t * d * 0.48, w * 0.05, h * 1.02, d * 0.06, F.aluDark, 0)
}

const airFamilies: Record<string, Family> = {
  'air-cycle-pack': { kind: 'front', limit: 4000, build(k, W0, H, D0) {
    // Drawn with its length along Z. Turned when the box is wider than deep.
    const turn = W0 > D0, W = turn ? D0 : W0, D = turn ? W0 : D0
    k.turn('y', turn ? 90 : 0, () => {
      const r = Math.min(W, H) * 0.5
      // Ram-air end: heat exchangers with inlet duct.
      core(k, 0, H * 0.02, -D * 0.22, W * 0.86, H * 0.72, D * 0.16)
      core(k, 0, H * 0.02, -D * 0.02, W * 0.86, H * 0.72, D * 0.16)
      for (const z of [-0.31, -0.12, 0.07]) k.box(0, H * 0.02, D * z, W * 0.94, H * 0.82, D * 0.022, F.alu)
      k.prism(roundRect(W * 0.8, H * 0.66, r * 0.2), -D * 0.44, -D * 0.32, main(F.castLight), D * 0.01)
      k.prism(roundRect(W * 0.66, H * 0.52, r * 0.2), -D * 0.5, -D * 0.4, main(F.cream), D * 0.008)
      k.prism(roundRect(W * 0.6, H * 0.46, r * 0.18), -D * 0.502, -D * 0.49, F.hole, 0.0005)
      // Plenum with fan outlet.
      k.prism(roundRect(W * 0.8, H * 0.68, r * 0.24), D * 0.08, D * 0.17, main(F.castLight), D * 0.012)
      // Air cycle machine: compressor and turbine scrolls on one shaft.
      const ax = W * 0.2, ay = H * 0.08, sr = Math.min(W * 0.2, H * 0.3)
      for (const [z, s] of [[0.24, 1], [0.38, 0.9]] as const) k.aim(ax, ay, D * z, [0, 0, 1], () => {
        const q = sr * s, t = D * 0.045
        k.lathe([[-t, q * 0.4], [-t, q * 0.72], [-t * 0.6, q * 0.95], [0, q * 1.02], [t * 0.6, q * 0.95], [t, q * 0.72], [t, q * 0.4]], F.steel, 28)
        k.box(q * 0.5, 0, q * 0.8, q * 0.7, t * 1.5, q * 0.7, F.steel, t * 0.4)
      })
      k.aim(ax, ay, D * 0.2, [0, 0, 1], () => {
        k.lathe([[0, sr * 0.5], [D * 0.24, sr * 0.5]], F.steelDark, 24)
        k.lathe([[D * 0.085, sr * 0.64], [D * 0.095, sr * 0.7], [D * 0.11, sr * 0.64]], F.alu, 24)
        k.bolts(10, sr * 0.6, D * 0.11, sr * 0.05, F.steel)
        k.lathe([[D * 0.22, sr * 0.5], [D * 0.28, sr * 0.36], [D * 0.28, 0]], F.steel, 24)
      })
      // Condenser and water separator.
      k.box(-W * 0.2, H * 0.12, D * 0.26, W * 0.4, H * 0.46, D * 0.12, main(F.alu), r * 0.06)
      finsY(k, -W * 0.2, -H * 0.06, H * 0.3, D * 0.26, W * 0.42, D * 0.1, 6, F.aluDark)
      k.aim(-W * 0.24, H * 0.14, 0, [0, 0, 1], () => {
        k.lathe([...domeUp(D * 0.35, W * 0.15, D * 0.32, 4), ...dome(D * 0.44, W * 0.15, D * 0.48, 4)], F.alu, 22)
        band(k, D * 0.4, W * 0.15, D * 0.014, F.steel, 0.08)
      })
      // Ducts: hot bleed in, cooled air out.
      const p = Math.min(W, H) * 0.1
      k.rod([[W * 0.34, H * 0.3, -D * 0.22], [W * 0.34, H * 0.4, -D * 0.22], [W * 0.34, H * 0.4, D * 0.24], [ax, ay + sr * 0.6, D * 0.24]], p, F.steel, 12, p * 2)
      k.rod([[ax, ay, D * 0.44], [ax, ay, D * 0.49 - p], [-W * 0.24, -H * 0.18, D * 0.49 - p], [-W * 0.24, -H * 0.3, D * 0.2]], p * 0.95, main(F.cream), 12, p * 2)
      k.rod([[-W * 0.34, H * 0.28, -D * 0.02], [-W * 0.34, H * 0.42, -D * 0.02], [-W * 0.34, H * 0.42, D * 0.2], [-W * 0.22, H * 0.26, D * 0.3]], p * 0.85, F.steel, 12, p * 2)
      stub(k, -W * 0.18, H * 0.34, D * 0.12, [0, 1, 0], p * 1.1, H * 0.16, main(F.cream))
      stub(k, W * 0.2, -H * 0.26, D * 0.26, [0, -1, 0], p, H * 0.2, F.steel)
      stub(k, W * 0.34, -H * 0.2, -D * 0.02, [1, 0, 0], p, W * 0.16, F.steel)
      for (const z of [-0.31, 0.07]) k.aim(0, 0, 0, [0, 1, 0], () => {
        for (const s of [-1, 1]) k.rod([[s * W * 0.43, H * 0.38, D * z], [s * W * 0.47, H * 0.44, D * z], [s * W * 0.47, H * 0.5, D * z]], r * 0.035, F.steel, 6)
      })
      k.box(0, -H * 0.4, D * 0.02, W * 0.1, H * 0.07, D * 0.9, F.alu)
      connector(k, -W * 0.4, H * 0.1, D * 0.26, [-1, 0, 0], r * 0.07, W * 0.1)
    })
  } },

  'heat-exchanger': { kind: 'axis', build(k, W, H, D) {
    // Core between two domed header tanks at +Y and -Y.
    const n = Math.max(8, Math.min(18, Math.round((H * 0.6 / Math.max(W, D)) * 18)))
    k.box(0, 0, 0, W * 0.86, H * 0.62, D * 0.86, F.castDark, 0)
    finsY(k, 0, -H * 0.31, H * 0.31, 0, W * 0.9, D * 0.9, n, main(F.alu))
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(x * W * 0.44, 0, z * D * 0.44, W * 0.06, H * 0.66, D * 0.06, F.aluDark, 0)
    for (const s of [-1, 1]) k.turn('z', s < 0 ? 180 : 0, () => {
      k.box(0, H * 0.325, 0, W, H * 0.03, D, F.aluDark, H * 0.006)
      for (const x of [-0.46, 0.46]) for (const z of [-0.4, -0.13, 0.13, 0.4]) k.bolt(W * x, H * 0.34, D * z, Math.min(W, D) * 0.02, F.steel)
      // Tank: a half-round along the longer side.
      const along = W > D, hw = Math.min(W, D) * 0.4, len = Math.max(W, D) * 0.86
      k.turn('y', along ? 0 : 90, () => k.turn('y', 90, () => k.prism(Array.from({ length: 9 }, (_, i) => {
        const a = (i / 8) * Math.PI
        return [hw * Math.cos(a), H * 0.34 + H * 0.1 * Math.sin(a)] as const
      }), -len / 2, len / 2, main(F.castLight), len * 0.02)))
      k.lathe([[H * 0.42, hw * 0.62], [H * 0.46, hw * 0.58], [H * 0.47, hw * 0.68], [H * 0.5, hw * 0.68], [H * 0.5, hw * 0.54, F.hole], [H * 0.46, hw * 0.5], [H * 0.46, 0]], F.steel, 24)
      k.lathe([[H * 0.44, hw * 0.6], [H * 0.44, hw * 0.65], [H * 0.462, hw * 0.65], [H * 0.462, hw * 0.6]], F.circuit, 24)
    })
    for (const z of [-1, 1]) for (const y of [-0.22, 0.22]) k.box(0, H * y, z * D * 0.47, W * 0.16, H * 0.06, D * 0.06, F.aluDark)
  } },

  'mixer-unit': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.72, body = main(F.cream)
    k.lathe([...domeUp(-H * 0.36, r, -H * 0.44, 5), ...dome(H * 0.36, r, H * 0.44, 5)], body, 30)
    for (const y of [-0.34, -0.12, 0.12, 0.34]) band(k, H * y, r, H * 0.03, y === 0.12 || y === -0.12 ? F.steel : F.alu, 0.04, 30)
    band(k, 0, r, H * 0.05, F.circuit, 0.03, 30)
    // Rows of duct outlets.
    for (const y of [-0.23, 0.02, 0.25]) for (const a of [-40, 40]) k.turn('y', a + 90, () => stub(k, 0, H * y, r * 0.86, [0, 0, 1], Math.min(R * 0.26, H * 0.09), R - r * 0.86, body, false))
    for (const y of [-0.23, 0.25]) k.turn('y', 270, () => stub(k, 0, H * y, r * 0.86, [0, 0, 1], Math.min(R * 0.3, H * 0.1), R - r * 0.86, body, false))
    for (const s of [-1, 1]) {
      stub(k, 0, s * H * 0.4, 0, [0, s, 0], R * 0.34, H * 0.1, body)
      k.turn('x', s < 0 ? 180 : 0, () => vBand(k, H * 0.47, R * 0.35, H * 0.03))
    }
    connector(k, 0, -H * 0.08, r, [0, 0, 1], R * 0.09, R * 0.2)
    for (const s of [-1, 1]) k.box(0, s * H * 0.2, -r * 1.06, R * 0.5, H * 0.07, R * 0.24, F.alu)
  } },

  fan: { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.84
    // Casing with inlet bell and flanged outlet. The wheel shows at the inlet.
    k.lathe([[-H * 0.5, r * 0.9], [-H * 0.5, r * 1.08], [-H * 0.46, r * 1.08], [-H * 0.44, r * 0.98], [-H * 0.2, r * 0.98, main(F.castLight)], [-H * 0.18, r * 1.04], [H * 0.2, r * 1.04, F.alu], [H * 0.22, r * 0.98], [H * 0.38, r * 1.0], [H * 0.46, r * 1.1], [H * 0.5, r * 1.16], [H * 0.48, r * 1.06, F.aluDark], [H * 0.36, r * 0.92, F.castDark], [H * 0.12, r * 0.9, F.hole], [H * 0.12, 0]], F.alu, 30)
    k.lathe([[-H * 0.42, 0], [-H * 0.42, r * 0.88, F.aluDark], [-H * 0.5, r * 0.9]], F.hole, 24)
    k.around(6, () => k.box(0, -H * 0.46, r * 0.5, r * 0.06, H * 0.04, r * 0.8, F.alu, 0))
    k.lathe([[-H * 0.48, 0], [-H * 0.48, r * 0.3], [-H * 0.42, r * 0.32]], F.alu, 18)
    k.lathe([[H * 0.12, r * 0.34], [H * 0.34, r * 0.34], [H * 0.42, r * 0.22], [H * 0.45, 0]], F.anodised, 22)
    k.around(12, () => k.turn('z', 40, () => k.box(0, 0, 0, r * 0.32, H * 0.02, r * 0.54, F.alu, H * 0.006), 0, H * 0.32, r * 0.6))
    band(k, 0, r * 1.02, H * 0.06, F.circuit, 0.04, 32)
    vBand(k, -H * 0.45, r * 0.98, H * 0.06)
    k.around(10, () => k.aim(0, H * 0.14, r * 1.0, [0, 0, 1], () => k.bolt(0, 0, 0, r * 0.045, F.steel, r * 0.05)))
    // Electrical box and feet.
    k.box(R * 0.96, -H * 0.06, 0, R * 0.22, H * 0.26, R * 0.7, F.anodised)
    connector(k, R * 0.96, -H * 0.19, 0, [0, -1, 0], R * 0.1, H * 0.14)
    for (const y of [-0.12, 0.12]) k.box(-R * 0.94, H * y, 0, R * 0.2, H * 0.07, R * 1.1, F.aluDark)
  } },
}

// ---------- Emergency power, fire, oxygen, water ----------

/** Pressure bottle body between two heights with domed ends. */
function bottle(k: SolidKit, bot: number, top: number, r: number, f: Finish) {
  const dh = Math.min(r * 0.9, (top - bot) / 2)
  k.lathe([...domeUp(bot + dh, r, bot), ...dome(top - dh, r, top)], f, 30)
  return dh
}

const safetyFamilies: Record<string, Family> = {
  'ram-air-turbine': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, hub = R * 0.26, hy = H * 0.3
    // Two-blade turbine: twisted tapered blades from root to tip.
    const blade = (s: number) => {
      const n = 8, rows: number[][] = []
      for (let i = 0; i <= n; i++) {
        const q = i / n, x = hub * 0.7 + (R * 0.99 - hub * 0.7) * q
        const c = R * 0.34 * (0.6 + 1.1 * Math.sin(Math.PI * Math.min(1, q * 0.8 + 0.2))) * (q > 0.93 ? 0.75 : 1)
        const a = (58 - 40 * q) * Math.PI / 180, t = R * 0.045 * (1.2 - 0.7 * q)
        const dir = [-Math.sin(a), Math.cos(a)], nor = [Math.cos(a), Math.sin(a)]
        rows.push([[0.5, 0], [0.1, 1], [-0.3, 0.7], [-0.5, 0], [-0.3, -0.5], [0.1, -0.6]].map(([u, v]) =>
          k.vert(s * x, hy + (dir[0] * u * c + nor[0] * v * t) * 1.0, s * (dir[1] * u * c + nor[1] * v * t), i === n ? s * 0.5 : 0, nor[0] * Math.sign(v) + dir[0] * u * 1.2, s * (nor[1] * Math.sign(v) + dir[1] * u * 1.2), i === n ? F.yellow : F.anodised)))
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < 6; j++) k.quad(rows[i][j], rows[i][(j + 1) % 6], rows[i + 1][(j + 1) % 6], rows[i + 1][j])
      for (let j = 1; j < 5; j++) k.tri(rows[n][0], rows[n][j], rows[n][j + 1])
      k.aim(s * hub * 0.5, hy, 0, [s, 0, 0], () => k.cyl(0, 0, 0, hub * 0.34, hub * 0.7, F.steel, 16))
    }
    blade(1)
    blade(-1)
    k.lathe([[hy - H * 0.06, 0], [hy - H * 0.06, hub * 0.96], [hy + H * 0.04, hub], [hy + H * 0.1, hub * 0.86], [hy + H * 0.16, hub * 0.5], [H * 0.5, 0]], main(F.castLight), 24)
    // Generator or pump body behind the hub, gearbox and leg.
    k.lathe([[-H * 0.2, 0], [-H * 0.2, R * 0.34], [-H * 0.17, R * 0.42], [H * 0.02, R * 0.44], [H * 0.1, R * 0.36], [H * 0.22, R * 0.3], [H * 0.24, R * 0.24], [H * 0.24, 0]], main(F.cast), 28)
    flange(k, H * 0.05, R * 0.54, H * 0.03, 12)
    band(k, -H * 0.06, R * 0.43, H * 0.05, F.circuit, 0.06, 28)
    k.around(10, () => k.box(0, H * 0.14, R * 0.36, R * 0.05, H * 0.12, R * 0.1, main(F.cast), 0))
    // Stow and deploy leg with hinge and actuator.
    k.box(0, -H * 0.3, 0, R * 0.5, H * 0.26, R * 0.46, F.castLight, R * 0.08)
    k.box(0, -H * 0.42, 0, R * 0.4, H * 0.14, R * 0.7, F.castLight, R * 0.08)
    for (const s of [-1, 1]) k.aim(0, -H * 0.45, s * R * 0.35, [0, 0, s], () => {
      k.cyl(0, 0, 0, R * 0.18, R * 0.3, F.steel, 18)
      k.bolt(0, R * 0.3, 0, R * 0.12, F.brass)
    })
    k.rod([[R * 0.2, -H * 0.36, R * 0.36], [R * 0.42, -H * 0.05, R * 0.46]], R * 0.09, F.chrome, 12)
    k.rod([[R * 0.2, -H * 0.4, R * 0.36], [R * 0.34, -H * 0.18, R * 0.43]], R * 0.14, F.aluDark, 14)
    port(k, -R * 0.36, -H * 0.1, 0, [-1, 0, 0], R * 0.1, R * 0.28)
    port(k, -R * 0.3, -H * 0.18, R * 0.2, [-1, 0, 0.5], R * 0.08, R * 0.24)
    connector(k, 0, -H * 0.12, -R * 0.42, [0, 0, -1], R * 0.11, R * 0.3)
    k.aim(0, -H * 0.45, R * 0.64, [0, 0, 1], () => k.cyl(0, 0, 0, R * 0.1, R * 0.36, F.steel, 12))
    k.aim(0, -H * 0.45, -R * 0.64, [0, 0, -1], () => k.cyl(0, 0, 0, R * 0.1, R * 0.36, F.steel, 12))
  } },

  'fire-bottle': { kind: 'axis', face: '-y', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.94, top = H * 0.24, bot = -H * 0.46
    const round = top - bot < r * 2.5
    const body = main(F.steel)
    if (round) {
      // A true sphere. Its four mounting lugs reach the width of the component.
      const c = (top + bot) / 2, q = Math.min((top - bot) / 2, r)
      k.lathe([...domeUp(c, q, bot, 7), ...dome(c, q, top, 7)], body, 34)
      band(k, c, q, H * 0.03, F.steelDark, 0.03, 34)
      band(k, c - H * 0.15, q * 0.9, H * 0.05, F.circuit, 0.04, 34)
      k.around(4, () => {
        k.box(0, c, (q + R) / 2, R * 0.26, H * 0.07, R - q + R * 0.06, F.alu)
        k.cyl(0, c + H * 0.03, R * 0.88, R * 0.07, H * 0.02, F.steel, 6, 0, true)
      })
    } else {
      const dh = bottle(k, bot, top, r, body)
      band(k, (top + bot) / 2, r, H * 0.06, F.circuit, 0.03, 32)
      for (const y of [bot + dh + H * 0.06, top - dh - H * 0.06]) {
        band(k, y, r, H * 0.035, F.alu, 0.05, 32)
        k.box(-r * 1.03, y, 0, R * 0.1, H * 0.06, R * 0.9, F.alu)
      }
    }
    // Two discharge heads with cartridges, filling and safety-disc fittings, pressure switch.
    k.lathe([[top - H * 0.02, R * 0.4], [top + H * 0.03, R * 0.34], [top + H * 0.03, 0]], F.steelDark, 20)
    for (const s of [-1, 1]) {
      k.aim(s * R * 0.2, top + H * 0.01, 0, [s * 0.35, 1, 0], () => {
        k.lathe([[0, R * 0.16], [H * 0.05, R * 0.19], [H * 0.13, R * 0.19], [H * 0.15, R * 0.14], [H * 0.15, 0]], F.alu, 16)
        k.cyl(0, H * 0.15, 0, R * 0.12, H * 0.07, F.brass, 6, R * 0.02, true)
        port(k, 0, H * 0.09, R * 0.16, [0, 0, 1], R * 0.1, R * 0.34)
        connector(k, 0, H * 0.09, -R * 0.18, [0, 0, -1], R * 0.08, R * 0.24)
      })
    }
    k.aim(0, top, R * 0.24, [0, 0.6, 1], () => k.cyl(0, 0, 0, R * 0.1, R * 0.26, F.red, 6, R * 0.02, true))
    gauge(k, 0, top - H * 0.02, -R * 0.36, [0, 0.8, -1], R * 0.16)
    k.cyl(0, bot - H * 0.02, 0, R * 0.16, H * 0.05, F.steelDark, 6, R * 0.02, true)
  } },

  'portable-extinguisher': { kind: 'axis', face: '+y', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.86, body = main(F.red)
    k.lathe([[-H * 0.5, 0], [-H * 0.5, r * 0.8], [-H * 0.48, r * 0.95], [-H * 0.45, r], ...dome(H * 0.18, r, H * 0.28, 5).slice(0, 5), [H * 0.28, r * 0.28], [H * 0.31, r * 0.28]], body, 28)
    band(k, -H * 0.1, r, H * 0.12, F.greyLight, 0.012, 28)
    band(k, H * 0.15, r, H * 0.03, F.circuit, 0.03, 28)
    // Valve head, carrying handle, squeeze lever, hose nozzle, gauge, safety pin.
    k.lathe([[H * 0.3, r * 0.32], [H * 0.33, r * 0.4], [H * 0.39, r * 0.4], [H * 0.41, r * 0.3], [H * 0.41, 0]], F.steel, 16)
    k.box(0, H * 0.36, r * 0.36, r * 0.36, H * 0.05, r * 0.6, F.steelDark)
    k.turn('x', 8, () => k.box(0, 0, 0, r * 0.34, H * 0.022, r * 1.3, F.black), 0, H * 0.415, -r * 0.5)
    k.turn('x', -14, () => k.box(0, 0, 0, r * 0.4, H * 0.022, r * 1.6, F.black), 0, H * 0.485, -r * 0.42)
    k.box(0, H * 0.44, r * 0.2, r * 0.3, H * 0.09, r * 0.3, F.steel)
    k.rod([[0, H * 0.36, r * 0.5], [0, H * 0.36, r * 0.95], [0, H * 0.3, r * 0.95]], r * 0.14, F.black, 8)
    k.aim(0, H * 0.31, r * 0.95, [0, -1, 0.06], () => k.lathe([[0, r * 0.16], [H * 0.05, r * 0.18], [H * 0.16, r * 0.09], [H * 0.2, r * 0.09], [H * 0.2, 0]], F.black, 12))
    gauge(k, r * 0.34, H * 0.36, 0, [1, 0, 0], r * 0.2)
    k.rod([[-r * 0.36, H * 0.43, 0], [-r * 0.7, H * 0.43, 0], [-r * 0.7, H * 0.36, 0], [-r * 0.5, H * 0.36, 0]], r * 0.03, F.steel, 6, r * 0.1)
    // Wall bracket and strap.
    k.box(0, -H * 0.06, -r * 1.06, r * 0.5, H * 0.72, r * 0.1, F.alu)
    band(k, -H * 0.26, r, H * 0.04, F.steel, 0.04, 28)
    k.box(0, -H * 0.26, r * 1.03, r * 0.34, H * 0.05, r * 0.1, F.steelDark)
    for (const s of [-1, 1]) k.box(s * r * 1.05, -H * 0.26, 0, r * 0.14, H * 0.05, r * 0.3, F.steelDark, 0)
    k.box(0, -H * 0.485, -r * 0.55, r * 0.9, H * 0.03, r * 1.06, F.alu)
  } },

  'oxygen-cylinder': { kind: 'axis', face: '+y', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.93, top = H * 0.34, bot = -H * 0.5, body = main(F.green)
    const dh = bottle(k, bot, top, r, body)
    band(k, top - dh - H * 0.02, r, H * 0.04, F.circuit, 0.025, 30)
    for (const y of [bot + dh + H * 0.1, top - dh - H * 0.14]) {
      band(k, y, r, H * 0.035, F.alu, 0.06, 30)
      k.box(0, y, r * 1.06, R * 0.22, H * 0.045, R * 0.14, F.steelDark, 0)
      k.box(-r * 0.98, y, 0, R * 0.16, H * 0.06, R * 1.0, F.alu)
    }
    // Neck, slow-opening valve with handwheel, regulator, gauge, filling and supply ports.
    k.lathe([[top - H * 0.02, R * 0.32], [top + H * 0.03, R * 0.28], [top + H * 0.03, 0]], F.steel, 20)
    k.cyl(0, top + H * 0.02, 0, R * 0.2, H * 0.09, F.brass, 6, R * 0.03, true)
    k.aim(R * 0.15, top + H * 0.07, 0, [1, 0, 0], () => {
      k.cyl(0, 0, 0, R * 0.1, R * 0.3, F.brass, 12)
      k.cyl(0, R * 0.26, 0, R * 0.24, R * 0.12, F.anodised, 10, R * 0.03, true)
    })
    gauge(k, 0, top + H * 0.07, R * 0.16, [0, 0, 1], R * 0.24)
    k.aim(0, top + H * 0.06, -R * 0.15, [0, 0, -1], () => k.lathe([[0, R * 0.2], [R * 0.14, R * 0.28], [R * 0.34, R * 0.28], [R * 0.42, R * 0.16], [R * 0.42, 0]], F.alu, 18))
    port(k, -R * 0.15, top + H * 0.06, 0, [-1, 0, 0], R * 0.11, R * 0.5)
    k.cyl(0, top + H * 0.1, 0, R * 0.11, H * 0.06, F.steel, 6, R * 0.02, true)
  } },

  'water-tank': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.93, body = main(F.cream)
    const dh = bottle(k, -H * 0.46, H * 0.46, r, body)
    const span = 2 * (H * 0.46 - dh)
        for (const y of [-0.32, 0.32]) {
      band(k, y * span, r, H * 0.04, F.steel, 0.03, 30)
      k.box(0, y * span, r * 1.03, R * 0.22, H * 0.05, R * 0.1, F.steelDark, 0)
      k.box(-r * 1.01, y * span, 0, R * 0.12, H * 0.07, R * 1.0, F.alu)
    }
    band(k, 0, r, H * 0.045, F.circuit, 0.02, 30)
    // End fittings: fill, overflow and air pressure. Level sensor on top, drain below.
    flange(k, H * 0.45, R * 0.4, H * 0.025, 6)
    port(k, 0, H * 0.46, 0, [0, 1, 0], R * 0.13, H * 0.04)
    port(k, R * 0.42, H * 0.42, 0, [0.4, 1, 0], R * 0.1, H * 0.06)
    flange(k, -H * 0.45, R * 0.4, H * 0.025, 6, F.alu, true)
    port(k, 0, -H * 0.46, 0, [0, -1, 0], R * 0.13, H * 0.04)
    k.aim(r * 0.92, span * 0.14, 0, [1, 0, 0], () => k.cyl(0, 0, 0, R * 0.18, R * 0.08, F.alu, 18))
    connector(k, r * 0.98, span * 0.14, 0, [1, 0, 0], R * 0.07, R * 0.09)
    port(k, -r * 0.6, -span * 0.12, r * 0.72, [-0.6, 0, 1], R * 0.1, R * 0.16)
    // Access cover with ring of bolts.
    k.aim(0, -span * 0.16, r * 0.93, [0, 0, 1], () => {
      k.cyl(0, 0, 0, R * 0.3, R * 0.07, F.alu, 22)
      k.bolts(6, R * 0.24, R * 0.07, R * 0.025, F.steel)
    })
  } },

  'waste-tank': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2, r = R * 0.9, body = main(F.greyDark)
    // Wound composite tank: domed separator end up, coned drain end down.
    k.lathe([[-H * 0.44, R * 0.22], [-H * 0.34, r * 0.72], [-H * 0.28, r * 0.96], [-H * 0.24, r], ...dome(H * 0.2, r, H * 0.36, 6)], body, 32)
    for (const y of [-0.2, 0.16]) {
      band(k, H * y, r, H * 0.04, F.alu, 0.04, 32)
      k.box(0, H * y, r * 1.06, R * 0.22, H * 0.05, R * 0.1, F.steelDark, 0)
      k.box(-r * 1.04, H * y, 0, R * 0.14, H * 0.07, R * 0.9, F.alu)
    }
    band(k, -H * 0.02, r, H * 0.05, F.circuit, 0.025, 32)
        // Water separator with vacuum outlet, waste inlet, rinse line.
    flange(k, H * 0.36, R * 0.5, H * 0.025, 8)
    k.lathe([[H * 0.36, R * 0.34], [H * 0.45, R * 0.34], [H * 0.48, R * 0.24], [H * 0.48, 0]], F.castDark, 22)
    stub(k, 0, H * 0.42, R * 0.28, [0, 0.1, 1], R * 0.16, R * 0.6, F.steel)
    stub(k, r * 0.5, H * 0.26, r * 0.4, [0.8, 0.5, 0.5], R * 0.15, R * 0.34, F.steel)
    k.rod([[-R * 0.2, H * 0.44, 0], [-R * 0.62, H * 0.4, 0], [-r * 1.0, H * 0.2, 0.0], [-r * 1.0, -H * 0.3, 0], [-R * 0.3, -H * 0.4, 0]], R * 0.045, F.alu, 6, R * 0.3)
    // Level sensors and drain valve with its big outlet.
    for (const y of [-0.12, 0.1]) {
      k.aim(r * 0.94, H * y, 0, [1, 0, 0], () => k.cyl(0, 0, 0, R * 0.13, R * 0.07, F.alu, 14))
      connector(k, r * 1.0, H * y, 0, [1, 0, 0], R * 0.07, R * 0.12)
    }
    flange(k, -H * 0.43, R * 0.36, H * 0.025, 6, F.alu, true)
    k.lathe([[-H * 0.5, 0], [-H * 0.5, R * 0.28], [-H * 0.48, R * 0.28], [-H * 0.475, R * 0.22], [-H * 0.44, R * 0.22]], F.steel, 22)
    k.aim(R * 0.2, -H * 0.46, 0, [1, 0, 0], () => k.cyl(0, 0, 0, R * 0.1, R * 0.3, F.anodised, 14))
  } },

  'wheel-brake': { kind: 'axis', build(k, W, H, D) {
    const R = Math.min(W, D) / 2
    // Carbon disc stack between the piston housing (-Y) and back plate (+Y).
    k.lathe([[-H * 0.5, R * 0.3], [-H * 0.5, R * 0.42], [H * 0.5, R * 0.42], [H * 0.5, R * 0.3], [-H * 0.5, R * 0.3]], F.steelDark, 28)
    for (let i = 0; i < 7; i++) {
      const y = -H * 0.1 + i * H * 0.075, o = i % 2 ? R * 0.98 : R * 0.86
      k.lathe([[y - H * 0.03, R * 0.42], [y - H * 0.03, o], [y + H * 0.03, o], [y + H * 0.03, R * 0.42]], i % 2 ? F.greyDark : F.black, 32)
      if (i % 2) k.around(8, () => k.box(0, y, R * 0.97, R * 0.1, H * 0.062, R * 0.06, F.steelDark, 0))
    }
    k.lathe([[H * 0.42, R * 0.42], [H * 0.42, R * 0.8], [H * 0.48, R * 0.8], [H * 0.48, R * 0.42]], F.steel, 32)
    k.lathe([[-H * 0.36, R * 0.42], [-H * 0.36, R * 0.86], [-H * 0.33, R * 0.9], [-H * 0.2, R * 0.9], [-H * 0.18, R * 0.86], [-H * 0.18, R * 0.42]], main(F.castLight), 36)
    k.around(6, () => {
      k.aim(0, -H * 0.36, R * 0.66, [0, -1, 0], () => {
        k.cyl(0, 0, 0, R * 0.14, H * 0.08, F.alu, 18)
        k.cyl(0, H * 0.06, 0, R * 0.07, H * 0.05, F.steel, 6, 0, true)
      })
    })
    band(k, -H * 0.27, R * 0.9, H * 0.05, F.circuit, 0.03, 36)
    port(k, R * 0.3, -H * 0.3, R * 0.75, [0.4, -0.6, 1], R * 0.07, R * 0.18)
    k.around(14, (i) => { if (i % 2) k.bolt(0, H * 0.48, R * 0.6, R * 0.04, F.steel) })
  } },

  'smoke-detector': { kind: 'axis', face: 'thin', build(k, W, H, D) {
    const R = Math.min(W, D) / 2
    k.lathe([[-H * 0.5, 0], [-H * 0.5, R], [-H * 0.4, R], [-H * 0.36, R * 0.94], [-H * 0.36, R * 0.7]], F.alu, 28)
    k.bolts(4, R * 0.84, -H * 0.36, R * 0.06, F.steel)
    k.lathe([[-H * 0.36, R * 0.74], [-H * 0.02, R * 0.72], [H * 0.04, R * 0.66]], main(F.greyLight), 28)
    band(k, -H * 0.2, R * 0.74, H * 0.1, F.circuit, 0.03, 28)
    k.lathe([[H * 0.02, R * 0.48], [H * 0.3, R * 0.48]], F.hole, 20)
    k.around(14, () => k.box(0, H * 0.17, R * 0.56, R * 0.06, H * 0.3, R * 0.14, F.greyLight, 0))
    k.lathe([[H * 0.3, R * 0.64], [H * 0.36, R * 0.64], [H * 0.46, R * 0.44], [H * 0.5, 0]], main(F.greyLight), 28)
    k.cyl(0, H * 0.46, R * 0.28, R * 0.06, H * 0.04, F.red, 10)
  } },

  'fire-loop': { kind: 'axis', build(k, W, H, D) {
    // Two sensing tubes held on a support rail by clips, with a connector at each end.
    const R = Math.min(W, D) / 2, n = Math.max(3, Math.min(14, Math.round(H / (R * 14))))
    k.cyl(-R * 0.3, -H * 0.46, 0, R * 0.36, H * 0.92, F.aluDark, 10, 0)
    for (const s of [-1, 1]) k.cyl(R * 0.45, -H * 0.49, s * R * 0.5, R * 0.17, H * 0.98, F.circuit, 10, 0)
    for (let i = 0; i < n; i++) {
      const y = H * 0.9 * ((i + 0.5) / n - 0.5)
      k.box(R * 0.1, y, 0, R * 0.9, R * 1.2, R * 0.5, F.steel, R * 0.08)
      for (const s of [-1, 1]) k.lathe([[y - R * 0.45, R * 0.28], [y - R * 0.45, R * 0.36], [y + R * 0.45, R * 0.36], [y + R * 0.45, R * 0.28]], F.rubber, 10, false, R * 0.45, 0, s * R * 0.5)
      k.aim(R * 0.5, y, 0, [1, 0, 0], () => k.bolt(0, 0, 0, R * 0.2, F.steel))
    }
    for (const s of [-1, 1]) k.box(0, s * (H * 0.5 - R * 0.7), 0, R * 1.9, R * 1.4, R * 2, F.anodised)
  } },
}

// ---------- On the skin ----------

const skinFamilies: Record<string, Family> = {
  'drain-mast': { kind: 'skin', face: '-y', build(k, W, H, D) {
    // Swept streamlined mast (chord along X) with a heated outlet pipe at the tip.
    const rows = 7, n = 12, ids: number[][] = []
    const foil = (a: number) => [0.5 * Math.cos(a) - 0.06, 0.16 * Math.sin(a) * (1 + 0.75 * -Math.cos(a) * -1 * 0.4)] as const
    for (let i = 0; i <= rows; i++) {
      const q = i / rows, c = W * (0.62 - 0.2 * q), x = -W * 0.14 + W * 0.3 * q, y = -H * 0.42 + H * 0.84 * q
      ids.push(Array.from({ length: n }, (_, j) => {
        const a = (j / n) * Math.PI * 2, [u, v] = foil(a), th = Math.min(D * 0.72, c * 0.55) / 0.32
        return k.vert(x + u * c, y, v * th, Math.cos(a) * 0.55, 0.12, Math.sin(a), main(F.alu))
      }))
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) k.quad(ids[i][j], ids[i][(j + 1) % n], ids[i + 1][(j + 1) % n], ids[i + 1][j])
    const tip = ids[rows].map((_, j) => { const a = (j / n) * Math.PI * 2, [u, v] = foil(a), c = W * 0.42; return k.vert(W * 0.16 + u * c, H * 0.42, v * Math.min(D * 0.72, c * 0.55) / 0.32, 0, 1, 0, F.aluDark) })
    for (let j = 1; j < n - 1; j++) k.tri(tip[0], tip[j], tip[j + 1])
    k.aim(W * 0.24, H * 0.36, 0, [0.5, 1, 0], () => k.lathe([[0, D * 0.16], [H * 0.1, D * 0.16], [H * 0.13, D * 0.13], [H * 0.12, D * 0.1, F.hole], [H * 0.12, 0]], F.steel, 14))
    // Base plate with countersunk bolts and circuit ring.
    k.turn('x', 90, () => {
      k.prism(Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [W * 0.5 * Math.cos(a), D * 0.5 * Math.sin(a)] as const }), H * 0.42, H * 0.5, F.alu, H * 0.015)
      k.prism(Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [W * 0.42 * Math.cos(a), D * 0.42 * Math.sin(a)] as const }), H * 0.38, H * 0.43, F.circuit, H * 0.01)
    })
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.4; k.bolt(W * 0.45 * Math.cos(a), -H * 0.42, D * 0.45 * Math.sin(a), Math.min(W, D) * 0.03, F.steel) }
  } },

  'service-coupling': { kind: 'skin', face: 'thin', build(k, W, H, D) {
    // Round panel recess with a bayonet coupling, lever cap and small valves.
    const R = Math.min(W, D) / 2
    k.turn('x', -90, () => k.prism(roundRect(W, D, R * 0.2, 4), -H * 0.5, -H * 0.3, main(F.alu), H * 0.04))
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.bolt(x * W * 0.43, -H * 0.3, z * D * 0.43, R * 0.045, F.steel)
    k.lathe([[-H * 0.3, R * 0.66], [-H * 0.2, R * 0.66], [-H * 0.16, R * 0.6], [-H * 0.16, R * 0.4]], F.circuit, 30)
    k.lathe([[-H * 0.2, R * 0.5], [H * 0.16, R * 0.5], [H * 0.18, R * 0.56], [H * 0.3, R * 0.56], [H * 0.32, R * 0.52], [H * 0.32, R * 0.42]], F.steel, 30)
    k.around(3, () => k.box(0, H * 0.1, R * 0.53, R * 0.2, H * 0.14, R * 0.1, F.steelDark))
    // Cap with lever.
    k.lathe([[H * 0.26, R * 0.44], [H * 0.36, R * 0.44], [H * 0.42, R * 0.36], [H * 0.42, 0]], F.aluDark, 26)
    k.box(0, H * 0.46, 0, R * 1.0, H * 0.08, R * 0.2, F.alu)
    k.lathe([[H * 0.4, R * 0.14], [H * 0.5, R * 0.12], [H * 0.5, 0]], F.steel, 14)
    // Chain to the plate, and two small side fittings.
    k.rod([[R * 0.45, H * 0.36, 0], [R * 0.72, H * 0.3, R * 0.1], [R * 0.76, -H * 0.3, R * 0.2]], R * 0.02, F.steel, 5)
    for (const s of [-1, 1]) {
      k.lathe([[-H * 0.3, R * 0.14], [-H * 0.06, R * 0.13], [-H * 0.02, R * 0.1], [-H * 0.02, 0]], F.brass, 6, true, s * R * 0.7, 0, -R * 0.72)
    }
    k.box(-R * 0.72, -H * 0.22, R * 0.7, R * 0.3, H * 0.16, R * 0.12, F.anodised)
  } },

  probe: { kind: 'skin', face: '+z', build(k, W, H, D) {
    // Wide box: a pitot head on a swept strut. Slim: a straight sensing probe.
    const slim = W < H * 0.55
    const R = Math.min(W, D) / 2
    const plate = (rx: number, rz: number) => {
      k.turn('x', 90, () => {
        k.prism(Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return [rx * Math.cos(a), rz * Math.sin(a)] as const }), H * 0.42, H * 0.5, main(F.alu), H * 0.02)
      })
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.2; k.bolt(rx * 0.82 * Math.cos(a), -H * 0.42, rz * 0.82 * Math.sin(a), Math.min(rx, rz) * 0.07, F.steel, H * 0.02) }
    }
    if (slim) {
      plate(R, R)
      k.lathe([[-H * 0.42, R * 0.66], [-H * 0.36, R * 0.62], [-H * 0.3, R * 0.5, F.circuit], [-H * 0.24, R * 0.48, F.steel], [-H * 0.2, R * 0.4], [H * 0.36, R * 0.28], [H * 0.44, R * 0.26], [H * 0.5, R * 0.1], [H * 0.5, 0]], F.steel, 20)
      k.around(6, () => k.aim(0, H * 0.28, R * 0.28, [0, 0, 1], () => k.cyl(0, 0, 0, R * 0.05, R * 0.03, F.hole, 8)))
      k.box(R * 0.2, H * 0.1, 0, R * 0.25, H * 0.24, R * 0.2, F.hole, 0)
      return
    }
    plate(W * 0.34, D * 0.5)
    // Strut: tapered swept foil from the plate forward to the tube.
    const tubeY = H * 0.32, rt = Math.min(H * 0.18, D * 0.22)
    const strut = [[W * 0.2, -H * 0.43], [-W * 0.2, -H * 0.43], [-W * 0.26, tubeY], [W * 0.04, tubeY + rt * 0.4], [W * 0.16, tubeY - H * 0.1]] as const
    k.prism(strut, -D * 0.09, D * 0.09, main(F.alu), D * 0.06)
    k.prism([[W * 0.24, -H * 0.43], [-W * 0.25, -H * 0.43], [-W * 0.22, -H * 0.34], [W * 0.21, -H * 0.34]], -D * 0.16, D * 0.16, F.circuit, D * 0.03)
    k.aim(W * 0.06, tubeY, 0, [-1, 0, 0], () => {
      k.lathe([[0, 0], [0, rt * 0.5], [W * 0.06, rt * 0.86], [W * 0.14, rt], [W * 0.4, rt * 0.9], [W * 0.52, rt * 0.62], [W * 0.56, rt * 0.5], [W * 0.555, rt * 0.34, F.hole], [W * 0.5, 0]], F.steel, 22)
      for (const y of [0.2, 0.28]) k.around(5, () => k.aim(0, W * y, rt * 0.95, [0, 0, 1], () => k.cyl(0, 0, 0, rt * 0.08, rt * 0.04, F.hole, 6)))
    })
  } },

  'antenna-blade': { kind: 'skin', face: '+y', build(k, W, H, D) {
    const rows = 8, n = 16, ids: number[][] = []
    for (let i = 0; i <= rows; i++) {
      const q = i / rows, c = W * (0.78 - 0.4 * q), x = -W * 0.02 + W * 0.22 * q, y = -H * 0.42 + H * 0.92 * q
      const round = i === rows ? 0.5 : i === rows - 1 ? 0.86 : 1
      ids.push(Array.from({ length: n }, (_, j) => {
        const a = (j / n) * Math.PI * 2
        return k.vert(x + 0.5 * c * Math.cos(a) * round, y, 0.5 * Math.min(D * 0.5, c * 0.2) * Math.sin(a) * (1 - 0.35 * Math.cos(a)) * round * (1.1 - 0.4 * q), Math.cos(a) * 0.3, 0.12 + (i > rows - 2 ? 0.8 : 0), Math.sin(a), main(F.white))
      }))
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) k.quad(ids[i][j], ids[i][(j + 1) % n], ids[i + 1][(j + 1) % n], ids[i + 1][j])
    for (let j = 1; j < n - 1; j++) k.tri(ids[rows][0], ids[rows][j], ids[rows][j + 1])
    // Leading-edge erosion strip, circuit collar, foot plate.
    k.rod([[-W * 0.4, -H * 0.4, 0], [-W * 0.012 * 1 + W * 0.02, H * 0.44, 0]], Math.min(D * 0.06, W * 0.02), F.steel, 6)
    const oval = (rx: number, rz: number) => Array.from({ length: 28 }, (_, i) => { const a = (i / 28) * Math.PI * 2; return [rx * Math.cos(a), rz * Math.sin(a)] as const })
    k.turn('x', 90, () => {
      k.prism(oval(W * 0.5, D * 0.5), H * 0.44, H * 0.5, main(F.white), H * 0.015)
      k.prism(oval(W * 0.42, D * 0.34), H * 0.4, H * 0.45, F.circuit, H * 0.012)
    })
    for (const x of [-0.4, -0.15, 0.15, 0.4]) for (const s of [-1, 1]) k.bolt(W * x, -H * 0.44, s * D * 0.44 * Math.sqrt(1 - (x / 0.5) ** 2), Math.min(W, D) * 0.03, F.steel)
  } },
}

// ---------- Cabin ----------

/** Bin cross-section: [depth from the back towards the aisle, height], each 0..1 of the unit, anticlockwise. */
type BinOutline = readonly (readonly [number, number])[]

/**
 * A run of stowage bins with one cross-section, along local X: the housing, doors about `door`
 * metres long on each `faces` stretch of the outline (point index ranges) with a latch at their
 * lower edge, and, when given, service units along the underside (`psu` point range) and a light
 * line at outline point `light`. The housing shows through the joints between the doors.
 */
function outlineBin(k: SolidKit, W: number, H: number, D: number, outline: BinOutline,
  o: { faces: [number, number][]; door: number; psu?: [number, number]; light?: number[] }) {
  const sec = outline.map(([u, v]) => [(u - 0.5) * D, (v - 0.5) * H] as [number, number])
  const b = Math.min(H, D)
  k.turn('y', -90, () => k.prism(sec, -W * 0.4995, W * 0.4995, F.greyLight, b * 0.01))
  let area = 0
  for (let i = 0; i < sec.length; i++) { const p = sec[i], q = sec[(i + 1) % sec.length]; area += p[0] * q[1] - q[0] * p[1] }
  const out = (i: number) => {
    // Outward normal at an outline point, from its two edges.
    const p = sec[(i + sec.length - 1) % sec.length], q = sec[(i + 1) % sec.length]
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, s = area > 0 ? 1 : -1
    return [s * dy / l, -s * dx / l] as const
  }
  const n = Math.max(1, Math.round(W / o.door)), w = W / n
  for (const [a, z] of o.faces) {
    const idx = Array.from({ length: z - a + 1 }, (_, i) => a + i)
    const skin = [...idx.map((i) => { const [nx, ny] = out(i); return [sec[i][0] + nx * b * 0.012, sec[i][1] + ny * b * 0.012] as [number, number] }),
      ...[...idx].reverse().map((i) => { const [nx, ny] = out(i); return [sec[i][0] - nx * b * 0.004, sec[i][1] - ny * b * 0.004] as [number, number] })]
    // The latch sits near the lower edge of the door, a little up the face.
    const lo = sec[a][1] <= sec[z][1] ? a : z, next = sec[lo === a ? a + 1 : z - 1]
    const [lx, ly] = out(lo), latch = sec[lo]
    const ux = next[0] - latch[0], uy = next[1] - latch[1], ul = Math.hypot(ux, uy) || 1
    const at = [latch[0] + lx * b * 0.03 + (ux / ul) * b * 0.07, latch[1] + ly * b * 0.03 + (uy / ul) * b * 0.07]
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - W / 2
      k.turn('y', -90, () => {
        k.prism(skin, -w * 0.493, w * 0.493, main(F.white), b * 0.006)
        k.box(at[0], at[1], 0, b * 0.035, b * 0.035, Math.min(0.22, w * 0.16), F.greyDark, b * 0.008)
      }, x)
    }
  }
  if (o.psu) {
    const [a, z] = o.psu, p = sec[a], q = sec[z]
    // The underside panel runs the whole length; the service units are set into it.
    const under = (z >= a ? Array.from({ length: z - a + 1 }, (_, i) => a + i) : [...Array.from({ length: sec.length - a }, (_, i) => a + i), ...Array.from({ length: z + 1 }, (_, i) => i)])
    const skin = [...under.map((i) => { const [nx, ny] = out(i); return [sec[i][0] + nx * b * 0.008, sec[i][1] + ny * b * 0.008] as [number, number] }),
      ...[...under].reverse().map((i) => { const [nx, ny] = out(i); return [sec[i][0] - nx * b * 0.004, sec[i][1] - ny * b * 0.004] as [number, number] })]
    k.turn('y', -90, () => k.prism(skin, -W * 0.497, W * 0.497, main(F.white), b * 0.004))
    const m: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const tilt = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - W / 2
      // One service unit per door: reading lights, an air outlet and the sign panel, set into the underside.
      k.turn('y', -90, () => k.turn('z', tilt, () => {
        k.box(0, -b * 0.012, 0, len * 0.86, b * 0.012, w * 0.5, F.greyLight, 0)
        for (const [dz, f] of [[-0.14, F.lens], [-0.07, F.lens], [0.02, F.black], [0.1, F.greyDark]] as const)
          k.aim(0, -b * 0.02, dz * Math.min(w, 1.5), [0, -1, 0], () => k.cyl(0, 0, 0, Math.min(len * 0.12, 0.028), b * 0.01, f, 10, 0))
      }, m[0], m[1]), x)
    }
  }
  for (const i of o.light ?? []) {
    const [nx, ny] = out(i)
    k.turn('y', -90, () => k.box(sec[i][0] + nx * b * 0.01, sec[i][1] + ny * b * 0.01, 0, b * 0.022, b * 0.022, W * 0.995, F.lens, 0))
  }
}

/**
 * Cross-sections of the bins in the planning drawings, traced at the same scale as the lining
 * outlines in cabinSections.ts. A330: AC 2-5-0, FIGURE-2-5-0-991-001-A01 (p. 102), side bin and
 * the centre bin with its stem. 777: ACAP D6-58329-2 Rev G 2.5.1 (p. 2-13), side bin and the pair
 * of centre bins.
 */
const BIN_OUTLINES: Record<string, BinOutline> = {
  'overhead-bin-a330': [[0.0586, 0.0878], [0.1622, 0.023], [0.2423, 0.0081], [0.5288, 0.0635], [0.5739, 0.1081], [0.618, 0.1581],
    [0.6577, 0.2149], [0.6937, 0.277], [0.7261, 0.3432], [0.755, 0.4122], [0.7793, 0.4851], [0.7991, 0.5635], [0.8144, 0.6405],
    [0.8252, 0.7216], [0.8477, 0.7824], [0.8793, 0.8338], [0.9144, 0.8757], [0.955, 0.9081], [0.9991, 0.9284], [0.7658, 1],
    [0.4054, 0.8108], [0.1351, 0.4865], [0, 0.1892]],
  'centre-bin-a330': [[0.5, 0], [0.6608, 0], [0.7371, 0.0134], [0.8116, 0.0421], [0.886, 0.0862], [0.9577, 0.1398], [0.9899, 0.2165],
    [0.9991, 0.2797], [1, 0.3142], [0.9926, 0.3793], [0.955, 0.5498], [0.9099, 0.7107], [0.8925, 0.7471], [0.8713, 0.772],
    [0.8465, 0.7835], [0.6792, 0.7835], [0.6792, 1], [0.3208, 1], [0.3208, 0.7835], [0.1535, 0.7835], [0.1287, 0.772],
    [0.1075, 0.7471], [0.0901, 0.7107], [0.045, 0.5498], [0.0074, 0.3793], [0, 0.3142], [0.0009, 0.2797], [0.0101, 0.2165],
    [0.0423, 0.1398], [0.114, 0.0862], [0.1884, 0.0421], [0.2629, 0.0134], [0.3392, 0]],
  'overhead-bin-777': [[0.3918, 0.0349], [0.5292, 0.0746], [0.6861, 0.1841], [0.8236, 0.3206], [0.9611, 0.4571], [1, 0.5921],
    [0.921, 0.7016], [0.7056, 0.973], [0.4903, 1], [0.2154, 0.6476], [0.0584, 0.2937], [0, 0.0492], [0.1249, 0]],
  'centre-bin-777': [[0.5691, 0.994], [0.9079, 1], [0.9474, 0.94], [0.9803, 0.74], [1, 0.44], [0.9605, 0.34], [0.8289, 0.16],
    [0.6974, 0.04], [0.6316, 0], [0.5855, 0.06], [0.5724, 0.28]],
}

const cabinFamilies: Record<string, Family> = {
  handset: { kind: 'front', build(k, W, H, D) {
    // Cradle plate with the handset hanging upright and its coiled cord.
    k.prism(roundRect(W, H, Math.min(W, H) * 0.12), -D * 0.5, -D * 0.28, main(F.greyLight), D * 0.05)
    k.prism(roundRect(W * 0.86, H * 0.9, Math.min(W, H) * 0.1), -D * 0.3, -D * 0.22, F.grey, D * 0.02)
    const side = (z: number) => z
    k.box(0, H * 0.3, side(-D * 0.02), W * 0.56, H * 0.24, D * 0.4, F.black, D * 0.12)
    k.box(0, -H * 0.24, -D * 0.02, W * 0.56, H * 0.22, D * 0.4, F.black, D * 0.12)
    k.box(0, H * 0.03, D * 0.16, W * 0.42, H * 0.5, D * 0.28, F.black, D * 0.1)
    // Keypad on the back of the grip and the push-to-talk bar.
    for (let i = 0; i < 4; i++) for (let j = -1; j <= 1; j++) k.box(j * W * 0.11, H * (0.15 - i * 0.055), D * 0.31, W * 0.085, H * 0.038, D * 0.04, F.greyLight, D * 0.015)
    k.box(W * 0.22, H * 0.0, D * 0.16, W * 0.05, H * 0.2, D * 0.12, F.grey)
    k.box(0, H * 0.34, D * 0.19, W * 0.3, H * 0.05, D * 0.02, F.circuit, 0)
    k.box(0, -H * 0.12, D * 0.305, W * 0.3, H * 0.03, D * 0.02, F.circuit, 0)
    const pts: Dir[] = []
    for (let i = 0; i <= 60; i++) { const a = i * 1.1; pts.push([W * 0.3 + W * 0.06 * Math.cos(a), -H * 0.36 - H * 0.1 * Math.sin((i / 60) * Math.PI) + 0, -D * 0.1 + D * 0.12 * Math.sin(a)]) }
    const path = pts.map((p, i) => [W * 0.02 + (p[0] - W * 0.3) + W * 0.36 * Math.sin((i / 60) * Math.PI * 0.5), p[1], p[2]] as Dir)
    k.sweep(helixStations(path), Math.min(W, D) * 0.03, F.rubber, 4)
    for (const s of [-1, 1]) k.box(s * W * 0.34, H * 0.22, -D * 0.12, W * 0.06, H * 0.16, D * 0.22, F.greyLight)
    for (const s of [-1, 1]) k.aim(s * W * 0.4, -H * 0.42, -D * 0.28, [0, 0, 1], () => k.bolt(0, 0, 0, W * 0.025, F.steel, D * 0.02))
  } },

  galley: { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, D), body = main(F.greyLight)
    // Monument shell, worktop, upper ovens and stowage, trolley bays below.
    k.box(0, 0, -D * 0.06, W, H, D * 0.86, body, b * 0.015)
    k.box(0, -H * 0.06, D * 0.4, W * 0.985, H * 0.02, D * 0.2, F.steel, b * 0.01)
    k.box(0, H * 0.06, D * 0.375, W * 0.94, H * 0.2, D * 0.01, F.steelDark, 0)
    k.box(0, H * 0.49, D * 0.38, W, H * 0.02, D * 0.04, F.circuit, b * 0.004)
    const bays = Math.max(2, Math.min(6, Math.round(W / 0.31))), bw = (W * 0.96) / bays
    for (let i = 0; i < bays; i++) {
      const x = (i - (bays - 1) / 2) * bw
      // Trolley face with handle, vents, brake pedals; latch above.
      k.box(x, -H * 0.285, D * 0.375, bw * 0.92, H * 0.4, D * 0.035, F.alu, b * 0.012)
      k.box(x, -H * 0.15, D * 0.4, bw * 0.6, H * 0.07, D * 0.03, F.greyDark, 0)
      k.box(x, -H * 0.36, D * 0.396, bw * 0.7, H * 0.14, D * 0.012, F.aluDark, 0)
      for (const s of [-1, 1]) k.box(x + s * bw * 0.2, -H * 0.465, D * 0.4, bw * 0.16, H * 0.018, D * 0.05, s < 0 ? F.red : F.green, 0)
      k.box(x, -H * 0.083, D * 0.4, bw * 0.1, H * 0.02, D * 0.03, F.red, 0)
      // Ovens and stowage compartments, alternating.
      const oven = i % 2 === 0
      k.box(x, H * 0.26, D * 0.375, bw * 0.93, H * 0.17, D * 0.03, oven ? F.steelDark : body, b * 0.01)
      if (oven) {
        k.box(x - bw * 0.1, H * 0.25, D * 0.393, bw * 0.56, H * 0.11, D * 0.012, F.glass, 0)
        k.box(x + bw * 0.34, H * 0.26, D * 0.395, bw * 0.14, H * 0.13, D * 0.012, F.black, 0)
        for (const y of [0.22, 0.26, 0.3]) k.aim(x + bw * 0.34, H * y, D * 0.4, [0, 0, 1], () => k.cyl(0, 0, 0, bw * 0.04, D * 0.012, F.steel, 10))
      } else k.box(x, H * 0.2, D * 0.395, bw * 0.3, H * 0.02, D * 0.02, F.steel, 0)
      k.box(x, H * 0.415, D * 0.375, bw * 0.93, H * 0.11, D * 0.03, body, b * 0.01)
      k.box(x, H * 0.375, D * 0.395, bw * 0.24, H * 0.018, D * 0.02, F.steel, 0)
      // Beverage makers on the worktop.
      if (i % 2 === 1 || bays === 2) {
        k.box(x, H * 0.05, D * 0.38, bw * 0.6, H * 0.18, D * 0.12, F.steel, b * 0.01)
        k.box(x, H * 0.02, D * 0.435, bw * 0.4, H * 0.08, D * 0.02, F.hole, 0)
        k.cyl(x, -H * 0.045, D * 0.44, bw * 0.14, H * 0.06, F.steelDark, 14)
        k.box(x, H * 0.11, D * 0.445, bw * 0.46, H * 0.025, D * 0.01, F.black, 0)
      }
    }
    k.rod([[-W * 0.36, -H * 0.045, D * 0.43], [-W * 0.36, H * 0.04, D * 0.43], [-W * 0.36, H * 0.04, D * 0.48]], b * 0.012, F.chrome, 8)
    k.box(0, -H * 0.49, D * 0.36, W * 0.98, H * 0.02, D * 0.03, F.steelDark, 0)
  } },

  lavatory: { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, D), body = main(F.greyLight)
    // Shell, door frame, bi-fold door with louvre, handle and lock slide.
    k.box(0, 0, -D * 0.02, W, H, D * 0.94, body, b * 0.03)
    const dw = Math.min(W * 0.72, H * 0.34)
    k.box(0, -H * 0.03, D * 0.45, dw * 1.16, H * 0.92, D * 0.05, F.alu, b * 0.01)
    for (const s of [-1, 1]) k.box(s * dw * 0.253, -H * 0.04, D * 0.475, dw * 0.49, H * 0.86, D * 0.04, F.white, b * 0.012)
    k.box(0, -H * 0.04, D * 0.48, dw * 0.014, H * 0.86, D * 0.03, F.steelDark, 0)
    for (const y of [-0.32, 0, 0.3]) k.aim(0, H * y - H * 0.04, D * 0.492, [0, 1, 0], () => k.cyl(0, 0, 0, dw * 0.018, H * 0.06, F.steel, 8))
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box(s * dw * 0.25, -H * 0.4 + i * H * 0.018, D * 0.493, dw * 0.34, H * 0.008, D * 0.008, F.greyDark, 0)
    k.prism(roundRect(dw * 0.12, H * 0.05, dw * 0.03, 3, dw * 0.36, H * 0.02), D * 0.494, D * 0.5, F.steel, D * 0.002)
    k.box(dw * 0.36, H * 0.02, D * 0.5, dw * 0.05, H * 0.02, D * 0.004, F.greyDark, 0)
    k.box(-dw * 0.36, H * 0.14, D * 0.495, dw * 0.14, H * 0.05, D * 0.01, F.steel, b * 0.004)
    k.box(0, H * 0.46, D * 0.46, W * 0.9, H * 0.03, D * 0.02, F.circuit, b * 0.004)
    // Service panels, roof duct and vacuum waste elbow.
    for (const s of [-1, 1]) k.box(s * W * 0.5, -H * 0.1, -D * 0.1, W * 0.004, H * 0.5, D * 0.5, F.grey, 0)
    k.aim(-W * 0.2, H * 0.48, -D * 0.2, [0, 1, 0], () => k.lathe([[0, b * 0.09], [H * 0.02, b * 0.09], [H * 0.02, b * 0.07], [H * 0.015, 0, F.hole]], F.alu, 18))
    k.box(W * 0.2, H * 0.49, -D * 0.2, W * 0.2, H * 0.02, D * 0.3, F.grey, 0)
  } },

  'overhead-bin': { kind: 'front', face: 'aisle', limit: 6500, build(k, W, H, D) {
    // Curved bin doors in segments, latch paddles, and the service unit rail below.
    const n = Math.max(1, Math.min(36, Math.round(W / Math.max(1.1, H * 1.6)))), w = W / n, soft = n < 9 ? 1 : 0
    const profile = (o: number): [number, number][] => [[-D * 0.5, H * 0.5], [-D * 0.5, -H * 0.3], [-D * 0.36, -H * 0.42], [D * 0.2, -H * 0.42], [D * (0.36 + o), -H * 0.36], [D * (0.46 + o), -H * 0.2], [D * (0.47 + o), 0], [D * (0.43 + o), H * 0.2], [D * (0.34 + o), H * 0.4], [D * (0.26 + o), H * 0.5]]
    // prism() extrudes along Z, so draw the section in XY = (depth, height) and turn it along the length.
    k.turn('y', -90, () => k.prism(profile(-0.02), -W * 0.499, W * 0.499, main(F.greyLight), H * 0.01))
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - W / 2
      k.turn('y', -90, () => k.prism([[D * 0.16, -H * 0.4], ...profile(0.03).slice(4), [D * 0.1, H * 0.46]], -w * 0.49, w * 0.49, main(F.white), H * 0.015), x)
      k.box(x, -H * 0.29, D * 0.455, Math.min(w * 0.18, H * 0.5), H * 0.07, D * 0.05, F.greyDark, H * 0.015 * soft)
      k.box(x, -H * 0.29, D * 0.478, Math.min(w * 0.13, H * 0.36), H * 0.035, D * 0.02, F.steel, 0)
      // Service unit: reading lights and gaspers.
      k.box(x, -H * 0.45, -D * 0.06, w * 0.6, H * 0.07, D * 0.3, F.greyLight, H * 0.01 * soft)
      for (const q of [-0.18, 0, 0.18]) k.aim(x + w * q, -H * 0.48, -D * 0.06, [0, -1, 0], () => k.cyl(0, 0, 0, Math.min(D * 0.05, H * 0.05), H * 0.02, q ? F.lens : F.black, soft ? 12 : 7, 0))
    }
    k.box(0, -H * 0.43, D * 0.12, W, H * 0.02, D * 0.03, F.circuit, 0)
  } },

  'attendant-seat': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, D)
    k.box(0, 0, -D * 0.4, W, H, D * 0.18, main(F.greyLight), b * 0.03)
    k.box(0, H * 0.06, -D * 0.26, W * 0.78, H * 0.5, D * 0.16, F.fabric, b * 0.06)
    k.box(0, H * 0.4, -D * 0.25, W * 0.7, H * 0.15, D * 0.18, F.fabricLight, b * 0.06)
    // Fold-down pan with cushion and side arms.
    k.box(0, -H * 0.24, D * 0.08, W * 0.82, H * 0.035, D * 0.76, F.grey, b * 0.02)
    k.box(0, -H * 0.205, D * 0.08, W * 0.78, H * 0.05, D * 0.72, F.fabric, b * 0.05)
    for (const s of [-1, 1]) {
      k.rod([[s * W * 0.43, -H * 0.05, -D * 0.3], [s * W * 0.43, -H * 0.24, D * 0.3]], b * 0.025, F.steel, 8)
      // Harness straps and buckle.
      k.turn('z', s * 5, () => k.box(0, 0, 0, W * 0.07, H * 0.56, D * 0.02, F.webbing, 0), s * W * 0.15, H * 0.08, -D * 0.17)
      k.box(s * W * 0.22, -H * 0.165, -D * 0.02, W * 0.34, H * 0.012, D * 0.1, F.webbing, 0)
      k.aim(s * W * 0.16, H * 0.36, -D * 0.2, [0, 0, 1], () => k.cyl(0, 0, 0, b * 0.04, D * 0.06, F.black, 12))
    }
    k.aim(0, -H * 0.15, -D * 0.02, [0, 1, 0.5], () => k.cyl(0, 0, 0, b * 0.07, b * 0.05, F.steel, 18))
    // Stowage below with a latch.
    k.box(0, -H * 0.38, -D * 0.24, W * 0.86, H * 0.2, D * 0.2, main(F.greyLight), b * 0.03)
    k.box(0, -H * 0.33, -D * 0.13, W * 0.2, H * 0.02, D * 0.03, F.steel)
    k.box(0, H * 0.485, -D * 0.3, W * 0.6, H * 0.02, D * 0.05, F.circuit, 0)
  } },

  'crew-rest-module': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H, D), n = Math.max(2, Math.min(5, Math.round(W / Math.max(0.8, H * 0.9)))), w = W / n
    const t = b * 0.03
    k.box(0, 0, -D * 0.48, W, H, D * 0.04, main(F.greyLight), t * 0.3)
    k.box(0, -H * 0.48, 0, W, H * 0.04, D, F.grey, t * 0.3)
    k.box(0, H * 0.48, 0, W, H * 0.04, D, main(F.greyLight), t * 0.3)
    for (let i = 0; i <= n; i++) k.box(-W / 2 + i * w + (i === 0 ? t : i === n ? -t : 0), 0, 0, t * 2, H * 0.96, D * 0.98, main(F.white), t * 0.5)
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * w - W / 2
      k.box(x, -H * 0.36, -D * 0.04, w * 0.88, H * 0.14, D * 0.88, F.grey, b * 0.02)
      k.box(x, -H * 0.24, -D * 0.04, w * 0.86, H * 0.12, D * 0.86, F.fabricLight, b * 0.06)
      k.box(x, -H * 0.13, -D * 0.36, w * 0.6, H * 0.11, D * 0.2, F.white, b * 0.05)
      k.box(x, -H * 0.17, D * 0.14, w * 0.84, H * 0.04, D * 0.46, F.blue, b * 0.02)
      // Curtain drawn to one side on its rail; reading light and vent.
      k.box(x, H * 0.43, D * 0.46, w * 0.9, H * 0.025, D * 0.02, F.alu, 0)
      for (let q = 0; q < 5; q++) k.cyl(x - w * 0.42 + q * w * 0.045, -H * 0.42, D * 0.46, w * 0.026, H * 0.84, F.fabric, 8, 0)
      k.box(x + w * 0.2, H * 0.3, -D * 0.44, w * 0.24, H * 0.1, D * 0.06, F.greyDark)
      k.aim(x + w * 0.12, H * 0.3, -D * 0.4, [0, 0, 1], () => k.cyl(0, 0, 0, b * 0.03, D * 0.02, F.lens, 12))
    }
    k.box(0, H * 0.485, D * 0.485, W * 0.98, H * 0.02, D * 0.02, F.circuit, 0)
    for (const s of [-1, 1]) k.box(s * W * 0.46, -H * 0.2, D * 0.49, b * 0.1, H * 0.04, D * 0.02, F.steel)
  } },

  'cargo-container': { kind: 'front', build(k, W, H, D) {
    // Lower-deck container: the lower outboard corner (-X) is cut to follow the hull.
    const c = Math.min(W * 0.24, H * 0.36), t = Math.min(W, H, D) * 0.03
    const out: [number, number][] = [[W / 2 - t, -H / 2 + t * 2], [W / 2 - t, H / 2 - t], [-W / 2 + t, H / 2 - t], [-W / 2 + t, -H / 2 + c + t], [-W / 2 + c, -H / 2 + t * 2]]
    k.prism(out, -D / 2 + t, D / 2 - t, main(F.alu), t * 0.3)
    // Extruded edge frame on both ends and along the corners.
    const frame: [number, number][] = [[W / 2 - t, -H / 2 + t], [W / 2 - t, H / 2 - t], [-W / 2 + t, H / 2 - t], [-W / 2 + t, -H / 2 + c], [-W / 2 + c - t * 0.3, -H / 2 + t]]
    for (const z of [-1, 1]) for (let i = 0; i < 5; i++) {
      const a = frame[i], q = frame[(i + 1) % 5], len = Math.hypot(q[0] - a[0], q[1] - a[1])
      k.turn('z', Math.atan2(q[1] - a[1], q[0] - a[0]) * 180 / Math.PI, () => k.box(0, 0, 0, len + t, t * 2, t * 2, F.aluDark, t * 0.3), (a[0] + q[0]) / 2, (a[1] + q[1]) / 2, z * (D / 2 - t))
    }
    for (const [x, y] of frame) k.box(x, y, 0, t * 2, t * 2, D, F.aluDark, t * 0.3)
    k.box(W * 0.0 + c * 0.5 - t * 0.5, -H / 2 + t * 0.75, 0, W - c - t, t * 1.5, D, F.steel, t * 0.3)
    // Panel ribs on the roof and the inboard side, rivet rows.
    for (let i = 0; i < 6; i++) {
      const z = D * 0.8 * ((i + 0.5) / 6 - 0.5)
      k.box(W / 2 - t * 0.8, 0, z, t * 0.6, H * 0.86, t * 0.9, F.alu, t * 0.15)
      k.box(0, H / 2 - t * 0.8, z, W * 0.9, t * 0.6, t * 0.9, F.alu, t * 0.15)
    }
    // Door: roller curtain with straps and buckles.
    const dw = W - c * 0.5 - t * 6, dx = c * 0.2
    k.box(dx, t, D / 2 - t * 0.8, dw, H * 0.84, t * 0.8, F.white, t * 0.2)
    for (let i = 0; i < 7; i++) k.box(dx, -H * 0.36 + i * H * 0.12 + t, D / 2 - t * 0.3, dw, t * 0.35, t * 0.3, F.greyLight, 0)
    for (const q of [-0.32, 0, 0.32]) {
      k.box(dx + dw * q, t, D / 2 - t * 0.2, W * 0.03, H * 0.84, t * 0.3, F.strap, 0)
      k.box(dx + dw * q, -H * 0.32, D / 2 - t * 0.1, W * 0.05, H * 0.06, t * 0.5, F.steel, t * 0.1)
    }
    k.box(0, H / 2 - t * 3, D / 2 - t * 0.2, W * 0.5, t * 1.2, t * 0.3, F.circuit, 0)
  } },

  'slide-pack': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H, D)
    k.prism(roundRect(W * 0.98, H * 0.78, b * 0.24, 5, 0, H * 0.08), -D * 0.5, D * 0.3, main(F.greyLight), b * 0.14)
    k.prism(roundRect(W * 0.84, H * 0.62, b * 0.2, 5, 0, H * 0.08), D * 0.2, D * 0.44, main(F.white), b * 0.1)
    // Lacing down the cover, release cable, gauge window.
    for (let i = 0; i < 9; i++) {
      const x = W * 0.72 * (i / 8 - 0.5)
      k.turn('z', i % 2 ? 35 : -35, () => k.box(0, 0, 0, W * 0.012, H * 0.13, D * 0.02, F.webbing, 0), x, H * 0.02, D * 0.445)
      k.aim(x, H * 0.02 + (i % 2 ? 1 : -1) * H * 0.055, D * 0.435, [0, 0, 1], () => k.cyl(0, 0, 0, b * 0.025, D * 0.02, F.brass, 10))
    }
    k.box(0, H * 0.2, D * 0.44, W * 0.2, H * 0.06, D * 0.02, F.circuit, b * 0.01)
    gauge(k, W * 0.34, H * 0.28, D * 0.28, [0, 0, 1], b * 0.1)
    // Inflation bottle, girt and girt bar below.
    k.aim(-W * 0.3, -H * 0.32, 0, [1, 0, 0], () => k.lathe([...domeUp(b * 0.12, b * 0.16, 0, 5), ...dome(W * 0.36, b * 0.16, W * 0.36 + b * 0.12, 5)], F.alu, 20))
    k.aim(W * 0.06 + b * 0.1, -H * 0.32, 0, [1, 0, 0], () => k.cyl(0, 0, 0, b * 0.06, W * 0.1, F.brass, 6, 0, true))
    k.box(0, -H * 0.41, -D * 0.1, W * 0.7, H * 0.1, D * 0.06, F.yellow, 0)
    k.aim(-W * 0.48, -H * 0.47, -D * 0.1, [1, 0, 0], () => k.cyl(0, 0, 0, b * 0.05, W * 0.96, F.steel, 14))
    for (const s of [-1, 1]) k.box(s * W * 0.46, -H * 0.46, -D * 0.1, W * 0.05, H * 0.08, D * 0.16, F.steelDark)
    for (const s of [-1, 1]) k.box(s * W * 0.34, H * 0.4, -D * 0.1, W * 0.06, H * 0.2, D * 0.3, F.strap, b * 0.01)
  } },

  'life-vest': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H), q = Math.min(D, b) * 0.3
    // Two air chambers around the neck opening, waist strap, inflator and light.
    for (const s of [-1, 1]) {
      k.prism(roundRect(W * 0.4, H * 0.9, W * 0.16, 6, s * W * 0.28, -H * 0.04), -D * 0.42, D * 0.28, main(F.yellow), q * 0.9)
      k.box(s * W * 0.28, -H * 0.28, D * 0.28, W * 0.28, H * 0.02, D * 0.04, F.orange, 0)
      k.rod([[s * W * 0.16, H * 0.2, D * 0.3], [s * W * 0.14, -H * 0.06, D * 0.36], [s * W * 0.2, -H * 0.16, D * 0.36]], b * 0.02, F.red, 8)
      k.cyl(s * W * 0.2, -H * 0.4, D * 0.3, b * 0.035, H * 0.18, F.steel, 12)
      k.box(s * W * 0.2, -H * 0.2, D * 0.32, b * 0.09, H * 0.05, D * 0.18, F.red)
    }
    k.prism(roundRect(W * 0.7, H * 0.2, H * 0.08, 5, 0, H * 0.4), -D * 0.42, D * 0.2, main(F.yellow), q * 0.6)
    k.box(0, -H * 0.1, D * 0.34, W * 0.98, H * 0.06, D * 0.06, F.webbing, 0)
    k.box(0, -H * 0.1, D * 0.4, W * 0.14, H * 0.1, D * 0.16, F.black, b * 0.02)
    k.box(W * 0.3, H * 0.2, D * 0.3, W * 0.09, H * 0.06, D * 0.1, F.lens)
    k.box(W * 0.3, H * 0.14, D * 0.29, W * 0.06, H * 0.08, D * 0.06, F.circuit)
    k.rod([[W * 0.3, H * 0.1, D * 0.3], [W * 0.36, -H * 0.2, D * 0.32], [W * 0.3, -H * 0.36, D * 0.3]], b * 0.008, F.black, 5)
  } },

  // Bins drawn to the planning cross-sections (BIN_OUTLINES). Side bins face the aisle; centre bins
  // keep the cabin axes, with their doors on both outboard faces.
  'overhead-bin-a330': { kind: 'front', face: 'aisle', limit: 9000, build(k, W, H, D) {
    outlineBin(k, W, H, D, BIN_OUTLINES['overhead-bin-a330'], { faces: [[3, 18]], door: 1.52, psu: [1, 3], light: [3] })
  } },
  'centre-bin-a330': { kind: 'front', face: '+z', limit: 9000, build(k, W, H, D) {
    outlineBin(k, W, H, D, BIN_OUTLINES['centre-bin-a330'], { faces: [[7, 14], [19, 26]], door: 1.52, psu: [32, 1], light: [6, 27] })
  } },
  'overhead-bin-777': { kind: 'front', face: 'aisle', limit: 9000, build(k, W, H, D) {
    outlineBin(k, W, H, D, BIN_OUTLINES['overhead-bin-777'], { faces: [[0, 5]], door: 1.52, light: [0] })
  } },
  'centre-bin-777': { kind: 'front', face: '+z', limit: 9000, build(k, W, H, D) {
    // Two bins back to back under a common top.
    const right = BIN_OUTLINES['centre-bin-777']
    const left = [...right].reverse().map(([u, v]) => [1 - u, v] as const)
    outlineBin(k, W, H, D, right, { faces: [[4, 7]], door: 1.52, light: [6] })
    outlineBin(k, W, H, D, left, { faces: [[right.length - 1 - 7, right.length - 1 - 4]], door: 1.52, light: [right.length - 1 - 6] })
    k.box(0, H * 0.49, 0, W * 0.999, H * 0.02, D * 0.16, F.grey, 0)
  } },
}

// ---------- Flight deck ----------
//
// Housings fill the boxes of the flight-deck components. A face that carries panel pictures stays
// flat and flush with its box, so every picture keeps its place and is still the first thing a
// click reaches. Shapes are typical of their kind; place and size come from the components.

/** Points on a circular arc around (cx, cy), from a0 to a1 degrees. */
function arcPoints(cx: number, cy: number, r: number, a0: number, a1: number, n = 4): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as [number, number]
  })
}

/** A side section of [z, y] points, extruded across the width from x0 to x1. */
function acrossX(k: SolidKit, section: [number, number][], x0: number, x1: number, f: Finish, bevel: number) {
  k.turn('y', -90, () => k.prism(section, -x1, -x0, f, bevel))
}

/** A plan of [x, z] points, extruded upwards from y0 to y1. */
function upY(k: SolidKit, plan: [number, number][], y0: number, y1: number, f: Finish, bevel: number) {
  k.turn('x', 90, () => k.prism(plan, -y1, -y0, f, bevel))
}

/** The same outline drawn `by` closer to the middle of its bounds on every side. */
function insetOutline(points: [number, number][], by: number): [number, number][] {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const sx = 1 - (2 * by) / (x1 - x0), sy = 1 - (2 * by) / (y1 - y0)
  return points.map(([x, y]) => [(x0 + x1) / 2 + (x - (x0 + x1) / 2) * sx, (y0 + y1) / 2 + (y - (y0 + y1) / 2) * sy])
}

/** Anti-glare finish of coamings, and the painted finish of panels, stands and their trim. */
const DECK = {
  antiGlare: fin('#2b3035', 0.86, 0.02),
  panel: fin('#4a535b', 0.62, 0.06),
  trim: fin('#5b646c', 0.55, 0.1),
  cushion: fin('#565f6b', 0.93, 0),
  grip: fin('#1d2023', 0.62, 0.02),
  spool: fin('#d5d6d0', 0.5, 0.02),
  boot: fin('#c3c7c6', 0.8, 0),
} as const

/** Side section of an instrument panel between heights h0 and h1: flat face at `face`, rounded lower edge, stepped back. */
function panelSection(D: number, h0: number, h1: number, face = D / 2): [number, number][] {
  const h = h1 - h0, back = -D / 2, depth = face - back
  const rb = Math.min(h * 0.16, depth * 0.24), c = Math.min(h, depth) * 0.03
  return [
    [face, h0 + rb], [face, h1 - c], [face - c, h1], [face - depth * 0.55, h1], [back, h1 - h * 0.2],
    [back, h0 + h * 0.06], [back + depth * 0.12, h0], ...arcPoints(face - rb, h0 + rb, rb, 270, 360, 4).slice(0, -1),
  ]
}

/**
 * Instrument panel housing. Its face (+Z) carries the panel pictures and stays flat. With `lower`, the
 * outer panels end at that share of the height from the top, and the knee panels under them are set back;
 * the centre panel keeps the full height between x0 and x1 (shares of the width, from the left as seen).
 */
function panelHousing(k: SolidKit, W: number, H: number, D: number, lower?: { share: number; x0: number; x1: number }) {
  const body = main(DECK.panel), b = Math.min(H, D) * 0.05
  if (!lower) return acrossX(k, panelSection(D, -H / 2, H / 2), -W / 2, W / 2, body, b)
  const cut = H / 2 - H * lower.share, xa = -W / 2 + W * lower.x0, xb = -W / 2 + W * lower.x1
  acrossX(k, panelSection(D, cut, H / 2), -W / 2, W / 2, body, b)
  acrossX(k, panelSection(D, -H / 2, H / 2), xa, xb, body, b)
  for (const [x0, x1] of [[-W / 2, xa], [xb, W / 2]]) acrossX(k, panelSection(D, -H / 2, cut + H * 0.03, D / 2 - D * 0.42), x0 + b, x1 - b, body, b)
}

/** Glareshield side section: flat face at +Z, rounded aft edge, top falling towards the windshield, hooded underside. */
function glareshieldSection(H: number, D: number): [number, number][] {
  const r = Math.min(H * 0.34, D * 0.2), c = Math.min(H, D) * 0.035, f = D / 2, b = -D / 2, t = H / 2, u = -H / 2
  return [[f, u + c], ...arcPoints(f - r, t - r, r, 0, 90, 6), [b + D * 0.3, t - H * 0.12], [b, t - H * 0.24],
    [b, u + H * 0.32], [f - D * 0.34, u + H * 0.32], [f - D * 0.12, u + H * 0.04], [f - c, u]]
}

/** Aisle stand on its plan ([x, z], +Z aft): flat top for the panel pictures, dark toe recess at the floor. */
function aisleStand(k: SolidKit, plan: [number, number][], W: number, H: number, D: number) {
  const kick = Math.min(H * 0.1, 0.07), m = Math.min(W, D)
  upY(k, plan, -H / 2 + kick, H / 2, main(DECK.panel), Math.min(m * 0.03, H * 0.05))
  upY(k, insetOutline(plan, Math.min(m * 0.05, 0.025)), -H / 2, -H / 2 + kick + 0.004, F.black, 0.003)
}

/**
 * Outline of the 787 control stand and aisle stand, traced from the silhouette of the centre control
 * stand picture (deck-pedestal): u across from the captain's side, v from the forward end.
 */
const STAND_787: [number, number][] = [[0.04, 0], [0.009, 0.006], [0.009, 0.189], [0.079, 0.357], [0.079, 0.83], [0.084, 0.86],
  [0.096, 0.881], [0.126, 0.91], [0.166, 0.937], [0.205, 0.956], [0.25, 0.971], [0.298, 0.983], [0.351, 0.992], [0.427, 1], [0.572, 1],
  [0.617, 0.996], [0.69, 0.985], [0.735, 0.975], [0.79, 0.957], [0.823, 0.943], [0.871, 0.913], [0.898, 0.888], [0.916, 0.859],
  [0.921, 0.837], [0.922, 0.353], [0.993, 0.186], [0.993, 0.007], [0.965, 0]]

/** Plan of a lever grip around (cx, cz): concave front and back faces. */
function gripPlan(cx: number, cz: number, w: number, d: number, n = 6): [number, number][] {
  const out: [number, number][] = [], cv = d * 0.14
  for (let i = 0; i <= n; i++) out.push([cx - w / 2 + (w * i) / n, cz + d / 2 - cv * Math.sin((Math.PI * i) / n)])
  for (let i = 0; i <= n; i++) out.push([cx + w / 2 - (w * i) / n, cz - d / 2 + cv * Math.sin((Math.PI * i) / n)])
  return out
}

/**
 * Boeing thrust levers: arm from the slot, grip with the autothrottle disconnect switch at its outboard end, and the
 * reverse thrust lever with its smaller grip forward. 787 grips are spools (centre control stand picture); 777 grips
 * are flat paddles (FCOM 1.23.1).
 */
function boeingThrustLevers(k: SolidKit, W: number, H: number, D: number, grip: 'spool' | 'paddle') {
  const sw = W * 0.44, rm = Math.min(H * 0.12, D * 0.11, sw * 0.3), zm = D / 2 - rm * 1.1, ym = H / 2 - rm
  for (const s of [-1, 1]) {
    const xm = s * (W / 2 - W * 0.04 - sw / 2), xr = s * W * 0.16
    k.rod([[xm, -H / 2, D / 2 - rm * 0.5], [xm, ym - rm * 1.2, zm]], rm * 0.4, F.steelDark, 8, H * 0.1)
    if (grip === 'spool') spool(k, xm, ym, zm, sw, rm, DECK.spool)
    else k.box(xm, ym, zm, sw, rm * 2, rm * 1.1, DECK.spool, rm * 0.35)
    k.aim(s * (W / 2 - W * 0.04), ym, zm, [s, 0, 0], () => k.cyl(0, 0, 0, rm * 0.45, W * 0.04, F.black, 10))
    k.rod([[xr, ym - rm * 0.6, zm - rm], [xr, ym - rm * 0.2, -D * 0.1], [xr, H / 2 - rm * 1.6, -D / 2 + rm * 1.4]], rm * 0.26, F.chrome, 6, D * 0.12)
    if (grip === 'spool') spool(k, xr, H / 2 - rm * 1.6, -D / 2 + rm * 0.75, sw * 0.62, rm * 0.75, DECK.spool)
    else k.box(xr, H / 2 - rm * 1.6, -D / 2 + rm * 0.75, sw * 0.62, rm * 1.4, rm * 1.5, DECK.spool, rm * 0.25)
  }
}

/** Spool-shaped grip along X: flared ends, waisted middle. */
function spool(k: SolidKit, x: number, y: number, z: number, len: number, r: number, f: Finish) {
  k.at(x, y, z, () => k.turn('z', -90, () => k.lathe([[-len / 2, 0], [-len / 2, r * 0.86], [-len / 2 + len * 0.08, r], [-len * 0.22, r * 0.8],
    [len * 0.22, r * 0.8], [len / 2 - len * 0.08, r], [len / 2, r * 0.86], [len / 2, 0]], f, 16)))
}

const deckFamilies: Record<string, Family> = {
  'screen-bezel': { kind: 'front', build(k, W, H, D) {
    const b = Math.min(W, H), t = b * 0.07
    for (const s of [-1, 1]) {
      k.box(s * (W - t) / 2, 0, D * 0.36, t, H, D * 0.28, main(F.greyDark), Math.min(t, D) * 0.14)
      k.box(0, s * (H - t) / 2, D * 0.36, W - t * 1.9, t, D * 0.28, main(F.greyDark), Math.min(t, D) * 0.14)
      for (const y of [-1, 1]) k.aim(s * (W / 2 - t * 0.5), y * (H / 2 - t * 0.5), D * 0.495, [0, 0, 1], () => {
        k.lathe([[0, t * 0.24], [D * 0.006, t * 0.2], [D * 0.006, 0]], F.steelDark, 12)
      })
    }
    k.box(0, 0, D * 0.3, W - t * 1.8, H - t * 1.8, D * 0.24, F.glass, 0)
    k.box(0, 0, D * 0.415, W - t * 2.0, H - t * 2.0, D * 0.02, F.glass, t * 0.1)
    k.box(0, -H * 0.5 + t * 0.5, D * 0.492, W * 0.2, t * 0.2, D * 0.02, F.circuit, 0)
    // Housing with cooling slots and rear connectors.
    k.box(0, 0, -D * 0.12, W * 0.92, H * 0.92, D * 0.68, F.anodised, b * 0.02)
    for (let i = 0; i < 6; i++) {
      for (const s of [-1, 1]) k.box(s * W * 0.46, H * 0.12 * (i - 2.5), -D * 0.12, W * 0.006, H * 0.05, D * 0.4, F.hole, 0)
      k.box(W * 0.13 * (i - 2.5), H * 0.46, -D * 0.12, W * 0.06, H * 0.006, D * 0.4, F.hole, 0)
    }
    for (const s of [-1, 1]) connector(k, s * W * 0.22, 0, -D * 0.46, [0, 0, -1], Math.min(b * 0.06, D * 0.2), D * 0.04)
  } },

  sidestick: { kind: 'front', build(k, W, H, D) {
    // Console base, rubber boot, shaped grip with trigger and button.
    k.box(0, -H * 0.46, 0, W, H * 0.08, D, main(F.grey), Math.min(W, D) * 0.06)
    k.lathe([[-H * 0.42, W * 0.44], [-H * 0.36, W * 0.4], [-H * 0.33, W * 0.43], [-H * 0.28, W * 0.33], [-H * 0.25, W * 0.35], [-H * 0.2, W * 0.24], [-H * 0.17, W * 0.25], [-H * 0.13, W * 0.16], [-H * 0.13, 0]], F.rubber, 24, false, 0, 0, 0)
    band(k, -H * 0.41, W * 0.42, H * 0.025, F.circuit, 0.05)
    k.at(0, 0, 0, () => {
      // Grip: stacked oval rings leaning forward (-Z).
      const rows: [number, number, number, number][] = [[-0.16, 0.17, 0.2, 0], [-0.1, 0.19, 0.24, 0.0], [0, 0.17, 0.22, -0.02], [0.1, 0.18, 0.25, -0.05], [0.2, 0.19, 0.27, -0.09], [0.28, 0.2, 0.28, -0.12], [0.36, 0.19, 0.25, -0.15], [0.42, 0.13, 0.16, -0.17], [0.44, 0.01, 0.01, -0.175]]
      const n = 18
      const ids = rows.map(([y, rx, rz, z], i) => Array.from({ length: n }, (_, j) => {
        const a = (j / n) * Math.PI * 2, up = i > 6 ? 1.4 : i === 0 ? -0.4 : 0.12
        return k.vert(W * rx * 1.5 * Math.cos(a), H * y, D * (z + rz * 1.15 * Math.sin(a)), Math.cos(a), up, Math.sin(a), F.black)
      }))
      for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) k.quad(ids[i][j], ids[i][(j + 1) % n], ids[i + 1][(j + 1) % n], ids[i + 1][j])
    })
    // Hand rest, take-over button (facing the pilot), trigger in front.
    k.at(0, -H * 0.12, 0, () => k.turn('x', -90, () => k.prism(roundRect(W * 0.8, D * 0.66, W * 0.2, 5, 0, -D * 0.04), 0, H * 0.04, F.black, H * 0.012)))
    k.aim(0, H * 0.37, D * 0.1, [0, 0.5, 1], () => {
      k.cyl(0, 0, 0, W * 0.11, D * 0.05, F.greyDark, 18)
      k.cyl(0, D * 0.04, 0, W * 0.08, D * 0.05, F.red, 18)
    })
    k.box(0, H * 0.26, -D * 0.42, W * 0.16, H * 0.14, D * 0.1, F.greyDark, W * 0.04)
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.bolt(x * W * 0.43, -H * 0.42, z * D * 0.43, W * 0.03, F.steel, H * 0.01)
  } },

  'control-column': { kind: 'front', build(k, W, H, D) {
    // Floor boot, column, hub and two-horn wheel facing the pilot.
    const b = Math.min(W, D)
    k.prism(roundRect(Math.min(W * 0.6, D * 1.2), H * 0.01, 0.0005, 1, 0, -H * 0.495), -D * 0.5, D * 0.5, F.grey, 0.0002)
    k.lathe([[-H * 0.49, b * 0.4], [-H * 0.45, b * 0.36], [-H * 0.43, b * 0.4], [-H * 0.39, b * 0.28], [-H * 0.36, b * 0.3], [-H * 0.31, b * 0.2], [-H * 0.31, 0]], F.rubber, 22)
    k.rod([[0, -H * 0.34, 0], [0, H * 0.12, 0], [0, H * 0.34, -D * 0.12]], b * 0.14, main(F.greyDark), 14, H * 0.2)
    band(k, -H * 0.28, b * 0.15, H * 0.04, F.circuit, 0.1)
    k.aim(0, H * 0.34, -D * 0.2, [0, 0, 1], () => {
      k.lathe([[0, b * 0.22], [D * 0.18, b * 0.24], [D * 0.28, b * 0.2], [D * 0.3, 0]], main(F.greyDark), 22)
    })
    k.box(0, H * 0.34, D * 0.14, W * 0.3, H * 0.1, D * 0.16, F.greyDark, b * 0.05)
    k.box(0, H * 0.34, D * 0.23, W * 0.18, H * 0.055, D * 0.03, F.black, b * 0.02)
    const g = Math.min(D * 0.11, W * 0.055)
    for (const s of [-1, 1]) {
      k.rod([[s * W * 0.1, H * 0.34, D * 0.12], [s * W * 0.3, H * 0.315, D * 0.14], [s * W * 0.44, H * 0.31, D * 0.16]], g * 0.95, F.greyDark, 12, W * 0.1)
      k.rod([[s * W * 0.43, H * 0.28, D * 0.16], [s * W * 0.445, H * 0.36, D * 0.17], [s * W * 0.415, H * 0.46, D * 0.18]], g, F.black, 14, H * 0.05)
      k.ball(s * W * 0.414, H * 0.46, D * 0.18, g * 1.1, g * 1.0, g * 1.15, F.black, 14, 8)
      // Trim switch on the outboard horn, push-to-talk behind.
      k.box(s * W * 0.405, H * 0.465, D * 0.18 + g * 0.9, g * 0.6, H * 0.016, g * 0.7, F.greyLight, g * 0.1)
      k.box(s * W * 0.43, H * 0.4, D * 0.17 - g, g * 0.7, H * 0.04, g * 0.6, F.grey, g * 0.1)
    }
    k.box(0, H * 0.415, D * 0.08, W * 0.14, H * 0.05, D * 0.02, F.alu, b * 0.01)
    k.box(0, H * 0.452, D * 0.07, W * 0.16, H * 0.02, D * 0.06, F.steel, b * 0.01)
  } },

  'rudder-pedals': { kind: 'front', build(k, W, H, D) {
    // Two pedals on hanging arms from a cross shaft, with adjusting mechanism.
    const b = Math.min(W, H, D)
    k.aim(-W * 0.48, H * 0.36, -D * 0.3, [1, 0, 0], () => k.pin(0, 0, 0, b * 0.07, W * 0.96, F.steel))
    for (const s of [-1, 1]) {
      const x = s * W * 0.26
      k.beginJoint(s < 0 ? 'left' : 'right', [x, H * 0.36, -D * 0.3])
      k.rod([[x, H * 0.36, -D * 0.3], [x, -H * 0.02, -D * 0.24], [x, -H * 0.32, -D * 0.02]], b * 0.06, main(F.alu), 12, b * 0.4)
      k.aim(x - b * 0.12, H * 0.36, -D * 0.3, [1, 0, 0], () => k.cyl(0, 0, 0, b * 0.12, b * 0.24, main(F.castLight), 18))
      // Pedal plate with grip ribs, heel rest and toe brake linkage.
      k.turn('x', -28, () => {
        k.prism(roundRect(W * 0.36, H * 0.7, W * 0.05, 4), -D * 0.04, D * 0.04, main(F.aluDark), D * 0.015)
        for (let i = 0; i < 6; i++) k.box(0, H * (0.26 - i * 0.1), D * 0.05, W * 0.3, H * 0.03, D * 0.04, F.rubber, H * 0.008)
        k.box(0, -H * 0.33, D * 0.1, W * 0.36, H * 0.05, D * 0.2, main(F.aluDark), H * 0.015)
        k.box(0, -H * 0.355, D * 0.1, W * 0.3, H * 0.02, D * 0.16, F.rubber, 0)
      }, x, -H * 0.04, D * 0.12)
      k.rod([[x + W * 0.1, H * 0.2, D * 0.02], [x + W * 0.1, H * 0.05, -D * 0.34], [x + W * 0.1, -H * 0.3, -D * 0.36]], b * 0.03, F.steel, 8)
      k.aim(x + W * 0.1, -H * 0.36, -D * 0.36, [0, 1, 0], () => k.cyl(0, 0, 0, b * 0.07, H * 0.16, F.anodised, 14))
      k.box(x, H * 0.36, -D * 0.12, b * 0.12, b * 0.04, D * 0.02, F.circuit, 0)
      k.aim(x, 0, 0, [0, 1, 0], () => k.lathe([[0, b * 0.058], [0, b * 0.07], [H * 0.05, b * 0.07], [H * 0.05, b * 0.058]], F.circuit, 14, false, 0, H * 0.14, -D * 0.262))
      k.endJoint()
    }
    k.box(0, H * 0.36, -D * 0.4, W * 0.2, H * 0.24, D * 0.2, main(F.castLight), b * 0.06)
    k.box(0, -H * 0.47, 0, W * 0.96, H * 0.06, D, F.greyDark, b * 0.02)
    k.box(0, H * 0.47, -D * 0.36, W * 0.7, H * 0.06, D * 0.28, F.alu, b * 0.02)
  } },

  'throttle-quadrant': { kind: 'front', build(k, W, H, D) {
    // Pedestal box with an arched top, two lever slots and two thrust levers. The pilot sits at +Z.
    const n = 10, arch: [number, number][] = [[D * 0.5, -H * 0.5]]
    const topAt = (z: number) => H * 0.1 + H * 0.12 * (1 - (z / (D * 0.5)) ** 2)
    for (let i = 0; i <= n; i++) { const z = D * (0.5 - i / n); arch.push([z, topAt(z)]) }
    arch.push([-D * 0.5, -H * 0.5])
    k.turn('y', -90, () => k.prism(arch, -W * 0.5, W * 0.5, main(F.grey), Math.min(W, D) * 0.02))
    for (const s of [-1, 1]) {
      const x = s * W * 0.12
      for (let i = 0; i < 8; i++) {
        const z = D * 0.72 * ((i + 0.5) / 8 - 0.5), y = topAt(z), a = Math.atan2(topAt(z + 0.001) - topAt(z - 0.001), 0.002)
        k.turn('x', -a * 180 / Math.PI, () => k.box(0, 0, 0, W * 0.045, H * 0.012, D * 0.1, F.hole, 0), x, y, z)
        for (const q of [-1, 1]) if (i % 2) k.turn('x', -a * 180 / Math.PI, () => k.box(0, 0, 0, W * 0.07, H * 0.008, D * 0.012, F.white, 0), x + q * W * 0.1, y, z)
      }
      // Lever: arm and shaped knob across the pedestal.
      k.turn('x', -16, () => {
        k.box(0, H * 0.14, 0, W * 0.035, H * 0.3, D * 0.07, F.alu, W * 0.01)
        k.aim(0, H * 0.3, 0, [1, 0, 0], () => k.lathe([[-W * 0.09, 0], [-W * 0.09, D * 0.06], [-W * 0.075, D * 0.075], [W * 0.075, D * 0.075], [W * 0.09, D * 0.06], [W * 0.09, 0]], F.black, 16))
        k.box(0, H * 0.27, D * 0.1, W * 0.1, H * 0.03, D * 0.06, F.greyDark, W * 0.015)
        k.aim(s * W * 0.095, H * 0.3, 0, [s, 0, 0], () => k.cyl(0, 0, 0, D * 0.03, W * 0.03, F.red, 12))
      }, x, topAt(0) - H * 0.04, -D * 0.02)
      // Side trim wheels.
      k.aim(s * W * 0.42, topAt(0) - H * 0.14, 0, [s, 0, 0], () => {
        k.lathe([[-W * 0.035, 0], [-W * 0.035, D * 0.23], [-W * 0.02, D * 0.245], [W * 0.02, D * 0.245], [W * 0.035, D * 0.23], [W * 0.035, 0]], F.black, 32)
        k.around(24, () => k.box(0, 0, D * 0.245, D * 0.02, W * 0.05, D * 0.014, F.greyDark, 0))
        k.lathe([[0, D * 0.24], [W * 0.005, D * 0.251], [W * 0.01, D * 0.24]], F.white, 32)
      })
    }
    k.box(0, -H * 0.06, D * 0.5, W * 0.7, H * 0.03, D * 0.016, F.circuit, 0)
    k.box(0, -H * 0.28, D * 0.5, W * 0.8, H * 0.3, D * 0.014, F.greyDark, 0)
    for (const s of [-1, 1]) k.aim(s * W * 0.2, -H * 0.28, D * 0.5, [0, 0, 1], () => k.cyl(0, 0, 0, W * 0.04, D * 0.02, F.black, 14))
  } },
  glareshield: { kind: 'front', soft: true, build(k, W, H, D) {
    // Anti-glare coaming over the instrument panel. The face towards the pilots carries the glareshield
    // panels; the aft edge is rounded, the top falls towards the windshield and the lip hoods the displays.
    acrossX(k, glareshieldSection(H, D), -W / 2, W / 2, main(DECK.antiGlare), Math.min(H, D) * 0.18)
  } },

  'panel-housing': { kind: 'front', soft: true, build(k, W, H, D) { panelHousing(k, W, H, D) } },

  // A320 main instrument panel: the outer panels end at 49.6 % of the height and the centre panel spans
  // 35.2-68.2 % of the width, as the panel photograph on the forward station (deck-forward-station) shows.
  'panel-housing-a320': { kind: 'front', soft: true, build(k, W, H, D) { panelHousing(k, W, H, D, { share: 0.496, x0: 0.352, x1: 0.682 }) } },

  pedestal: { kind: 'front', soft: true, build(k, W, H, D) { aisleStand(k, roundRect(W, D, Math.min(W, D) * 0.06, 3), W, H, D) } },

  'pedestal-787': { kind: 'front', soft: true, build(k, W, H, D) {
    aisleStand(k, STAND_787.map(([u, v]) => [(u - 0.5) * W, (v - 0.5) * D] as [number, number]), W, H, D)
  } },

  'overhead-housing': { kind: 'front', face: '-y', soft: true, build(k, W, H, D) {
    // Overhead panel: face plate towards the pilots for the panel pictures, housing set in above it.
    const t = Math.min(D * 0.3, 0.025)
    k.box(0, 0, D / 2 - t / 2, W, H, t, main(DECK.trim), t * 0.4)
    k.box(0, 0, -t / 2, W * 0.95, H * 0.97, D - t, main(DECK.panel), Math.min(W, H, D) * 0.12)
  } },

  'pilot-seat': { kind: 'front', face: '-x', build(k, W, H, D) {
    // Pilot seat as drawn in the A320 TTM (25 p.21) and the 777 FCOM (1.50.16): floor tracks, base,
    // seat pan, reclined backrest with headrest and harness, and an armrest on each side.
    const cushion = main(DECK.cushion), y0 = -H / 2
    for (const s of [-1, 1]) k.box(s * W * 0.3, y0 + H * 0.012, 0, W * 0.07, H * 0.024, D, F.alu, H * 0.004)
    k.prism([[-W * 0.3, y0 + H * 0.024], [W * 0.3, y0 + H * 0.024], [W * 0.22, y0 + H * 0.3], [-W * 0.22, y0 + H * 0.3]], -D * 0.3, D * 0.22, F.greyDark, H * 0.01)
    k.box(0, y0 + H * 0.33, D * 0.02, W * 0.6, H * 0.07, D * 0.62, F.grey, H * 0.012)
    k.box(0, y0 + H * 0.41, D * 0.07, W * 0.84, H * 0.1, D * 0.86, cushion, H * 0.035)
    k.turn('x', -10, () => {
      k.box(0, H * 0.22, 0, W * 0.86, H * 0.44, D * 0.18, cushion, H * 0.04)
      k.box(0, H * 0.22, -D * 0.1, W * 0.8, H * 0.4, D * 0.06, F.greyDark, H * 0.02)
      k.box(0, H * 0.5, D * 0.01, W * 0.5, H * 0.11, D * 0.15, cushion, H * 0.035)
      for (const s of [-1, 1]) k.box(s * W * 0.18, H * 0.27, D * 0.095, W * 0.07, H * 0.34, D * 0.012, F.strap, 0)
    }, 0, y0 + H * 0.43, -D * 0.26)
    for (const s of [-1, 1]) {
      k.box(s * W * 0.455, y0 + H * 0.6, D * 0.06, W * 0.09, H * 0.045, D * 0.5, F.greyDark, H * 0.012)
      k.box(s * W * 0.455, y0 + H * 0.52, -D * 0.17, W * 0.06, H * 0.13, D * 0.07, F.grey, H * 0.008)
    }
  } },

  'thrust-levers-airbus': { kind: 'front', build(k, W, H, D) {
    // Two thrust levers standing in the quadrant slots of the centre stand picture (Airbus AC chapter 10,
    // centre stand): arm leaning forward from its slot, broad grip, and the red instinctive disconnect
    // pushbutton on the outboard side. The slots and detents stay on the picture below.
    const pb = W * 0.025, hw = W * 0.45, hd = D * 0.62, hh = H * 0.36, zg = -D / 2 + hd / 2
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - pb - hw / 2), r = Math.min(hw * 0.13, D * 0.07)
      k.rod([[x, -H / 2, D / 2 - r], [x, -H / 2 + H * 0.34, D * 0.08], [x, H / 2 - hh * 0.6, zg]], r, F.greyDark, 8, H * 0.2)
      upY(k, gripPlan(x, zg, hw, hd), H / 2 - hh, H / 2, DECK.grip, hh * 0.22)
      k.box(s * (W / 2 - pb / 2), H / 2 - hh * 0.48, zg, pb, hh * 0.42, hd * 0.3, F.red, 0)
    }
  } },

  'thrust-levers-787': { kind: 'front', build(k, W, H, D) { boeingThrustLevers(k, W, H, D, 'spool') } },

  // 777 control stand (FCOM 1.23.1): the thrust levers stand left of the flap lever, between it and the speedbrake.
  'thrust-levers-777': { kind: 'front', soft: true, build(k, W, H, D) { boeingThrustLevers(k, W, H, D, 'paddle') } },

  'airbus-sidestick': { kind: 'front', build(k, W, H, D) {
    // Airbus sidestick as drawn in the A320 TTM (27 p.17) and seen on A330 MSN 1844: pale folded boot in
    // steps, dark grip leaning forward, red takeover pushbutton on top and the trigger at the front.
    const y0 = -H / 2, step = H * 0.055
    for (let i = 0; i < 4; i++) {
      const s = 1 - i * 0.13
      upY(k, roundRect(W * s, D * s, Math.min(W, D) * s * 0.16, 3), y0 + step * i, y0 + step * (i + 1), main(DECK.boot), step * 0.3)
    }
    k.lathe([[y0 + step * 4, W * 0.22], [y0 + step * 4 + H * 0.03, W * 0.2], [y0 + step * 4 + H * 0.05, W * 0.16]], F.rubber, 16)
    const st = pathStations(filletedPath([new THREE.Vector3(0, y0 + step * 4, 0), new THREE.Vector3(0, H * 0.08, -D * 0.03),
      new THREE.Vector3(0, H * 0.27, -D * 0.1)], H * 0.15), Infinity, 5)
    const total = st[st.length - 1].s || 1
    k.sweep(st, (s) => W * (0.17 - 0.035 * Math.sin(Math.PI * Math.min(1, s / total * 1.3))), DECK.grip, 14)
    k.turn('x', -14, () => k.ball(0, 0, 0, W * 0.22, H * 0.13, D * 0.3, DECK.grip, 16, 8), 0, H * 0.36, -D * 0.1)
    k.aim(0, H * 0.455, D * 0.0, [0, 1, 0.35], () => k.cyl(0, 0, 0, W * 0.075, H * 0.035, F.red, 14))
    k.box(0, H * 0.29, -D * 0.36, W * 0.12, H * 0.09, D * 0.09, F.greyDark, W * 0.02)
  } },

  'yoke-column': { kind: 'front', build(k, W, H, D) {
    // Boeing control column as drawn for the 777-300ER (BEA2022-0138 fig. 5): floor boot, column tapering
    // upwards and leaning towards the pilot at the top, and the wheel with two upright horn grips.
    const y0 = -H / 2, t = H / 2, g = Math.min(D * 0.17, W * 0.05)
    k.at(0, y0, 0, () => k.lathe([[0, 0], [0, 0.5], [H * 0.018, 0.48], [H * 0.06, 0.3], [H * 0.085, 0.24], [H * 0.085, 0]], F.rubber, 20), undefined, [W * 0.45, 1, D])
    // Column: a flattened section, deeper fore and aft than across, tapering towards the wheel.
    k.beginJoint('column', [0, y0 + H * 0.05, -D * 0.05])
    const st = pathStations(filletedPath([new THREE.Vector3(0, y0 + H * 0.05, -D * 0.05), new THREE.Vector3(0, t - H * 0.32, -D * 0.04),
      new THREE.Vector3(0, t - H * 0.13, D * 0.14)], H * 0.2), Infinity, 6)
    const total = st[st.length - 1].s || 1
    k.sweep(st, (s, a) => {
      const q = s / total, rx = Math.min(W * 0.085, D * 0.3) * (1 - 0.35 * q), rz = D * (0.42 - 0.22 * q)
      return (rx * rz) / Math.hypot(rz * Math.cos(a), rx * Math.sin(a))
    }, main(F.greyDark), 16)
    const hub = Math.min(W * 0.16, H * 0.07, D * 0.42)
    k.endJoint()
    k.beginJoint('wheel', [0, t - H * 0.12, D * 0.18])
    k.box(0, t - H * 0.12, D * 0.18, W * 0.16, H * 0.07, D * 0.42, F.greyDark, hub * 0.4)
    for (const s of [-1, 1]) {
      k.rod([[s * W * 0.06, t - H * 0.12, D * 0.22], [s * W * 0.28, t - H * 0.14, D * 0.25], [s * W * 0.42, t - H * 0.11, D * 0.27],
        [s * W * 0.44, t - H * 0.05, D * 0.27]], g * 0.85, F.black, 10, W * 0.06)
      k.rod([[s * W * 0.44, t - H * 0.09, D * 0.27], [s * W * 0.435, t - H * 0.03, D * 0.27]], g, DECK.grip, 12)
      k.ball(s * W * 0.43, t - H * 0.03, D * 0.27, g * 1.05, g * 1.1, g * 1.05, DECK.grip, 12, 7)
    }
    k.endJoint()
  } },
}

// ---------- Boeing 737 ----------
//
// Shapes for the 737 MAX cabin and flight deck. Place and size come from the b737 components; the
// outline and arrangement from the sources named on each.

/**
 * The pivoting side bin of the 737 MAX cabin, housing and bucket in one outline, traced from Boeing ACAP
 * D6-38A004 Rev K 2.5.1 (p. 2-22) at the scale of the b737 lining in cabinSections.ts: the bucket bottom from
 * the closeout to the lip, the curved door, the housing face up to the ceiling, then the liner and the bucket's
 * outboard side. Doors span 1.016 m, two of the 0.508 m frame bays.
 */
const BIN_737: BinOutline = [[0.2589, 0.0843], [0.467, 0.0169], [0.6244, 0], [0.7919, 0], [0.9746, 0.0843], [0.9543, 0.1067],
  [0.9188, 0.1124], [0.9137, 0.2191], [0.8325, 0.4719], [0.934, 0.5899], [1, 0.7135], [1, 0.7416], [0.9848, 0.8146],
  [0.934, 0.8202], [0.8173, 0.9494], [0.7919, 1], [0.5076, 1], [0.3579, 0.9017], [0.1548, 0.7612], [0.0457, 0.6657],
  [0.0051, 0.4747], [0, 0.3455], [0.0203, 0.2837], [0.0609, 0.2219], [0.203, 0.1264]]

/**
 * A run of 737 pivoting bins along local X (BIN_737, faces the aisle at +Z): the housing, one moulded bucket per
 * door bay over the bottom and the door (outline points 0-8) with its latch at the top of the door, and the fixed
 * valance over the housing face (points 8-15). Bucket and valance take the component's colour.
 */
function pivotBin737(k: SolidKit, W: number, H: number, D: number) {
  const sec = BIN_737.map(([u, v]) => [(u - 0.5) * D, (v - 0.5) * H] as [number, number])
  const b = Math.min(H, D), n = Math.max(1, Math.round(W / 1.016)), w = W / n
  k.turn('y', -90, () => k.prism(sec, -W * 0.4995, W * 0.4995, F.greyLight, b * 0.01))
  let area = 0
  for (let i = 0; i < sec.length; i++) { const p = sec[i], q = sec[(i + 1) % sec.length]; area += p[0] * q[1] - q[0] * p[1] }
  const out = (i: number) => {
    const p = sec[(i + sec.length - 1) % sec.length], q = sec[(i + 1) % sec.length]
    const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, s = area > 0 ? 1 : -1
    return [s * dy / l, -s * dx / l] as const
  }
  const skin = (a: number, z: number) => {
    const idx = Array.from({ length: z - a + 1 }, (_, i) => a + i)
    return [...idx.map((i) => { const [nx, ny] = out(i); return [sec[i][0] + nx * b * 0.012, sec[i][1] + ny * b * 0.012] as [number, number] }),
      ...[...idx].reverse().map((i) => { const [nx, ny] = out(i); return [sec[i][0] - nx * b * 0.004, sec[i][1] - ny * b * 0.004] as [number, number] })]
  }
  const bucket = skin(0, 8), [lx, ly] = out(8), top = sec[8], below = sec[7]
  const ux = below[0] - top[0], uy = below[1] - top[1], ul = Math.hypot(ux, uy) || 1
  const latch = [top[0] + lx * b * 0.03 + (ux / ul) * b * 0.06, top[1] + ly * b * 0.03 + (uy / ul) * b * 0.06]
  k.turn('y', -90, () => k.prism(skin(8, 15), -W * 0.497, W * 0.497, main(F.white), b * 0.004))
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * w - W / 2
    k.turn('y', -90, () => {
      k.prism(bucket, -w * 0.493, w * 0.493, main(F.white), b * 0.006)
      k.box(latch[0], latch[1], 0, b * 0.035, b * 0.03, Math.min(0.2, w * 0.18), F.greyDark, b * 0.008)
    }, x)
  }
}

/** Plan of a flat lever knob around (cx, cz). */
const knob = (cx: number, cz: number, w: number, d: number) => roundRect(w, d, Math.min(w, d) * 0.3, 3, cx, cz)

/**
 * 737 control stand furniture on the forward part of the aisle stand, laid out as on the 737-600/700/800 centre
 * pedestal drawing (Documentation, Aircraft Explorer B737 Files): the speed brake lever in its slot on the
 * captain's side, the two thrust levers with their reverse thrust levers in the middle, the flap lever beside its
 * gate on the first officer's side, the two start levers aft of the thrust levers and the parking brake handle aft
 * of the speed brake. The levers stand in the stowed, idle, up and cutoff positions the drawing shows. The pilots
 * sit at +Z (aft); -X is the captain's side.
 */
function controlStand737(k: SolidKit, W: number, H: number, D: number) {
  const y0 = -H / 2, body = main(DECK.panel)
  const arch = (z: number) => y0 + H * 0.1 + H * 0.16 * (1 - (2 * z / D) ** 2)
  // Quadrant housing with an arched top, and the flat ledges either side of it.
  const n = 10, side: [number, number][] = [[D / 2, y0]]
  for (let i = 0; i <= n; i++) { const z = D * (0.5 - i / n); side.push([z, arch(z)]) }
  side.push([-D / 2, y0])
  acrossX(k, side, -W * 0.3, W * 0.3, body, Math.min(W, D) * 0.02)
  for (const s of [-1, 1]) k.box(s * W * 0.4, y0 + H * 0.05, 0, W * 0.2, H * 0.1, D, body, H * 0.02)
  // Slots in the arched top for the thrust levers, and along the ledges for the speed brake and flap levers.
  for (const x of [-W * 0.071, W * 0.071]) for (let i = 0; i < 8; i++) {
    const z = -D * 0.42 + i * D * 0.1, a = Math.atan2(arch(z + 0.001) - arch(z - 0.001), 0.002) * 180 / Math.PI
    k.turn('x', -a, () => k.box(0, 0, 0, W * 0.035, H * 0.012, D * 0.11, F.hole, 0), x, arch(z), z)
  }
  for (const x of [-W * 0.373, W * 0.385]) k.box(x, y0 + H * 0.101, -D * 0.1, W * 0.04, H * 0.004, D * 0.74, F.hole, 0)
  // Flap gate: a raised strip with detents inboard of the flap slot.
  k.box(W * 0.33, y0 + H * 0.12, -D * 0.06, W * 0.035, H * 0.04, D * 0.7, F.greyDark, H * 0.008)
  for (let i = 0; i < 9; i++) k.box(W * 0.33, y0 + H * 0.142, -D * 0.38 + i * D * 0.08, W * 0.04, H * 0.008, D * 0.012, F.white, 0)
  // Thrust levers at idle: arm from the slot, white grip with the autothrottle disconnect switch at its outboard end,
  // and the reverse thrust lever on the front of the arm.
  const r = Math.min(H * 0.045, W * 0.03), zg = D * 0.28, yg = y0 + H * 0.78
  for (const s of [-1, 1]) {
    const x = s * W * 0.071
    k.rod([[x, arch(-D * 0.05), -D * 0.05], [x, y0 + H * 0.55, D * 0.12], [x, yg - r, zg]], r * 0.45, F.steelDark, 8, H * 0.1)
    spool(k, x - s * W * 0.03, yg, zg, W * 0.13, r, DECK.spool)
    k.aim(x + s * W * 0.035, yg, zg, [s, 0, 0], () => k.cyl(0, 0, 0, r * 0.5, W * 0.012, F.black, 10))
    k.rod([[x, y0 + H * 0.5, D * 0.08], [x, y0 + H * 0.66, D * 0.12]], r * 0.3, F.chrome, 6)
    k.box(x, y0 + H * 0.68, D * 0.13, W * 0.05, r * 1.2, r * 1.4, DECK.spool, r * 0.3)
  }
  // Speed brake lever in its down detent at the forward end, flap lever up at the forward end of its slot.
  k.rod([[-W * 0.373, y0 + H * 0.1, -D * 0.43], [-W * 0.373, y0 + H * 0.5, -D * 0.4]], r * 0.4, F.steelDark, 8)
  k.turn('x', 20, () => k.prism(knob(0, 0, W * 0.09, D * 0.1), -H * 0.06, H * 0.06, F.greyLight, H * 0.02), -W * 0.373, y0 + H * 0.58, -D * 0.4)
  k.rod([[W * 0.385, y0 + H * 0.1, -D * 0.4], [W * 0.385, y0 + H * 0.52, -D * 0.38]], r * 0.4, F.steelDark, 8)
  k.box(W * 0.385, y0 + H * 0.6, -D * 0.38, W * 0.1, H * 0.12, D * 0.08, F.white, H * 0.025)
  // Start levers at cutoff behind the thrust levers, parking brake handle behind the speed brake lever.
  for (const s of [-1, 1]) {
    k.box(s * W * 0.05, y0 + H * 0.2, D * 0.44, W * 0.02, H * 0.2, D * 0.03, F.black, 0)
    k.box(s * W * 0.05, y0 + H * 0.31, D * 0.44, W * 0.045, H * 0.06, D * 0.045, F.white, H * 0.01)
  }
  k.box(-W * 0.38, y0 + H * 0.16, D * 0.4, W * 0.11, H * 0.05, D * 0.05, F.greyLight, H * 0.01)
  k.cyl(-W * 0.25, y0 + H * 0.1, D * 0.4, Math.min(W, D) * 0.025, H * 0.02, F.red, 12)
}

const b737Families: Record<string, Family> = {
  'overhead-bin-737': { kind: 'front', face: 'aisle', limit: 9000, build: pivotBin737 },

  // Part of the flight deck panels (int-flight-deck-panels), which the cockpit view selects: a gentle highlight.
  'control-stand-737': { kind: 'front', soft: true, limit: 4000, build: controlStand737 },

  // Stabiliser trim wheel on the side of the 737 control stand: a black wheel with white marks on its rim, so that
  // its turning shows (the white bands of the centre pedestal drawing), on a hub towards the stand.
  'trim-wheel-737': { kind: 'axis', build(k, W, H, D) {
    const r = Math.min(W, D) / 2, t = H / 2, c = Math.min(t * 0.4, r * 0.05)
    k.lathe([[-t, 0], [-t, r * 0.72], [-t + c, r * 0.8], [-t + c, r - c], [-t + c * 2, r], [t - c * 2, r], [t - c, r - c],
      [t - c, r * 0.8], [t, r * 0.72], [t, 0]], main(F.black), 28)
    k.around(8, () => k.box(0, 0, r - c * 0.4, Math.min(r * 0.09, 0.02), H * 0.84, c * 1.2, F.white, 0))
    k.lathe([[-t - H * 0.4, 0], [-t - H * 0.4, r * 0.16], [-t, r * 0.2], [-t, 0]], F.steelDark, 16)
  } },
}

// ---------- Choosing, turning and caching ----------

const FAMILIES: Record<EquipmentModel, Family> = {
  ...pumpFamilies, ...actuatorFamilies, ...electricalFamilies, ...valveFamilies, ...airFamilies,
  ...safetyFamilies, ...skinFamilies, ...cabinFamilies, ...deckFamilies, ...b737Families,
} as Record<EquipmentModel, Family>

export const EQUIPMENT_MODELS = Object.keys(FAMILIES) as EquipmentModel[]

/** Cabin and flight-deck furniture: no circuit stripe on a unit shown in its documented colour. */
export const isFurniture = (model: EquipmentModel) => model in cabinFamilies || model in deckFamilies || model in b737Families

/** The local direction of the working end (axis), outward side (skin) or front face (front). */
export function resolveFace(c: Pick<Component, 'model' | 'shape' | 'size' | 'position' | 'face'>): Face {
  if (c.face) return c.face
  const family = FAMILIES[c.model!]
  const [x, y, z] = c.size ?? [1, 1, 1]
  const turned = c.shape === 'cylinder' || c.shape === 'capsule'
  const wish = family.face
  if (wish === 'aisle') return (c.position?.[2] ?? 0) > 0 ? '-z' : '+z'
  if (wish === 'thin') {
    if (turned) return '+y'
    const least = Math.min(x, y, z)
    return y <= least * 1.02 ? '-y' : x <= least * 1.02 ? '+x' : '+z'
  }
  if (family.kind === 'front') return wish ?? '+x'
  if (family.kind === 'skin') return turned ? (wish === '-y' ? '-y' : '+y') : wish ?? '+y'
  // Axis families: a cylinder already has its axis along Y. A box or ellipsoid follows its longest side.
  if (turned) return wish === '-y' ? '-y' : '+y'
  const most = Math.max(x, y, z)
  if (wish && most < Math.min(x, y, z) * 1.15) return wish
  if (y >= most * 0.999) return wish === '-y' ? '-y' : '+y'
  return x >= most * 0.999 ? '+x' : '+z'
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const AXES: Record<Face, THREE.Vector3> = { '+x': V(1, 0, 0), '-x': V(-1, 0, 0), '+y': V(0, 1, 0), '-y': V(0, -1, 0), '+z': V(0, 0, 1), '-z': V(0, 0, -1) }

/** Columns of the rotation from a family's own frame to the component's local frame. */
function familyBasis(kind: Kind, face: Face): [THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const f = AXES[face]
  let x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3
  if (kind === 'front') {
    z = f
    y = face[1] === 'y' ? V(-1, 0, 0) : V(0, 1, 0)
    x = y.clone().cross(z)
  } else if (kind === 'skin') {
    // Forward (-X of the family) stays forward (-X of the component).
    y = f
    x = face[1] === 'x' ? V(0, -1, 0) : V(1, 0, 0)
    z = x.clone().cross(y)
  } else {
    // A lying unit keeps its top side (+X of the family) up.
    y = f
    x = face[1] === 'y' ? V(1, 0, 0) : V(0, 1, 0)
    z = x.clone().cross(y)
  }
  return [x, y, z]
}

const cache = new Map<string, THREE.BufferGeometry>()
const CACHE_LIMIT = 160
const MAX_TRIANGLES = 2500

/** The detailed shape of a component, or null when it has none. Shared between equal components. */
export function equipmentGeometry(c: Pick<Component, 'model' | 'shape' | 'size' | 'position' | 'face' | 'reservoirSection' | 'circuit'>): THREE.BufferGeometry | null {
  const family = c.model && FAMILIES[c.model]
  if (!family || !c.size) return null
  const face = resolveFace(c)
  const circuit = c.model === 'hydraulic-reservoir-a320' ? c.circuit : undefined
  const key = `${c.model} ${circuit ?? ''} ${face} ${c.size.map((v) => v.toFixed(4)).join(' ')} ${c.reservoirSection ?? ''}`
  const hit = cache.get(key)
  if (hit) {
    cache.delete(key)
    cache.set(key, hit)
    return hit
  }
  if (c.reservoirSection && c.model === 'hydraulic-reservoir-a320') {
    const full = equipmentGeometry({ ...c, reservoirSection: undefined })!
    const sections: { name: string; vertex: number; index: number }[] = full.userData.sections
    const i = sections.findIndex((s) => s.name === c.reservoirSection)
    const start = sections[i], end = sections[i + 1]
    const section = new THREE.BufferGeometry()
    for (const [name, attr] of Object.entries(full.attributes)) {
      const { itemSize, normalized, array } = attr
      const values = array.slice(start.vertex * itemSize, end && end.vertex * itemSize)
      section.setAttribute(name, new THREE.BufferAttribute(values, itemSize, normalized))
    }
    const indices = full.index!.array.slice(start.index, end?.index)
    for (let j = 0; j < indices.length; j++) indices[j] -= start.vertex
    section.setIndex(new THREE.BufferAttribute(indices, 1))
    section.computeBoundingBox()
    section.computeBoundingSphere()
    section.userData.detail = full.userData.detail
    section.userData.fit = full.userData.fit
    return cacheUnit(key, section)
  }
  const basis = familyBasis(family.kind, face)
  const size = new THREE.Vector3(...c.size)
  const own = basis.map((axis) => Math.abs(axis.x) * size.x + Math.abs(axis.y) * size.y + Math.abs(axis.z) * size.z)
  const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(...basis))
  let kit = new SolidKit()
  // A shape that comes out heavier than the limit is drawn again with fewer facets.
  for (const detail of [1, 0.85, 0.72, 0.6, 0.5]) {
    kit = new SolidKit()
    kit.detail = detail
    kit.at(0, 0, 0, () => family.build(kit, own[0], own[1], own[2], circuit), turn)
    if (kit.triangles <= (family.limit ?? MAX_TRIANGLES)) break
  }
  const geometry = kit.build(c.size)
  geometry.userData.detail = kit.detail
  geometry.userData.soft = family.soft ? 1 : 0
  return cacheUnit(key, geometry)
}

function cacheUnit(key: string, geometry: THREE.BufferGeometry) {
  cache.set(key, geometry)
  if (cache.size > CACHE_LIMIT) {
    const [oldest, old] = cache.entries().next().value!
    old.dispose()
    cache.delete(oldest)
  }
  return geometry
}

// ---------- Material ----------

export type HardwareLook = 'base' | 'hover' | 'selected'
const TINTS: Record<HardwareLook, [string, number]> = { base: ['#ffffff', 0], hover: ['#2f8cff', 0.4], selected: ['#ff9a1f', 0.46] }

/**
 * One material for hardware and pipes. Roughness, metal, circuit colour and
 * paint come from the vertices. It adds a soft fixed studio reflection, so
 * metal reads as metal even in the dark Systems view. Highlights tint the
 * whole unit and light its rim, and leave the circuit band recognisable.
 */
export class HardwareMaterial extends THREE.MeshStandardMaterial {
  private circuit = { value: new THREE.Color() }
  private paint = { value: new THREE.Vector4(1, 1, 1, 0) }
  private tint = { value: new THREE.Vector4(1, 1, 1, 0) }
  /** Pipes only: radius as drawn, radius when seen from afar, and how fast it grows with distance. */
  private grow = { value: new THREE.Vector3(0, 0, 0) }
  private band = { value: 1 }
  /** 1 while drawing a large housing: see Family.soft. */
  private soft = { value: 0 }

  /** @param band false hides the circuit colour: cabin furniture in its documented finish. */
  constructor(circuit = '#ffffff', paint?: string, band = true) {
    super({ vertexColors: true, roughness: 1, metalness: 1 })
    this.circuit.value.set(circuit)
    this.band.value = band ? 1 : 0
    if (paint) {
      const c = new THREE.Color(paint)
      this.paint.value.set(c.r, c.g, c.b, 1)
    }
    this.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uCircuit: this.circuit, uPaint: this.paint, uTint: this.tint, uGrow: this.grow, uBand: this.band, uSoft: this.soft })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 finish;\nvarying vec4 vFinish;\nuniform vec3 uGrow;')
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          vFinish = finish;
          if (uGrow.y > 0.0 && finish.w > 0.5) {
            float far = length((modelViewMatrix * vec4(position, 1.0)).xyz) * uGrow.z;
            transformed += objectNormal * (clamp(far, uGrow.x, uGrow.y) - uGrow.x);
          }`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vFinish;\nuniform vec3 uCircuit;\nuniform vec4 uPaint;\nuniform vec4 uTint;\nuniform vec3 uGrow;\nuniform float uBand;\nuniform float uSoft;\nvec3 circuitShade;')
        .replace('#include <map_fragment>', /* glsl */ `circuitShade = uCircuit;
          // From afar the bare metal of a pipe takes the circuit colour too.
          float coloured = max(vFinish.z * uBand, uGrow.y > 0.0 ? vFinish.w * smoothstep(4.0, 10.0, length(vViewPosition)) : 0.0);
          #ifdef USE_MAP
            circuitShade *= texture2D(map, vMapUv).rgb;
          #endif`)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, uPaint.rgb, vFinish.w * uPaint.w);
          diffuseColor.rgb = mix(diffuseColor.rgb, circuitShade, coloured);
          // Up close the unit keeps its own finish. From afar the highlight fills it.
          float tintFill = uTint.a * (uGrow.y > 0.0 ? 1.0 : 0.2 + 0.8 * smoothstep(2.5, 12.0, length(vViewPosition))) * (1.0 - 0.6 * coloured) * (1.0 - 0.6 * uSoft);
          diffuseColor.rgb = mix(diffuseColor.rgb, uGrow.y > 0.0 ? uTint.rgb : uTint.rgb * (0.1 + 0.95 * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b))), tintFill);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y * (1.0 - 0.6 * tintFill);')
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          vec3 eye = normalize(vViewPosition);
          vec3 mirrored = reflect(-eye, normal);
          float shine = 1.0 - roughnessFactor;
          float sky = smoothstep(-0.35, 1.0, mirrored.y);
          float lamp = smoothstep(0.5, 0.0, abs(mirrored.y - 0.42) / (0.16 + roughnessFactor * 0.6));
          totalEmissiveRadiance += diffuseColor.rgb * metalnessFactor * (0.1 + 0.34 * sky + 0.5 * shine * lamp);
          totalEmissiveRadiance += diffuseColor.rgb * (1.0 - metalnessFactor) * 0.05;
          totalEmissiveRadiance += circuitShade * coloured * 0.25;
          float rim = pow(1.0 - clamp(dot(normal, eye), 0.0, 1.0), 2.2);
          totalEmissiveRadiance += uTint.rgb * (0.16 * tintFill + 1.5 * uTint.a * rim * (1.0 - uSoft));`)
        .replace('#include <tonemapping_fragment>', /* glsl */ `#if defined( TONE_MAPPING )
            gl_FragColor.rgb = mix(toneMapping(gl_FragColor.rgb), gl_FragColor.rgb, max(coloured, uGrow.y > 0.0 ? tintFill : 0.0));
          #endif`)
    }
  }

  customProgramCacheKey() { return 'hardware' }

  onBeforeRender(_renderer: THREE.WebGLRenderer, _scene: THREE.Scene, _camera: THREE.Camera, geometry: THREE.BufferGeometry) {
    this.soft.value = geometry.userData.soft ?? 0
  }

  look(look: HardwareLook, amount?: number) {
    const [hex, strength] = TINTS[look]
    const c = new THREE.Color(hex)
    this.tint.value.set(c.r, c.g, c.b, look === 'base' ? 0 : amount ?? strength)
  }

  /** Thin pipes swell with distance, up to `far`, so a circuit stays readable from outside the aircraft. */
  growPipe(near: number, far: number) { this.grow.value.set(near, far, far / 9) }
}
