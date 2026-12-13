/**
 * Close-range exterior of the A330-900, built in code where the source model is only a rough block:
 * the Trent 7000 nacelles and pylons, the landing gear, the flap-track fairings and the skin joints.
 *
 * Shapes and sizes follow Airbus "A330 Aircraft Characteristics" (Dec 01/25):
 *   2-12-0 p.216-217 (Trent 7000 engine and nacelle stations), 2-9-0 p.155-161 (landing gear),
 *   2-7-0 p.135 and 137 (gear doors), 2-2-0 p.65-66 (three-view), 7-2-0 p.551 (tyre sizes).
 * Finishes were compared with dated A330-900 photographs (Wikimedia Commons, looked at only).
 */
import * as THREE from 'three'
import { aoa, blade, iceDetector, onSide, patch, pitot, staticPort, tat } from './detailAirbusProbes.ts'
import { buildA330Wing, surfaceOutlines } from './detailA330Wing.ts'
import { a330WingLift, a330WingShift } from './a330WingPlan.ts'
import { Collector, V, bar, beam, brake, seam, ellipse, fanBlades, lerp, loft, material, pad, paint, pipe, plate, ringAt, smooth, swirl, turn, wheel, type Add, type Cast } from './detailAirbusKit.ts'

/**
 * Engine position. Inlet lip 21.05 m aft of the nose and 18.74 m between the engine centre lines: AC330 2-2-0 p.65-66 and
 * 2-12-0 p.217 (A330-900). The p.65 front elevation places the nacelle underside
 * about 0.77 m above its ground line. AC330 p.77 gives the load-dependent N1 range.
 */
export const ENGINE = { x: 21.05, y: 2.68, z: 18.74 / 2 }

const dark = () => material('engine-core', '#33363a', 0.5, 0.55)
const plugPaint = () => material('engine-plug', '#2b2825', 0.45, 0.75)
const primary = () => material('engine-primary-nozzle', '#8a7f74', 0.38, 0.85)
const pylonGrey = () => material('pylon-paint', '#c9cdd0', 0.36, 0.02, 0.4)
/** The same paint as the source's fuselage skin. */
const skinWhite = () => material('skin-white', '#ffffff', 0.36, 0, 0.6)
const line = () => material('cowl-joint', '#6a7076', 0.75, 0.05)

// Stations from the lip (m): nose cowl joint A, reverser joint B, fan nozzle C, core cowl end D, primary nozzle E.
const A = 1.39, B = 3.59, C = 5.57, D = 5.88, E = 6.27, TIP = 8.07
const upper = smooth([[0, 1.5], [0.06, 1.575], [0.16, 1.645], [0.38, 1.72], [0.7, 1.775], [A, 1.81], [1.8, 1.808], [2.6, 1.785], [B, 1.75], [4.3, 1.665], [5.0, 1.56], [C, 1.45]])
const lower = smooth([[0, 1.5], [0.06, 1.59], [0.16, 1.67], [0.38, 1.765], [0.7, 1.83], [A, 1.88], [2.0, 1.905], [2.8, 1.9], [B, 1.85], [4.3, 1.735], [5.0, 1.615], [C, 1.5]])
const half = smooth([[0, 1.5], [0.06, 1.58], [0.16, 1.655], [0.38, 1.745], [0.7, 1.81], [A, 1.855], [2.0, 1.858], [2.8, 1.845], [B, 1.815], [4.3, 1.705], [5.0, 1.59], [C, 1.455]])
/** The inlet face leans: its lower edge is 0.24 m behind the upper edge. */
const rake = (x: number, sinA: number) => 0.24 * ((1 - sinA) / 2) * Math.max(0, 1 - x / A)
const SEG = 88

function ringOuter(x: number, off = 0) {
  return Array.from({ length: SEG }, (_, j) => {
    const a = (j / SEG) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a)
    const v = (s > 0 ? upper(x) : lower(x)) + off, w = half(x) + off
    return V(x + rake(x, s), s * v, c * w)
  })
}

function engine(out: Collector, cast: Cast, side: 1 | -1) {
  const n = side > 0 ? '1' : '2'
  const name = `fit-engine-${n}`
  const base = V(ENGINE.x, ENGINE.y, side * ENGINE.z)
  const put = (pts: THREE.Vector3[]) => pts.map((p) => p.clone().add(base))
  // ---- Outer cowls.
  const seamRing = (x: number, w = 0.012) => out.add(name, loft([put(ringOuter(x - w / 2, 0.002)), put(ringOuter(x + w / 2, 0.002))]), line())
  const LIP = 0.38
  const lipRows: THREE.Vector3[][] = []
  // Lip: from the throat, round the highlight, to the paint joint.
  const inner: [number, number][] = [[0.62, 1.358], [0.42, 1.355], [0.28, 1.362], [0.17, 1.378], [0.09, 1.402], [0.035, 1.435], [0.008, 1.466]]
  const round = (x: number, r: number) => Array.from({ length: SEG }, (_, j) => {
    const a = (j / SEG) * Math.PI * 2, s = Math.sin(a)
    return V(x + rake(x, s), s * r, Math.cos(a) * r)
  })
  for (const [x, r] of inner) lipRows.push(put(round(x, r)))
  for (const x of [0, 0.02, 0.05, 0.09, 0.15, 0.22, 0.3, LIP]) lipRows.push(put(ringOuter(x)))
  out.add(name, loft(lipRows, { orient: 'none' }), paint('lip'))
  const skin = (xs: number[], m: THREE.Material) => out.add(name, loft(xs.map((x) => put(ringOuter(x)))), m)
  skin([LIP, 0.5, 0.65, 0.85, 1.1, A, 1.7, 2.0, 2.3, 2.6, 2.9, 3.2, B, 3.9, 4.2, 4.5, 4.8, 5.1, 5.35, C], paint('white'))
  seamRing(LIP, 0.008)
  seamRing(A)
  seamRing(B)
  // Forward edge of the reverser's nozzle ring (line aft of the pylon cut-out on the drawing).
  seamRing(C - 0.46, 0.008)
  // Nozzle edge and the inner wall of the fan duct.
  const duct: [number, number][] = [[C, 1.455], [C - 0.01, 1.425], [C - 0.4, 1.46], [4.6, 1.52], [4.0, 1.535], [3.2, 1.46], [2.6, 1.43]]
  out.add(name, loft(duct.map(([x, r], i) => put(i ? round2(x, r) : ringOuter(C))), { crease: [1], inward: true }), paint('liner'))
  // Inlet: acoustic liner, fan track.
  out.add(name, turn(base, V(1, 0, 0), [[0.62, 1.358], [0.9, 1.37], [1.2, 1.395], [1.42, 1.42]], SEG, { inward: true }), paint('liner'))
  out.add(name, turn(base, V(1, 0, 0), [[1.42, 1.42], [1.95, 1.425], [2.6, 1.43]], SEG, { inward: true }), material('fan-track', '#4d5257', 0.6, 0.2))
  // Joint at the top and bottom of the cowls.
  const along = (angle: number, x0: number, x1: number, w = 0.01) => {
    const rows: THREE.Vector3[][] = []
    for (let i = 0; i <= 24; i++) {
      const x = lerp(x0, x1, i / 24)
      rows.push([-1, 1].map((k) => {
        const a = angle + (k * w) / 2 / half(x), s = Math.sin(a)
        const v = (s > 0 ? upper(x) : lower(x)) + 0.002
        return base.clone().add(V(x + rake(x, s), s * v, Math.cos(a) * (half(x) + 0.002)))
      }))
    }
    out.add(name, loft(rows, { closed: false, orient: 'none' }), line())
  }
  along(-Math.PI / 2, A, C)
  // Nose cowl: the lengthwise joint seen on both sides of the lip and cowl (photographs of RP-C3903).
  along(side > 0 ? Math.PI * 0.955 : Math.PI * 0.045, LIP, A, 0.007)
  along(side > 0 ? Math.PI * 0.045 : Math.PI * 0.955, LIP, A, 0.007)
  // Strake on the inboard fan cowl (RP-C3903, engine 1, seen from the cabin).
  {
    const ang = side > 0 ? Math.PI * 0.80 : Math.PI * 0.20
    const s = Math.sin(ang), c = Math.cos(ang)
    const rows: THREE.Vector3[][] = []
    const x0 = A + 0.12, x1 = A + 1.0
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, x = lerp(x0, x1, t)
      const r = V(0, s * upper(x), c * half(x))
      const h = 0.26 * Math.pow(t, 0.8) * (1 - 0.12 * t)
      const nrm = V(0, s, c).normalize(), tan = V(0, c, -s).normalize()
      const root = base.clone().add(V(x, r.y, r.z)).addScaledVector(nrm, -0.02)
      const top = base.clone().add(V(x + 0.1 * t, r.y, r.z)).addScaledVector(nrm, h)
      rows.push([root.clone().addScaledVector(tan, 0.016), top.clone().addScaledVector(tan, 0.004), top.clone().addScaledVector(tan, -0.004), root.clone().addScaledVector(tan, -0.016)])
    }
    out.add(name, loft(rows, { closed: true, capStart: true, capEnd: true, crease: [] }), paint('white'))
  }
  // Drain mast of the fan cowl: between A-A and B-B, low on the nacelle's left side, its tip 0.03 m below the cowl
  // (AC330 2-12-0 p.217 and 2-3-0 p.77: nacelle clearance 0.67 m, with drain mast 0.64 m).
  {
    const x = A + 1.12, s = -0.945, c = Math.sqrt(1 - s * s)
    const skin = s * lower(x), z = c * half(x), tip = -(1.905 + 0.03)
    const rows = [[skin + 0.06, 0.155, 0.062, 0], [skin - 0.02, 0.15, 0.056, 0.02], [lerp(skin, tip, 0.6), 0.125, 0.042, 0.065], [tip + 0.012, 0.1, 0.03, 0.105], [tip, 0.085, 0.022, 0.115]].map(([y, l, w, back]) =>
      ellipse(l, w, 20).map(([px, pz]) => base.clone().add(V(x + px + back, y, z + pz))))
    out.add(name, loft(rows, { capEnd: true }), paint('white'))
  }
  // ---- Fan.
  const spin = 0.71
  // Fan case front flange is the nose cowl joint A; blade stations from the engine section on p.216.
  out.add(name, fanBlades(base.clone().add(V(A, 0, 0)), {
    blades: 20, hand: 1,
    sections: [
      [0.40, 0.085, 0.455, 22, 0, 0.1], [0.6, 0.045, 0.47, 30, -1.5, 0.075], [0.85, 0.035, 0.465, 40, -1, 0.05],
      [1.1, 0.07, 0.45, 49, 1.5, 0.035], [1.3, 0.135, 0.43, 56, 4, 0.026], [1.405, 0.19, 0.415, 60, 6, 0.022],
    ],
  }), paint('fan'))
  const cone = smooth([[spin, 0.004], [spin + 0.1, 0.085], [spin + 0.3, 0.2], [spin + 0.5, 0.295], [spin + 0.7, 0.375], [spin + 0.8, 0.4], [A + 0.5, 0.44]])
  out.add(name, turn(base, V(1, 0, 0), [spin, spin + 0.04, spin + 0.1, spin + 0.2, spin + 0.3, spin + 0.45, spin + 0.6, spin + 0.72, spin + 0.8, A + 0.3, A + 0.5].map((x) => [x, cone(x)] as [number, number]), 56), paint('spinner'))
  out.add(name, swirl(base, cone, { x0: spin + 0.07, x1: spin + 0.36, turns: 1.45, w0: 0.03, w1: 0.11, start: 0.7, hand: 1 }), paint('spiral'))
  // Guide vanes behind the fan and the core inlet.
  {
    const rows: THREE.BufferGeometry[] = []
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      const p = (x: number, r: number, t: number) => base.clone().add(V(x, Math.cos(a + t / r) * r, Math.sin(a + t / r) * r))
      rows.push(loft([0, 0.5, 1].map((k) => [p(2.62 + 0.34 * (1 - k) * 0.3, lerp(0.72, 1.43, k), -0.035), p(2.9, lerp(0.72, 1.43, k), 0.0), p(3.1, lerp(0.72, 1.43, k), 0.012)]), { closed: false, orient: 'none' }))
    }
    for (const g of rows) out.add(name, g, paint('fanDark'))
    out.add(name, turn(base, V(1, 0, 0), [[2.15, 0.46], [2.2, 0.5], [2.3, 0.64], [2.5, 0.72], [2.62, 0.74], [3.1, 0.75]], 56), paint('fanDark'))
    out.add(name, turn(base, V(1, 0, 0), [[3.09, 0.6], [3.09, 1.46]], 56), paint('darkDuct'))
  }
  // ---- Core cowl, primary nozzle, plug.
  out.add(name, turn(base, V(1, 0, 0), [[3.05, 0.78], [3.5, 0.93], [4.1, 1.06], [4.7, 1.09], [5.1, 1.05], [C, 0.965], [D, 0.87], [D, 0.83], [5.5, 0.82]], 72), dark())
  for (const x of [4.75, C - 0.07]) {
    const r = x < 5 ? 1.088 : 0.98
    out.add(name, turn(base, V(1, 0, 0), [[x - 0.006, r + 0.004], [x + 0.006, r + 0.002]], 72), line())
  }
  out.add(name, turn(base, V(1, 0, 0), [[5.6, 0.84], [D, 0.815], [D + 0.2, 0.79], [E - 0.04, 0.762], [E, 0.755], [E, 0.74], [D, 0.765], [5.2, 0.78]], 72, { sharp: 40 }), primary())
  out.add(name, turn(base, V(1, 0, 0), [[5.2, 0.5], [5.7, 0.585], [E - 0.1, 0.585], [E + 0.1, 0.545], [E + 0.12, 0.54], [TIP - 0.06, 0.085], [TIP - 0.01, 0.07], [TIP, 0.05], [TIP, 0.0001]], 64, { sharp: 40 }), plugPaint())
  out.add(name, turn(base, V(1, 0, 0), [[E + 0.104, 0.549], [E + 0.116, 0.545]], 64), line())
  out.add(name, turn(base, V(1, 0, 0), [[5.25, 0.48], [5.25, 0.8]], 48), paint('darkDuct'))
  // Lower bifurcation across the fan duct and its tail (AC330 p.217).
  {
    const wide = smooth([[3.4, 0.02], [3.9, 0.15], [4.6, 0.19], [5.2, 0.17], [C, 0.13], [6.0, 0.03]])
    const low = smooth([[3.4, 1.5], [4.6, 1.55], [5.0, 1.63], [C, 1.515], [6.0, 1.4]])
    const rows = [3.4, 3.7, 4.0, 4.4, 4.8, 5.15, 5.4, C, 5.75, 5.9, 6.0].map((x) => {
      const w = wide(x), y0 = x > D ? -lerp(1.0, 1.3, (x - D) / 0.12) : -0.75, y1 = -low(x)
      return [[w, y0], [w, (y0 + y1) / 2], [w, y1 + w], [w * 0.7, y1 + w * 0.3], [0, y1], [-w * 0.7, y1 + w * 0.3], [-w, y1 + w], [-w, (y0 + y1) / 2], [-w, y0]].map(([z, y]) => base.clone().add(V(x, y, z)))
    })
    out.add(name, loft(rows, { closed: true, capEnd: true }), paint('white'))
  }
  pylon(out, cast, side, name, base)
}
function round2(x: number, r: number) {
  return Array.from({ length: SEG }, (_, j) => {
    const a = (j / SEG) * Math.PI * 2
    return V(x, Math.sin(a) * r, Math.cos(a) * r)
  })
}

/** Pylon: a smooth fairing from the fan cowl's crown to the wing's leading edge and back under the wing. */
function pylon(out: Collector, cast: Cast, side: 1 | -1, name: string, base: THREE.Vector3) {
  const z = base.z
  const top = (x: number) => cast(V(x, 12, z), V(0, -1, 0), 12)
  const bot = (x: number) => cast(V(x, 0.2, z), V(0, 1, 0), 10)
  // Leading edge of the wing at the pylon.
  let le = ENGINE.x + 2
  for (; le < ENGINE.x + 9; le += 0.02) { const h = top(le); if (h && h.point.y > 3.5) break }
  const ly = (top(le + 0.03)!.point.y + bot(le + 0.06)!.point.y) / 2
  const x0 = base.x + 1.15, xEnd = base.x + 9.6
  // Crown line of the fairing: cowl top, a gentle rise, then under the wing's upper skin.
  const crown = smooth([
    [x0, base.y + upper(1.15) - 0.06], [x0 + 0.25, base.y + upper(1.4) + 0.07], [x0 + 0.8, base.y + upper(1.9) + 0.26], [lerp(x0, le, 0.62), lerp(base.y + 2.02, ly + 0.2, 0.62)], [le - 0.25, ly + 0.19],
    [le + 0.35, (top(le + 0.35)?.point.y ?? ly) + 0.015], [le + 0.9, (top(le + 0.9)?.point.y ?? ly) - 0.05], [le + 1.3, (top(le + 1.3)?.point.y ?? ly) - 0.25],
  ])
  // Underside: inside the cowl, then the heat shield above the nozzle, rising to the wing aft of the plug.
  const floor = smooth([
    [x0, base.y + 1.5], [base.x + 3.6, base.y + 1.2], [base.x + C - 0.3, base.y + 0.95], [base.x + D, base.y + 0.8], [base.x + E, base.y + 0.68], [base.x + 7.0, base.y + 0.86],
    [base.x + 8.0, lerp(base.y + 0.9, bot(base.x + 8.0)!.point.y, 0.55)], [xEnd, (bot(xEnd)?.point.y ?? ly) + 0.06],
  ])
  const wide = smooth([[x0, 0.02], [x0 + 0.1, 0.17], [x0 + 0.35, 0.29], [x0 + 1, 0.385], [base.x + 3.4, 0.4], [base.x + 5.2, 0.375], [base.x + 6.6, 0.32], [base.x + 8, 0.22], [xEnd, 0.02]])
  const xs = [0, 0.06, 0.14, 0.25, 0.42, 0.65, 0.9, 1.25, 1.7, 2.2, 2.7, 3.2, 3.7, 4.2, 4.6, 5.0, 5.4, 5.8, 6.2, 6.6, 7.0, 7.5, 8.0, 8.4].map((d) => x0 + d).filter((x) => x < xEnd)
  xs.push(xEnd)
  const rows = xs.map((x) => {
    const inWing = x > le + 1.3
    const yt = inWing ? (bot(x)?.point.y ?? ly) + 0.06 : crown(x)
    const yb = Math.min(floor(x), yt - 0.02)
    const w = wide(x)
    const rTop = inWing ? 0.02 : Math.min(w * 0.95, 0.34), rBot = Math.min(0.1, w * 0.5, (yt - yb) * 0.3)
    const ring: THREE.Vector3[] = []
    const arc = (cy: number, r: number, ry: number, a0: number, a1: number, sgn: number, n: number) => {
      for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n); ring.push(V(x, cy + Math.sin(a) * ry, z + sgn * (w - r) + Math.cos(a) * r)) }
    }
    const ry = Math.min(rTop, (yt - yb) * 0.45)
    arc(yt - ry, rTop, ry, 0, Math.PI / 2, 1, 6)
    arc(yt - ry, rTop, ry, Math.PI / 2, Math.PI, -1, 6)
    arc(yb + rBot, rBot, rBot, Math.PI, Math.PI * 1.5, -1, 3)
    arc(yb + rBot, rBot, rBot, Math.PI * 1.5, Math.PI * 2, 1, 3)
    for (const point of ring) {
      point.x += a330WingShift(point)
      point.y += a330WingLift(point.x, point.y, point.z)
    }
    return ring
  })
  out.add(name, loft(rows, { capEnd: true, capStart: true }), pylonGrey())
  // The metal cap at the front of the fairing.
  const cap = rows.slice(0, 6).map((r) => { const c = r.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / r.length); return r.map((p) => p.clone().sub(c).multiplyScalar(1.012).add(c)) })
  out.add(name, loft(cap, {}), paint('bareMetal'))
}


/** A330-900 bogie centre and half-track (AC330 p.65), axle and wheel spacing (§7-2-0). */
export const MAIN_GEAR = { x: 32.05, y: 0.69, z: 10.68 / 2, axles: 1.981 / 2, wheels: 1.397 / 2 }
/** Nose axle 6.67 m from the nose, wheels 0.71 m apart (AC330 2-2-0 p.65). */
export const NOSE_GEAR = { x: 6.67, y: 0.515, wheels: 0.71 / 2 }

const hose = () => material('gear-hose', '#24272a', 0.6, 0.1)
const steel = () => paint('chromeRod')
const leg = () => paint('gear')
const fit = () => material('gear-fitting', '#9aa1a6', 0.4, 0.55)

function mainGear(out: Collector, cast: Cast, side: 1 | -1) {
  const n = 'fit-main-gear'
  const { x: cx, y: ay, z: cz, axles, wheels } = MAIN_GEAR
  // Retain the bay's existing pintles while bringing the truck onto the documented footprint.
  const bayX = 31.725, bayZ = 5.385
  const bay = (dx: number, y: number, dz: number) => V(bayX + dx, y, side * (bayZ + dz))
  const p = (dx: number, y: number, dz: number) => {
    const towardTruck = 1 - THREE.MathUtils.clamp((y - 1.0) / 2.5, 0, 1)
    return V(lerp(bayX, cx, towardTruck) + dx, y, side * (lerp(bayZ, cz, towardTruck) + dz))
  }
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => out.add(n, g, m)
  for (const ax of [-1, 1]) for (const wz of [-1, 1]) {
    const face = (side * wz) as 1 | -1
    wheel(out, n, p(ax * axles, ay, wz * wheels), face, { r: 0.695, width: 0.5, rim: 0.296, hub: 0.1, bolts: 18, holes: 9, grooves: 5 })
    brake(out, n, p(ax * axles, ay, wz * (wheels - 0.07)), -face as 1 | -1, 0.275, 0.2, 7)
  }
  // Axles and bogie beam.
  for (const ax of [-1, 1]) {
    add(bar(p(ax * axles, ay, -wheels + 0.02), p(ax * axles, ay, wheels - 0.02), 0.085, 18), leg())
    add(turn(p(ax * axles, ay, 0), V(0, 0, side), [[-0.2, 0.0001], [-0.2, 0.105], [-0.15, 0.135], [0.15, 0.135], [0.2, 0.105], [0.2, 0.0001]], 24), leg())
  }
  add(turn(p(-axles, ay, 0), V(1, 0, 0), [[0, 0.11], [0.2, 0.125], [0.62, 0.15], [0.86, 0.185], [1.12, 0.185], [1.36, 0.15], [1.78, 0.125], [1.981, 0.11]], 24), leg())
  // Bogie pivot under the sliding tube.
  add(turn(p(0, ay + 0.02, 0), V(0, 0, side), [[-0.31, 0.0001], [-0.31, 0.1], [-0.28, 0.125], [0.28, 0.125], [0.31, 0.1], [0.31, 0.0001]], 24), fit())
  for (const k of [-1, 1]) add(beam(p(0, 1.02, k * 0.17), p(0, ay - 0.06, k * 0.235), V(1, 0, 0), 0.34, 0.1, 0.24, 0.09, 0.5), leg())
  // The main fitting and its sliding tube share one centreline from pintle to truck.
  const top = bay(-0.40, 4.02, -0.02), foot = p(0, 0.95, 0)
  const low = top.clone().lerp(foot, (top.y - 1.63) / (top.y - foot.y))
  const d = low.clone().sub(top), L = d.length()
  add(turn(top, d, [[0, 0.0001], [0, 0.15], [0.06, 0.19], [0.5, 0.205], [L - 0.62, 0.195], [L - 0.5, 0.2], [L - 0.36, 0.2], [L - 0.34, 0.235], [L - 0.04, 0.235], [L, 0.215], [L, 0.0001]], 32), leg())
  add(turn(low, foot.clone().sub(low), [[-0.2, 0.152], [0.62, 0.152], [0.66, 0.17], [0.73, 0.185], [0.75, 0.0001]], 32), steel())
  // The grounding stud mounts forward of the sliding tube at the lower articulation.
  // AC330 pp.396, 398 give the stud station and show its attachment to the leg.
  const studSeat = V(31.56, 1.50, side * 5.34)
  add(beam(low, studSeat, V(0, 1, 0), 0.15, 0.19, 0.085, 0.075, 0.7), leg())
  // Pintle frame: cross beam to the forward pintle and the brace back to the leg.
  const fwd = p(-1.18, 3.72, -0.02)
  add(beam(fwd, p(-0.42, 3.62, -0.02), V(0, 0, 1), 0.22, 0.2, 0.28, 0.26, 0.5), leg())
  add(beam(fwd, p(-0.2, 2.3, -0.02), V(0, 0, 1), 0.15, 0.13, 0.17, 0.16, 0.6), leg())
  add(bar(fwd.clone().add(V(0, 0, -0.2)), fwd.clone().add(V(0, 0, 0.2)), 0.12, 20), fit())
  add(beam(p(-0.62, 2.96, -0.02), p(-0.24, 2.96, -0.02), V(0, 0, 1), 0.12, 0.1, 0.16, 0.12, 0.5), leg())
  // Side stay: folding strut to the gear bay, with its lock links.
  const s0 = p(-0.15, 1.9, -0.22), s1 = p(-0.08, 2.72, -0.93), s2 = p(0.0, 3.62, -1.72)
  add(bar(p(-0.16, 1.9, -0.16), p(-0.16, 1.9, -0.3), 0.1, 16), fit())
  add(beam(s0, s1, V(1, 0, 0), 0.13, 0.12, 0.17, 0.14, 0.7), leg())
  for (const k of [-1, 1]) add(beam(s1.clone().add(V(k * 0.085, 0, 0)), s2.clone().add(V(k * 0.12, 0, 0)), V(1, 0, 0), 0.055, 0.16, 0.06, 0.19, 0.5), leg())
  add(bar(s1.clone().add(V(-0.17, 0, 0)), s1.clone().add(V(0.17, 0, 0)), 0.075, 16), fit())
  add(beam(s1, p(-0.22, 3.12, -0.42), V(1, 0, 0), 0.08, 0.1, 0.06, 0.07, 0.6), fit())
  add(beam(p(-0.22, 3.12, -0.42), p(-0.34, 3.5, -0.12), V(1, 0, 0), 0.06, 0.07, 0.09, 0.1, 0.6), fit())
  // The downlock cylinder spans the side-stay and lock-stay linkage (AC330 p.155).
  const lockBase = s2.clone().add(V(0, 0.02, side * 0.12))
  const lockEye = s1.clone().add(V(0.02, 0.26, -side * 0.2))
  const lockSeal = lockBase.clone().lerp(lockEye, 0.62)
  add(bar(lockBase, lockSeal, 0.054, 16), leg())
  add(bar(lockSeal, lockEye, 0.026, 14), steel())
  // Retraction actuator beside the leg's head.
  add(bar(p(-0.52, 3.72, -0.16), p(-0.36, 2.72, -0.28), 0.085, 18), leg())
  add(bar(p(-0.36, 2.72, -0.28), p(-0.28, 2.34, -0.22), 0.045, 14), steel())
  // Torque links behind the leg.
  const apex = p(0.52, 1.30, 0)
  for (const k of [-1, 1]) {
    add(beam(p(0.11, 1.72, k * 0.17), apex.clone().add(V(0, 0.02, k * 0.045)), V(0, 0, 1), 0.06, 0.15, 0.05, 0.09, 0.5), leg())
    add(beam(p(0.13, 0.98, k * 0.17), apex.clone().add(V(0, -0.02, k * 0.045)), V(0, 0, 1), 0.06, 0.13, 0.05, 0.08, 0.5), leg())
  }
  add(bar(apex.clone().add(V(0, 0, -0.12)), apex.clone().add(V(0, 0, 0.12)), 0.05, 16), fit())
  for (const y of [1.72, 0.98]) add(bar(p(0.12, y, -0.22), p(0.12, y, 0.22), 0.052, 16), fit())
  // Articulating links and pitch trimmer in front of the leg.
  const k0 = p(-0.31, 1.86, 0), k1 = p(-0.46, 1.36, 0), k2 = p(-0.66, 0.86, 0)
  for (const k of [-1, 1]) add(beam(k0.clone().add(V(0, 0, k * 0.1)), k1.clone().add(V(0, 0, k * 0.06)), V(0, 0, 1), 0.045, 0.11, 0.04, 0.08, 0.5), leg())
  add(beam(k1, k2, V(0, 0, 1), 0.07, 0.09, 0.06, 0.07, 0.6), leg())
  add(beam(p(-0.14, 1.86, 0), k0, V(0, 0, 1), 0.24, 0.14, 0.2, 0.1, 0.5), leg())
  for (const q of [k0, k1, k2]) add(bar(q.clone().add(V(0, 0, -0.13)), q.clone().add(V(0, 0, 0.13)), 0.042, 14), fit())
  add(bar(k1.clone().add(V(0.03, 0.1, 0)), p(0.06, 1.56, 0.0), 0.06, 16), fit())
  // Brake rods from each axle to the pivot.
  for (const k of [-1, 1]) for (const ax of [-1, 1]) {
    add(bar(p(ax * axles * 0.98, ay - 0.22, k * 0.3), p(ax * 0.1, ay - 0.28, k * 0.3), 0.032, 12), fit())
    add(beam(p(ax * axles, ay - 0.05, k * 0.36), p(ax * axles * 0.98, ay - 0.25, k * 0.31), V(1, 0, 0), 0.12, 0.05, 0.08, 0.05, 0.5), fit())
  }
  // Hydraulic lines and the brake hoses.
  for (const k of [-1, 1]) {
    add(pipe([p(-0.28, 3.55, k * 0.15), p(-0.16, 2.6, k * 0.19), p(-0.03, 1.8, k * 0.22), p(0.1, 1.5, k * 0.2)], 0.016, 8), steel())
    add(pipe([p(-0.22, 3.5, k * 0.19), p(-0.1, 2.5, k * 0.21), p(0.02, 1.78, k * 0.235)], 0.011, 8), hose())
    add(pipe([p(0.1, 1.5, k * 0.2), p(0.42, 1.18, k * 0.24), p(0.2, 0.92, k * 0.27), p(0.55, 0.8, k * 0.3), p(axles - 0.1, ay + 0.14, k * 0.4)], 0.017, 8, 36), hose())
    add(pipe([p(0.08, 1.52, k * 0.21), p(0.0, 1.2, k * 0.3), p(-0.1, 0.96, k * 0.3), p(-0.5, 0.82, k * 0.3), p(-axles + 0.1, ay + 0.14, k * 0.4)], 0.017, 8, 36), hose())
  }
  // Leg doors: the fixed fairing door and the hinged door above it (AC330 p.155; outline from the side view on p.135).
  const skinY = (dx: number) => cast(bay(dx, 0.3, 0.34), V(0, 1, 0), 6)?.point.y ?? 3.7
  const u = V(1, 0, 0), up = V(0, 1, -side * 0.085).normalize()
  const door = (pts: [number, number][]) => {
    const g = plate(bay(0, 0, 0.67), u, up, pts, 0.035)
    add(g, paint('white'))
  }
  const hinge = 3.02
  door([[-1.74, 2.0], [-1.6, 1.9], [-0.86, 1.86], [-0.8, 1.52], [0.16, 1.66], [0.02, hinge], [-1.72, hinge]])
  door([[-1.72, hinge + 0.02], [0.015, hinge + 0.02], [-0.05, skinY(-0.05) - 0.03], [-0.6, skinY(-0.6) - 0.03], [-1.2, skinY(-1.2) - 0.03], [-1.7, skinY(-1.7) - 0.03]])
  for (const y of [2.1, 2.75]) add(beam(p(-0.18, y, 0.16), bay(-0.34, y, 0.62 - y * 0.085), V(1, 0, 0), 0.1, 0.06, 0.16, 0.06, 0.5), leg())
  // Landing-gear pin at the wing: the forward and aft pintle fittings meet the skin.
  add(turn(p(-0.4, 3.98, -0.02), V(1, 0, 0), [[-0.16, 0.0001], [-0.16, 0.13], [0.16, 0.13], [0.16, 0.0001]], 20), fit())
}

export interface Lamps { lens: THREE.Material; bracket: THREE.Material }

/** Visible port turnoff optic on Delta A330-941 fleet 3401, above the steering actuator. */
function portTurnoffLamp(out: Collector, at: THREE.Vector3, lens: THREE.Material) {
  const name = 'light-turnoff-left'
  const axis = V(-0.85, -0.12, 0.5).normalize()
  const across = V(0, 1, 0).cross(axis).normalize()
  const up = axis.clone().cross(across)
  const radius = 0.088
  const housing = material('turnoff-port-housing', '#504a37', 0.49, 0.3)
  const rim = material('turnoff-port-rim', '#c8b68b', 0.36, 0.38)
  out.add(name + '-housing', turn(at, axis, [
    [-0.104, 0.0001], [-0.104, radius * 0.73], [-0.095, radius * 0.94],
    [-0.036, radius * 1.02], [-0.011, radius * 1.05], [0, radius * 1.02],
  ], 36), housing)
  out.add(name + '-rim', turn(at, axis, [
    [-0.009, radius * 0.99], [-0.008, radius * 1.055], [0.003, radius * 1.08],
    [0.011, radius * 1.04], [0.013, radius * 0.94], [0.008, radius * 0.925],
  ], 40), rim)
  const glassRadius = radius * 0.94
  out.add(name, turn(at, axis, [[0.007, glassRadius], [0.0125, glassRadius * 0.98], [0.0125, 0.0001]], 44), lens)

  // The ridges run vertically on two banks divided by a horizontal median strip.
  const face = at.clone().addScaledVector(axis, 0.0135)
  const fluteRadius = glassRadius * 0.94
  for (let i = -6; i <= 6; i += 1) {
    const x = i * fluteRadius / 7
    const limit = Math.sqrt(fluteRadius ** 2 - x ** 2)
    const mid = face.clone().addScaledVector(across, x)
    for (const sign of [-1, 1]) {
      const near = mid.clone().addScaledVector(up, sign * 0.004)
      const far = mid.clone().addScaledVector(up, sign * limit)
      out.add(name, bar(near, far, 0.00135, 6), lens)
    }
  }
  out.add(name, bar(face.clone().addScaledVector(across, -fluteRadius), face.clone().addScaledVector(across, fluteRadius), 0.0017, 8), lens)
}

function noseGear(out: Collector, add0: Add, mats: Lamps) {
  const n = 'fit-nose-gear'
  const { x: ax, y: ay, wheels } = NOSE_GEAR
  const p = (dx: number, y: number, z: number) => V(ax + dx, y, z)
  const add = (g: THREE.BufferGeometry, m: THREE.Material) => out.add(n, g, m)
  for (const s of [1, -1] as const) wheel(out, n, p(0, ay, s * wheels), s, { r: 0.52, width: 0.375, rim: 0.206, hub: 0.075, bolts: 12, holes: 8, grooves: 4 }, 52)
  add(bar(p(0, ay, -wheels + 0.03), p(0, ay, wheels - 0.03), 0.06, 18), leg())
  // The leg leans aft towards its head (AC330 p.137); kept clear of the external power panel behind it.
  const at = (y: number, f = 0, z = 0) => p(((y - ay) / 2.43) * 0.22 + f, y, z)
  const top = at(2.95), low = at(1.42), foot = at(0.42)
  const L = top.distanceTo(low)
  add(turn(top, low.clone().sub(top), [[0, 0.0001], [0, 0.1], [0.04, 0.115], [0.55, 0.115], [L - 0.5, 0.12], [L - 0.38, 0.16], [L - 0.1, 0.165], [L - 0.02, 0.13], [L, 0.0001]], 28), leg())
  // Steering collar.
  add(turn(at(1.58), low.clone().sub(top), [[0, 0.14], [0.02, 0.195], [0.13, 0.195], [0.16, 0.14]], 28), fit())
  add(turn(low, foot.clone().sub(low), [[-0.05, 0.096], [0.62, 0.096], [0.64, 0.12], [0.86, 0.125], [0.96, 0.11], [1.0, 0.06], [1.0, 0.0001]], 28), steel())
  add(turn(at(0.58, -0.005), V(0, 0, 1), [[-0.16, 0.0001], [-0.16, 0.075], [-0.12, 0.105], [0.12, 0.105], [0.16, 0.075], [0.16, 0.0001]], 22), leg())
  // Trunnions and side braces in the bay.
  add(bar(at(2.86, 0, -0.62), at(2.86, 0, 0.62), 0.075, 18), leg())
  for (const s of [1, -1]) add(beam(at(2.2, 0, s * 0.1), at(2.86, 0, s * 0.52), V(1, 0, 0), 0.1, 0.08, 0.08, 0.06, 0.6), leg())
  // Folding drag stay.
  const d0 = at(1.9, -0.16), d1 = p(-0.45, 2.42, 0), d2 = p(-1.35, 3.1, 0)
  for (const s of [1, -1]) add(beam(d0.clone().add(V(0, 0, s * 0.11)), d1.clone().add(V(0, 0, s * 0.1)), V(0, 0, 1), 0.05, 0.11, 0.05, 0.13, 0.5), leg())
  add(beam(d1, d2, V(0, 0, 1), 0.24, 0.15, 0.22, 0.17, 0.5), leg())
  for (const q of [d0, d1]) add(bar(q.clone().add(V(0, 0, -0.16)), q.clone().add(V(0, 0, 0.16)), 0.05, 16), fit())
  add(beam(at(1.9, -0.16), at(1.95, -0.02), V(0, 0, 1), 0.2, 0.16, 0.22, 0.2, 0.5), leg())
  // Lock links and springs between the stay and the leg.
  add(beam(d1, at(2.36, -0.12), V(0, 0, 1), 0.1, 0.06, 0.08, 0.05, 0.5), fit())
  for (const s of [1, -1]) add(bar(at(1.95, -0.14, s * 0.07), p(-0.34, 2.36, s * 0.06), 0.024, 10), steel())
  // The barrel attaches to the airframe on the right. The exposed rod meets the leg (AC330 p.158).
  const fixedEye = p(-0.2, 2.95, -0.22), movingEye = at(2.5, -0.06, -0.17)
  const gland = fixedEye.clone().lerp(movingEye, 0.59)
  add(bar(fixedEye, gland, 0.06, 20), leg())
  add(bar(gland, movingEye, 0.028, 16), steel())
  for (const eye of [fixedEye, movingEye]) {
    add(bar(eye.clone().add(V(0, 0, -0.028)), eye.clone().add(V(0, 0, 0.028)), 0.054, 18), fit())
  }
  // Steering actuators, one each side, pointing forward and outboard.
  for (const s of [1, -1]) {
    const a = at(1.52, -0.13, s * 0.14), b = at(1.55, -0.34, s * 0.42)
    add(bar(a, b, 0.055, 16), leg())
    add(bar(b, b.clone().add(V(-0.07, 0.01, s * 0.1)), 0.04, 14), steel())
    add(turn(at(1.52, -0.1, s * 0.17), V(0, 1, 0.1), [[-0.07, 0.0001], [-0.07, 0.06], [0.07, 0.06], [0.07, 0.0001]], 16), fit())
  }
  // Torque links behind.
  const apex = at(1.06, 0.36)
  for (const s of [1, -1]) {
    add(beam(at(1.44, 0.12, s * 0.095), apex.clone().add(V(0, 0.015, s * 0.035)), V(0, 0, 1), 0.04, 0.09, 0.035, 0.06, 0.5), leg())
    add(beam(at(0.66, 0.1, s * 0.095), apex.clone().add(V(0, -0.015, s * 0.035)), V(0, 0, 1), 0.04, 0.085, 0.035, 0.055, 0.5), leg())
  }
  add(bar(apex.clone().add(V(0, 0, -0.08)), apex.clone().add(V(0, 0, 0.08)), 0.034, 14), fit())
  // Towing bracket ahead of the axle.
  for (const s of [1, -1]) add(beam(at(0.5, -0.06, s * 0.09), at(0.47, -0.27, s * 0.1), V(0, 0, 1), 0.035, 0.1, 0.03, 0.07, 0.4), leg())
  add(bar(at(0.47, -0.25, -0.13), at(0.47, -0.25, 0.13), 0.03, 14), fit())
  // Lines to the steering and the lamps.
  for (const s of [1, -1]) add(pipe([at(2.7, -0.05, s * 0.15), at(2.0, -0.02, s * 0.17), at(1.6, -0.05, s * 0.2), at(1.46, -0.12, s * 0.17)], 0.012, 8), hose())
  add(pipe([at(1.5, 0.16, 0.06), at(1.2, 0.3, 0.09), at(0.9, 0.22, 0.1), at(0.66, 0.08, 0.16)], 0.012, 8), hose())
  // Lamps. The two upper markers are the shared TAXI / T.O. lamps, the two lower ones the runway turnoff
  // lamps (AC330 2-10-0, -900 sheet 2). Sizes of the fixtures are representative.
  const lampAt = (name: string, q: THREE.Vector3, dir: THREE.Vector3, r: number) => {
    const f = dir.clone().normalize()
    const body = turn(q, f, [[-0.12, 0.0001], [-0.12, r * 0.45], [-0.07, r * 0.85], [-0.005, r * 1.06], [0.012, r * 1.06], [0.012, r * 0.96]], 28)
    add(body, fit())
    add0(name, turn(q, f, [[0.004, r * 0.96], [0.02, r * 0.86], [0.032, r * 0.6], [0.037, r * 0.3], [0.038, 0.0001]], 28), mats.lens)
  }
  const strap = (y: number, half: number) => add(beam(at(y, -0.12, -half), at(y, -0.12, half), V(1, 0, 0), 0.06, 0.045, 0.06, 0.045, 0.6), fit())
  // AC330 p.187, front elevation, scaled against the 5.64 m fuselage.
  strap(2.43, 0.45)
  // The fitted lamp clears the forward steering cylinders in the 3401 view.
  // Keep the AC330 lateral station and register the height to the modeled steering hardware.
  const turnoffHeight = 1.72
  for (const s of [1, -1] as const) {
    const hand = s > 0 ? 'left' : 'right'
    lampAt('light-nose-' + hand, at(2.46, -0.2, s * 0.45), V(-1, -0.03, 0), 0.105)
    const q = at(turnoffHeight, -0.16, s * 0.34)
    if (s > 0) portTurnoffLamp(out, q, mats.lens)
    else lampAt('light-turnoff-' + hand, q, V(-0.85, -0.12, s * 0.5), 0.088)
    add0('light-turnoff-' + hand + '-support', bar(at(turnoffHeight, -0.02, s * 0.12), q.clone().add(V(0.06, 0, -s * 0.03)), 0.028, 12), mats.bracket)
  }
}

/** Stations from AC330 2-11-0, "A330-300 A330-900" sheets 1 and 2 (p.196-197), metres from the nose and above the ground. */
function probes(out: Collector, cast: Cast) {
  const n = 'air-data-probes'
  pitot(out, n, cast, 2.44, 4.17, 1)
  pitot(out, n, cast, 2.64, 3.78, 1)
  pitot(out, n, cast, 2.57, 4.06, -1)
  tat(out, n, cast, 3.13, 3.43, 1)
  tat(out, n, cast, 3.1, 3.38, -1)
  aoa(out, n, cast, 7.23, 4.52, 1)
  aoa(out, n, cast, 7.28, 4.37, -1)
  aoa(out, n, cast, 7.28, 3.99, -1)
  for (const [x, y, side] of [[12.51, 3.27, 1], [13.48, 3.23, 1], [14.04, 3.2, 1], [12.48, 3.22, -1], [13.45, 3.12, -1], [13.97, 3.12, -1]] as const) staticPort(out, n, cast, x, y, side)
  iceDetector(out, 'fit-ice-detector', cast, 3.47, 3.33, 1)
  iceDetector(out, 'fit-ice-detector', cast, 3.43, 3.28, -1)
}

/** Antennas from the same sheets. Sizes are representative; stations follow the drawing (blades: the source's own places, which agree). */
function antennas(out: Collector, cast: Cast) {
  const n = 'fit-antennas'
  blade(out, n, cast, 9.05, 1, 0.42, 0.42, 0.22)
  blade(out, n, cast, 39.0, 1, 0.42, 0.42, 0.22)
  blade(out, n, cast, 45.82, 1, 0.34, 0.36, 0.2)
  blade(out, n, cast, 15.25, -1, 0.42, 0.42, 0.22)
  blade(out, n, cast, 37.5, -1, 0.42, 0.42, 0.22)
  for (const x of [6.18, 6.67]) patch(out, n, cast, x, 1, 0.13, 0.13, 0.018)
  patch(out, n, cast, 7.92, 1, 0.3, 0.2, 0.03)
  patch(out, n, cast, 8.55, -1, 0.3, 0.2, 0.03)
  for (const x of [10.4]) blade(out, n, cast, x, 1, 0.09, 0.13, 0.03)
  for (const x of [11.4, 12.4, 13.5]) blade(out, n, cast, x, -1, 0.09, 0.13, 0.03)
  patch(out, n, cast, 16.5, -1, 0.34, 0.14, 0.04)
  for (const x of [41.8, 42.4, 43.4, 43.85]) patch(out, n, cast, x, -1, 0.17, 0.17, 0.008)
}

/** The source's radome rim (height, left) at 1.256 m: true points of the nose section. Between them the mesh is a polygon. */
const RIM: [number, number][] = [
  [4.437, -1.072], [4.157, -0.929], [3.926, -0.726], [3.747, -0.5], [3.652, -0.251], [3.621, -0.021], [3.652, 0.209], [3.747, 0.458], [3.926, 0.684], [4.157, 0.887], [4.437, 1.029],
  [4.68, 1.086], [5.021, 1.087], [5.361, 0.95], [5.527, 0.742], [5.625, 0.46], [5.681, 0.211], [5.722, -0.021], [5.681, -0.253], [5.625, -0.503], [5.527, -0.785], [5.361, -0.992], [5.021, -1.13], [4.68, -1.128],
]
/** A smooth band over the nose joint, and the joint line itself. */
function radomeJoint(out: Collector, cast: Cast) {
  const cy = 4.67, cz = -0.021, X = 1.256, N = 144
  const pts = RIM.map(([y, z]) => ({ a: Math.atan2(y - cy, z - cz), r: Math.hypot(y - cy, z - cz) })).sort((p, q) => p.a - q.a)
  const ext = [...pts.slice(-2).map((p) => ({ a: p.a - 2 * Math.PI, r: p.r })), ...pts, ...pts.slice(0, 2).map((p) => ({ a: p.a + 2 * Math.PI, r: p.r }))]
  const rim = smooth(ext.map((p) => [p.a, p.r] as [number, number]))
  const raw = (x: number, a: number) => {
    const d = V(0, Math.sin(a), Math.cos(a))
    const h = cast(V(x, cy, cz).addScaledVector(d, 3), d.clone().negate(), 3)
    return h ? h.point.sub(V(x, cy, cz)).dot(d) : rim(a)
  }
  const X1 = 1.335
  const xs = [1.06, 1.12, 1.19, X, 1.3, X1]
  const ringOf = (x: number, lift: number) => Array.from({ length: N }, (_, i) => {
    const a = -Math.PI + (i / N) * 2 * Math.PI
    const f = raw(1.06, a), b = raw(X1, a), t = (x - 1.06) / (X1 - 1.06)
    // Quadratic through the two outer rings and the true rim.
    const tm = (X - 1.06) / (X1 - 1.06)
    const c = (rim(a) + 0.002 - lerp(f, b, tm)) / (tm * (1 - tm))
    const r = Math.max(lerp(f, b, t) + c * t * (1 - t), raw(x, a)) + lift
    return V(x, cy + Math.sin(a) * r, cz + Math.cos(a) * r)
  })
  out.add('fit-radome-band', loft(xs.map((x, i) => ringOf(x, i === 0 || i === xs.length - 1 ? -0.004 : 0.0015))), skinWhite())
  out.add('seam-radome', loft([ringOf(X - 0.006, 0.003), ringOf(X + 0.006, 0.003)]), material('panel-joint', '#4b5157', 0.7, 0.05))
}

/** Landing lamp behind the wing-root window (item 11 of AC330 2-10-0, -900 sheet 2). Its inside is representative. */
function rootLamp(add: Add, lamps: Lamps) {
  for (const s of [1, -1] as const) {
    const at = V(22.875, 4.105, s * 3.86 - 0.0)
    add('light-landing-' + (s > 0 ? 'left' : 'right'), turn(at, V(-1, 0, 0), [[-0.01, 0.0001], [-0.01, 0.088], [0.01, 0.092], [0.022, 0.084], [0.036, 0.055], [0.04, 0.0001]], 36), lamps.lens)
  }
}

/** Wipers parked along the lower edge of both windshields (A330-941 3B-NBV, 2024). Fittings are representative. */
function wipers(out: Collector, cast: Cast) {
  const rubber = material('wiper-blade', '#191b1d', 0.8), arm = material('wiper-arm', '#394047', 0.55, 0.45)
  for (const s of [1, -1] as const) {
    const at = (y: number, dz: number, lift: number) => {
      const h = cast(V(-1, y, -0.021 + s * dz), V(1, 0, 0), 6)
      if (!h) throw new Error('no windshield at ' + [y, dz])
      return h.point.addScaledVector(h.normal, lift)
    }
    const n = 'fit-wipers'
    const pivot = at(5.775, 0.15, 0.0)
    out.add(n, turn(pivot, V(-0.55, 0.83, 0), [[-0.01, 0.0001], [-0.01, 0.04], [0.025, 0.036], [0.04, 0.026], [0.04, 0.0001]], 22), arm)
    const a = at(5.79, 0.17, 0.05), b = at(5.86, 0.36, 0.045), c = at(5.895, 0.6, 0.032)
    out.add(n, beam(a, b, V(0, 1, 0), 0.03, 0.018, 0.026, 0.014, 0.6), arm)
    out.add(n, beam(b, c, V(0, 1, 0), 0.026, 0.014, 0.018, 0.012, 0.6), arm)
    const p0 = at(5.868, 0.28, 0.016), p1 = at(5.895, 0.6, 0.016), p2 = at(5.915, 0.87, 0.014)
    out.add(n, bar(p0, p1, 0.011, 8), rubber)
    out.add(n, bar(p1, p2, 0.011, 8, 0.008), rubber)
    out.add(n, bar(c, p1, 0.012, 8), arm)
  }
}

/**
 * Closed-door details traced on F-WTTN 1L and OY-VKP 4R. The cross sections
 * register each original photograph to the top, window and bottom of its existing
 * leaf. This compensates for the oblique nose photograph. No opposite-side copies.
 */
function passengerDoorFittings(out: Collector, cast: Cast) {
  type Point = [number, number]
  type Station = {
    id: string; side: 1 | -1; x: number
    // Photo y, forward edge x, aft edge x, model height (m).
    edges: [number, number, number, number][]
    handle: Point[]; top: Point[]; arrow: Point[]
    sill: [number, number, number][] // image x, upper and lower edge y
  }
  const stations: Station[] = [
    { id: '1l', side: 1, x: 5.957,
      edges: [[72, 249, 380, 6.976], [240, 155, 288, 6.246], [272, 140, 276, 6.106], [322, 121, 260, 5.889], [358, 111, 251, 5.686], [390, 105, 245, 5.506], [524, 88, 236, 4.750]],
      handle: [[193, 274], [190, 290], [182, 317], [173, 343], [167, 348], [163, 362], [177, 362], [182, 349], [180, 343], [189, 317], [199, 291], [202, 274]],
      top: [[188, 273], [208, 273]], arrow: [[167, 340], [176, 305], [179, 300]],
      sill: [[79, 522, 549], [88, 513, 550], [96, 534, 550], [106, 541, 550], [227, 540, 549], [236, 532, 549], [239, 512, 549], [248, 522, 549]] },
    { id: '4r', side: -1, x: 50.893,
      edges: [[79, 384, 110, 7.449], [307, 357, 101, 6.430], [507, 356, 98, 5.223]],
      handle: [[245, 298], [245, 316], [246, 320], [246, 357], [238, 366], [238, 387], [263, 387], [263, 366], [255, 357], [255, 320], [258, 316], [258, 298]],
      top: [[235, 301], [244, 301], [247, 297], [255, 297], [258, 301], [269, 301]], arrow: [[269, 363], [269, 330], [269, 324]],
      sill: [[78, 499, 516], [98, 496, 526], [107, 515, 529], [121, 520, 529], [342, 522, 532], [353, 514, 532], [360, 497, 531], [384, 500, 516]] },
  ]
  const trim = material('door-sill-and-arrow', '#33363a', 0.69)
  const joint = material('door-handle-recess', '#72767a', 0.63)
  for (const station of stations) {
    const name = 'fit-passenger-door-' + station.id
    const at = ([px, py]: Point) => {
      const edges = station.edges
      const next = edges.findIndex((row, i) => i > 0 && row[0] >= py)
      const i = next === -1 ? edges.length - 1 : next
      const a = edges[i - 1], b = edges[i]
      const t = (py - a[0]) / (b[0] - a[0])
      const forward = THREE.MathUtils.lerp(a[1], b[1], t), aft = THREE.MathUtils.lerp(a[2], b[2], t)
      return V(station.x + 1.282 * ((px - forward) / (aft - forward) - 0.5), THREE.MathUtils.lerp(a[3], b[3], t), 9 * station.side)
    }
    const stroke = (points: Point[], width: number, mat: THREE.Material) => {
      const g = seam(cast, points.map(at), () => V(0, 0, -station.side), { width, lift: 0.004, step: 0.035, far: 9 })
      if (g) out.add(name, g, mat)
    }
    stroke(station.handle, 0.008, joint)
    stroke(station.top, 0.010, joint)
    stroke(station.arrow.slice(0, 2), 0.018, trim)
    const skin = (p: Point) => {
      const { x, y } = at(p)
      const h = onSide(cast, x, y, station.side)
      return h.point.add(V(0, 0, 0.007 * station.side))
    }
    const [, [x, y], tip] = station.arrow
    out.add(name, loft([[skin([x - 2, y]), skin([x + 2, y])], [skin([tip[0] - 0.15, tip[1]]), skin([tip[0] + 0.15, tip[1]])]], { closed: false, orient: 'none' }), trim)
    const sill: THREE.Vector3[][] = []
    station.sill.forEach(([sx, upper, lower], i) => {
      const prev = station.sill[Math.max(0, i - 1)]
      const steps = Math.max(1, Math.ceil(Math.abs(sx - prev[0]) / 8))
      for (let j = 1; j <= steps; j++) {
        const t = j / steps, px = THREE.MathUtils.lerp(prev[0], sx, t)
        const top = THREE.MathUtils.lerp(prev[1], upper, t), bottom = THREE.MathUtils.lerp(prev[2], lower, t)
        sill.push([skin([px, top]), skin([px, (top + bottom) / 2]), skin([px, bottom])])
      }
    })
    out.add(name, loft(sill, { closed: false, orient: 'none' }), trim)
  }
}

/** Cargo door outlines: stations 9.53, 44.36 and 47.34 m, widths 2.70, 2.72 and 0.95 m (AC330 2-7-0 p.119-132). */
function cargoDoors(out: Collector, cast: Cast) {
  const joint = material('panel-joint', '#4b5157', 0.7, 0.05)
  for (const [station, x0, x1, y0, y1, r] of [['fwd', 8.18, 10.88, 2.83, 4.58, 0.16], ['aft', 43.0, 45.72, 3.21, 4.94, 0.16], ['bulk', 46.87, 47.82, 3.27, 4.34, 0.1]] as const) {
    const path: THREE.Vector3[] = []
    for (const [cx, cy, a0] of [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180], [x1 - r, y0 + r, 270]] as const)
      for (let i = 0; i <= 6; i++) { const a = ((a0 + i * 15) * Math.PI) / 180; path.push(V(cx + Math.cos(a) * r, cy + Math.sin(a) * r, -9)) }
    const g = seam(cast, path, () => V(0, 0, 1), { closed: true, width: 0.013, step: 0.05, far: 9, lift: 0.005, keep: (p) => p.z < -0.8 })
    if (g) out.add(`fit-cargo-door-${station}`, g, joint)
  }
}

/** Rudder and elevator joints, on the same lines as their picking volumes in mapping.json (AC330 2-2-0 p.65-66). */
function tailJoints(out: Collector, cast: Cast) {
  const joint = material('panel-joint', '#4b5157', 0.7, 0.05)
  const rad = Math.PI / 180
  for (const side of [1, -1] as const) {
    // Rudder: a box leaning 29.96 degrees; its forward face is the hinge line.
    const a = -29.96 * rad
    const at = (u: number, v: number) => V(61.932 + u * Math.cos(a) - v * Math.sin(a), 11.881 + u * Math.sin(a) + v * Math.cos(a), side * 2.4)
    const inFin = (p: THREE.Vector3) => Math.abs(p.z) < 0.7
    const g = seam(cast, [at(-2, -4.72), at(-2, 4.94)], () => V(0, 0, -side), { width: 0.016, step: 0.12, far: 2.6, lift: 0.004, keep: inFin })
    if (g) out.add('fit-rudder-joints', g, joint)
    const foot = seam(cast, [at(-2, -4.72), at(0.6, -4.72 + 2.6 * Math.tan(29.96 * rad))], () => V(0, 0, -side), { width: 0.016, step: 0.1, far: 2.6, lift: 0.004, keep: inFin })
    if (foot) out.add('fit-rudder-joints', foot, joint)
    // Elevator: a box turned 22.52 degrees; forward face and the two ends.
    const b = 22.52 * rad
    const el = (u: number, w: number) => [62.453 + u * Math.cos(b) + w * Math.sin(b), 5.002 - u * Math.sin(b) + w * Math.cos(b)] as const
    for (const dir of [1, -1]) {
      const pt = (u: number, w: number) => { const [x, z] = el(u, w); return V(x, dir > 0 ? 10 : 5, side * z) }
      const near = (p: THREE.Vector3) => p.y > 6.6 && p.y < 8.6
      for (const l of [[pt(-1.3, -4.1), pt(-1.3, 4.168)], [pt(-1.3, 4.168), pt(1.3, 4.168)], [pt(-1.3, -4.1), pt(1.3, -4.1)]]) {
        const e = seam(cast, l, () => V(0, -dir, 0), { width: 0.016, step: 0.1, far: 4, lift: 0.004, keep: near })
        if (e) out.add('fit-elevator-joints', e, joint)
      }
    }
  }
}

// AC330 pp.186–189 give the order and beams. F-WTTN shows two upright windows
// level with the door 2 sill. Their dimensions and spacing are estimates from the photograph.
function scanWindows(out: Collector, cast: Cast) {
  const rim = material('scan-window-rim', '#73787b', 0.34, 0.58)
  const glass = material('scan-window-glass', '#34393c', 0.22, 0.3)
  const optic = material('scan-window-reflector', '#828981', 0.27, 0.58)
  for (const side of [1, -1] as const) {
    for (const [type, x] of [['scan', 14.8], ['engine-scan', 16.15]] as const) {
      const name = 'light-' + type + (side === 1 ? '-left' : '-right')
      const { point, normal } = onSide(cast, x, 4.88, side)
      const surface = (offset: number) => point.clone().addScaledVector(normal, offset)
      out.add(name + '-rim', pad(surface(.002), normal, V(1, 0, 0), .093, .171, .006, .43), rim)
      out.add(name, pad(surface(.005), normal, V(1, 0, 0), .080, .158, .004, .43), glass)
      // The pair of reflector faces can be distinguished in the port-side photograph.
      if (side === 1) for (const dy of [-.037, .037]) {
        const centre = surface(.008).add(V(0, dy, 0))
        out.add(name + '-optics', turn(centre, normal, [[0, .027], [.002, .024], [.004, .011], [.004, 0]], 20), optic)
      }
    }
  }
}

export function buildA330Exterior(cast: Cast, add: Add, lamps: Lamps) {
  const out = new Collector()
  for (const side of [1, -1] as const) {
    engine(out, cast, side)
    mainGear(out, cast, side)
  }
  noseGear(out, add, lamps)
  scanWindows(out, cast)
  buildA330Wing(out, cast)
  probes(out, cast)
  antennas(out, cast)
  radomeJoint(out, cast)
  rootLamp(add, lamps)
  wipers(out, cast)
  passengerDoorFittings(out, cast)
  cargoDoors(out, cast)
  tailJoints(out, cast)
  if (process.env.SURFACES) console.log('SURFACES ' + JSON.stringify(surfaceOutlines(cast)))
  out.flush(add)
}
