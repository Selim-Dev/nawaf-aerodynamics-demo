/**
 * Pipes, ducts, wire bundles and drive shafts of the systems layer. They follow
 * the same path as before. Only the visible shape changes: picking still uses
 * the plain, fatter tube (see SystemsLayer).
 *
 * The wall shows the circuit colour and the moving flow bands. Unions, clamps,
 * couplings, ties and end fittings are bare metal, so the line reads as real
 * hardware close up and as one coloured line from afar.
 */
import * as THREE from 'three'
import type { Route, System } from '../data/schema'
import { FINISH as F, vBand } from './equipment'
import { pathStations, SolidKit, type Finish, type Station } from './geometry'

export type RouteKind = NonNullable<Route['style']>

/** How a line is drawn when its data does not say so. */
export function routeKind(system: System, r: Route): RouteKind {
  if (r.style) return r.style
  if (r.color) return 'plain'
  switch (system.id) {
    case 'hydraulic': return 'tube'
    case 'fuel': return 'pipe'
    case 'electrical': return 'harness'
    case 'air': return r.radius < 0.045 ? 'tube' : 'duct'
    case 'fire': return r.circuit === 'detection' ? 'harness' : 'tube'
    case 'flight-controls':
      if (r.circuit === 'fbw') return 'harness'
      return r.radius < 0.034 ? 'cable' : 'shaft'
    default: return 'plain'
  }
}

/** Visible radius close up, as a share of the radius in the data. The far view keeps the full radius. */
const SLIM: Record<RouteKind, number> = { tube: 0.44, pipe: 0.8, duct: 1, harness: 0.78, shaft: 0.62, cable: 0.22, plain: 1 }

const wall = (f: Partial<Finish>): Finish => ({ color: new THREE.Color('#ffffff'), rough: 0.36, metal: 0.35, circuit: 1, paint: 1, ...f })
const TUBE = wall({ rough: 0.28, metal: 0.5 })
/** Bare metal at the fittings of a hydraulic tube. */
const BARE: Finish = { ...F.steel, paint: 1 }
const PIPE = wall({ rough: 0.34, metal: 0.4 })
const DUCT = wall({ rough: 0.7, metal: 0.08 })
/** Stitched seam of the insulation blanket. */
const SEAM: Finish = { ...DUCT, color: new THREE.Color('#20262c'), circuit: 0.72 }
const WIRE = wall({ rough: 0.7, metal: 0 })
/** The gap between two wires of a bundle. */
const WIRE_DARK: Finish = { ...WIRE, color: new THREE.Color('#14181d'), circuit: 0.55 }
const SHAFT = wall({ rough: 0.3, metal: 0.5 })

const Y = new THREE.Vector3(0, 1, 0)

/** Draws at a distance along the line, with +Y along the line and +X on the pipe's own side. */
function onLine(k: SolidKit, st: Station[], s: number, draw: () => void) {
  let i = 1
  while (i < st.length - 1 && st[i].s < s) i++
  const a = st[i - 1], b = st[i], t = THREE.MathUtils.clamp((s - a.s) / Math.max(1e-6, b.s - a.s), 0, 1)
  const p = a.p.clone().lerp(b.p, t)
  const dir = b.p.clone().sub(a.p).normalize()
  const q = new THREE.Quaternion().setFromUnitVectors(Y, dir)
  k.at(p.x, p.y, p.z, draw, q)
}

/** Places for repeated fittings: evenly spaced on straight runs, clear of the bends and the ends. */
function spots(path: THREE.CurvePath<THREE.Vector3>, from: number, to: number, pitch: number, margin: number): number[] {
  const out: number[] = []
  let s = 0
  for (const curve of path.curves) {
    const length = curve.getLength()
    if (curve instanceof THREE.LineCurve3) {
      const a = Math.max(from, s + margin), b = Math.min(to, s + length - margin)
      if (b > a) {
        const n = Math.max(1, Math.round((b - a) / pitch))
        for (let i = 0; i < n; i++) out.push(a + ((i + 0.5) * (b - a)) / n)
      }
    }
    s += length
  }
  return out
}

/** Where each bend starts and ends. */
function bends(path: THREE.CurvePath<THREE.Vector3>): number[] {
  const out: number[] = []
  let s = 0
  for (const curve of path.curves) {
    const length = curve.getLength()
    if (!(curve instanceof THREE.LineCurve3)) out.push(s, s + length)
    s += length
  }
  return out
}

/** Three hexagons: the two union nuts and the body between them. */
function union(k: SolidKit, r: number) {
  k.lathe([[-r * 2.6, r * 1.1], [-r * 2.2, r * 1.6], [-r * 0.8, r * 1.6], [-r * 0.65, r * 1.25]], F.steel, 6, true)
  k.lathe([[-r * 0.65, r * 1.3], [-r * 0.5, r * 1.45], [r * 0.5, r * 1.45], [r * 0.65, r * 1.3]], F.brass, 6, true)
  k.lathe([[r * 0.65, r * 1.25], [r * 0.8, r * 1.6], [r * 2.2, r * 1.6], [r * 2.6, r * 1.1]], F.steel, 6, true)
}

/** Split clamp block with its two bolts. */
function clampBlock(k: SolidKit, r: number) {
  k.box(0, 0, 0, r * 4.6, r * 2.1, r * 3.1, F.black, r * 0.35)
  k.box(0, 0, 0, r * 4.7, r * 2.2, r * 0.2, F.steelDark, 0)
  for (const x of [-1, 1]) k.aim(x * r * 1.72, 0, r * 1.55, [0, 0, 1], () => k.bolt(0, 0, 0, r * 0.42, F.steel))
}

/** Metal loop clamp with a stand-off foot. */
function loopClamp(k: SolidKit, r: number, f: Finish = F.alu) {
  k.lathe([[-r * 0.45, r * 1.06], [-r * 0.35, r * 1.22], [r * 0.35, r * 1.22], [r * 0.45, r * 1.06]], f, 14)
  k.box(0, 0, r * 1.5, r * 0.75, r * 0.8, r * 0.8, f, r * 0.1)
  k.aim(0, 0, r * 1.9, [0, 0, 1], () => k.bolt(0, 0, 0, r * 0.28, F.steel))
}

/** Flexible pipe coupling: sleeve with a nut at each end. */
function coupling(k: SolidKit, r: number) {
  k.lathe([[-r * 1.9, r * 1.04], [-r * 1.75, r * 1.36], [-r * 1.05, r * 1.36], [-r * 0.95, r * 1.2], [r * 0.95, r * 1.2], [r * 1.05, r * 1.36], [r * 1.75, r * 1.36], [r * 1.9, r * 1.04]], F.alu, 16)
  for (const s of [-1, 1]) k.around(6, () => k.box(0, s * r * 1.4, r * 1.36, r * 0.18, r * 0.6, r * 0.1, F.aluDark, 0))
}

/** Round connector that ends a wire bundle. `dir` 1 points along the line. */
function plug(k: SolidKit, r: number, dir: number) {
  k.turn('x', dir > 0 ? 0 : 180, () => {
    k.lathe([[-r * 3, r * 1.02], [-r * 2.6, r * 1.25], [-r * 1.2, r * 1.35, F.olive], [-r * 1.1, r * 1.5], [r * 0.3, r * 1.5], [r * 0.4, r * 1.3, F.steel], [r * 1.1, r * 1.3], [r * 1.1, 0]], F.anodised, 14)
    k.around(8, () => k.box(0, -r * 0.4, r * 1.5, r * 0.26, r * 1.1, r * 0.12, F.olive, 0))
  })
}

export interface RouteShape { geometry: THREE.BufferGeometry; near: number; far: number }

/** The unit at one end of a line. */
export interface LineEnd {
  /** Tells whether a point lies inside the unit, so the end fitting sits where the line leaves it. */
  inside: (p: THREE.Vector3) => boolean
  /**
   * Detailed units only: how far from `a` towards `b` the visible surface is first met. The line stops just
   * inside it: longer, it would show through the unit's openings; shorter, it would end in mid-air.
   */
  meet?: (a: THREE.Vector3, b: THREE.Vector3) => number | undefined
}

export function routeShape(kind: RouteKind, path: THREE.CurvePath<THREE.Vector3>, radius: number, ends: readonly [LineEnd, LineEnd]): RouteShape {
  const k = new SolidKit()
  const r = radius * SLIM[kind]
  // Long runs are sampled by the metre, lobed and quilted ones finely enough to show it, within a fixed budget.
  const length = path.getLength()
  const fine = kind === 'harness' ? Math.max(0.12, length / 240) : kind === 'duct' ? Math.max(0.03, r * 0.5, length / 220) : Infinity
  let st = pathStations(path, fine, 6)
  const total = st[st.length - 1].s

  /** The point at a distance `s` from one end. */
  const from = (end: 0 | 1, s: number, p = new THREE.Vector3()) => {
    let i = 1
    const at = end ? total - s : s
    while (i < st.length - 1 && st[i].s < at) i++
    return p.copy(st[i - 1].p).lerp(st[i].p, THREE.MathUtils.clamp((at - st[i - 1].s) / Math.max(1e-6, st[i].s - st[i - 1].s), 0, 1))
  }
  // Where the line leaves the units at its two ends, and where it is cut off inside them.
  const leave = (end: 0 | 1) => {
    const p = new THREE.Vector3(), { inside, meet } = ends[end]
    let s = 0
    while (s < Math.min(total * 0.45, 2.5) && inside(from(end, s, p))) s += 0.02
    if (!meet || s === 0) return { s, cut: 0 }
    // Back inwards, until the visible shape is met.
    let at = s
    for (const next of st.map((x) => (end ? total - x.s : x.s)).filter((x) => x < s - 1e-6).sort((a, b) => b - a)) {
      const hit = meet(from(end, at), from(end, next))
      if (hit !== undefined) return { s: at - hit, cut: Math.max(0, at - hit - r * 1.5) }
      at = next
    }
    return { s, cut: 0 }
  }
  const head = leave(0), tail = leave(1)
  const s0 = head.s, s1 = total - tail.s
  const room = s1 - s0
  const start = head.cut, stop = total - tail.cut
  const stations = (extra: number[] = []) => pathStations(path, fine, 6, [start, stop, ...extra].sort((a, b) => a - b))
    .filter((x) => x.s > start - 2e-4 && x.s < stop + 2e-4)
  if (start > 0 || stop < total) st = stations()

  if (kind === 'tube') {
    const gap = r * 5
    const far = spots(path, s0 + gap * 3, s1 - gap * 3, 3.2, r * 8)
    const unions = room > gap * 2 ? [s0 + gap, ...far, s1 - gap] : far
    // The tube is bare metal at its unions and shows the circuit colour between them.
    const bare = (s: number) => unions.some((u) => Math.abs(u - s) < r * 7)
    const tube = stations(unions.flatMap((u) => [u - r * 7.2, u - r * 6.8, u + r * 6.8, u + r * 7.2]))
    k.sweep(tube, r, (s) => (bare(s) ? BARE : TUBE), 10)
    for (const s of unions) onLine(k, st, s, () => union(k, r))
    for (const s of spots(path, s0 + gap * 2.5, s1 - gap * 2.5, 1.1, r * 6)) {
      if (far.some((u) => Math.abs(u - s) < r * 7)) continue
      onLine(k, st, s, () => clampBlock(k, r))
    }
  } else if (kind === 'pipe') {
    k.sweep(st, r, PIPE, 12)
    const gap = r * 3
    if (room > gap * 2) for (const s of [s0 + gap, s1 - gap]) onLine(k, st, s, () => coupling(k, r))
    const far = spots(path, s0 + gap * 3, s1 - gap * 3, 2.4, r * 4)
    for (const s of far) onLine(k, st, s, () => coupling(k, r))
    for (const s of spots(path, s0 + gap * 2.4, s1 - gap * 2.4, 1.3, r * 3)) {
      if (far.some((u) => Math.abs(u - s) < r * 4)) continue
      onLine(k, st, s, () => loopClamp(k, r))
    }
  } else if (kind === 'duct') {
    // Quilted insulation: the wall swells softly between the clamps.
    const joints = [s0 + r * 0.6, ...bends(path).filter((s) => s > s0 + r * 2 && s < s1 - r * 2), ...spots(path, s0 + r * 4, s1 - r * 4, 1.8, r * 2), s1 - r * 0.6]
      .sort((a, b) => a - b)
      .filter((s, i, all) => i === 0 || s - all[i - 1] > r * 1.6)
    const pitch = Math.max(fine * 5, r * 2.6)
    const swell = (s: number) => Math.abs(Math.sin((s / pitch) * Math.PI))
    k.sweep(st, (s) => r * (0.955 + 0.05 * Math.sqrt(swell(s))), (s) => (swell(s) < 0.28 ? SEAM : DUCT), 16)
    if (room > r * 2) for (const s of joints) onLine(k, st, s, () => vBand(k, 0, r * 1.02, r * 0.34, F.steel, 18))
  } else if (kind === 'harness') {
    // A twisted bundle: the section has one lobe per wire.
    const lobes = 5, radial = 20, pitch = Math.max(0.5, r * 22)
    const lobe = (s: number, a: number) => Math.abs(Math.cos(((a + (s / pitch) * Math.PI * 2) * lobes) / 2))
    k.sweep(st, (s, a) => r * (0.86 + 0.16 * lobe(s, a)), (s, a) => (lobe(s, a) < 0.35 ? WIRE_DARK : WIRE), radial)
    for (const s of spots(path, s0 + r * 6, s1 - r * 6, Math.max(0.35, total / 90), r * 2)) onLine(k, st, s, () => {
      k.lathe([[-r * 0.28, r], [-r * 0.22, r * 1.1], [r * 0.22, r * 1.1], [r * 0.28, r]], F.white, 12)
      k.box(0, 0, r * 1.12, r * 0.3, r * 0.4, r * 0.3, F.white, 0)
    })
    for (const s of spots(path, s0 + r * 10, s1 - r * 10, 1.7, r * 4)) onLine(k, st, s, () => loopClamp(k, r * 1.05, F.steelDark))
    if (room > r * 10) {
      onLine(k, st, s0 + r * 1.5, () => plug(k, r, -1))
      onLine(k, st, s1 - r * 1.5, () => plug(k, r, 1))
    }
  } else if (kind === 'shaft') {
    k.sweep(st, r, SHAFT, 12)
    const marks = [s0 + r * 3, ...spots(path, s0 + r * 8, s1 - r * 8, 1.6, r * 4), s1 - r * 3]
    if (room > r * 8) marks.forEach((s, i) => onLine(k, st, s, () => {
      // Universal joint with its yokes, then a bearing support.
      k.lathe([[-r * 2, r], [-r * 1.8, r * 1.35], [-r * 0.5, r * 1.35], [-r * 0.4, r * 0.8]], F.steel, 12)
      k.lathe([[r * 0.4, r * 0.8], [r * 0.5, r * 1.35], [r * 1.8, r * 1.35], [r * 2, r]], F.steel, 12)
      k.box(0, 0, 0, r * 2.5, r * 0.8, r * 0.8, F.steelDark, r * 0.15)
      k.box(0, 0, 0, r * 0.8, r * 0.8, r * 2.5, F.steelDark, r * 0.15)
      if (i % 2) {
        k.lathe([[r * 2.6, r * 1.05], [r * 2.7, r * 1.6], [r * 3.4, r * 1.6], [r * 3.5, r * 1.05]], F.castLight, 14)
        k.box(0, r * 3.05, r * 1.9, r * 1.4, r * 0.7, r * 1.2, F.castLight, r * 0.1)
      }
    }))
  } else if (kind === 'cable') {
    // Two control cables side by side, with turnbuckles and guides.
    for (const side of [-1, 1]) {
      const moved = st.map((x) => ({ ...x, p: x.p.clone().addScaledVector(x.b, side * r * 2.2) }))
      k.sweep(moved, r, SHAFT, 6)
      const q = spots(path, s0 + r * 20, s1 - r * 20, 2.6, r * 12)
      for (const s of q) onLine(k, moved, s + side * r * 12, () => {
        k.lathe([[-r * 7, r], [-r * 5, r * 1.9], [r * 5, r * 1.9], [r * 7, r]], F.brass, 10)
      })
    }
    for (const s of spots(path, s0 + r * 20, s1 - r * 20, 1.9, r * 12)) onLine(k, st, s, () => k.box(0, 0, 0, r * 9, r * 2, r * 9, F.black, r * 0.5))
  }
  return { geometry: k.build(undefined, true), near: r, far: kind === 'cable' ? radius * 0.5 : radius }
}
