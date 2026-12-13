/** Air data probes, ports and small skin fittings, shaped once and stood on the real skin. */
import * as THREE from 'three'
import { Collector, V, bar, ellipse, loft, material, paint, plate, smooth, turn, type Cast } from './detailAirbusKit.ts'

const satin = () => material('air-data-satin', '#b9b5a8', 0.38, 0.57)
const bore = () => material('probe-inlet', '#252728', 0.92)
const vaneMetal = () => material('angle-vane', '#6b6d6b', 0.42, 0.6)

export function onSide(cast: Cast, x: number, y: number, side: 1 | -1) {
  const h = cast(V(x, y, side * 9), V(0, 0, -side), 10)
  if (!h) throw new Error(`no skin at ${x}, ${y}, ${side}`)
  return h
}
/** Local frame on the skin: n outward, f forward along the skin, u = n x f. */
function frameAt(h: { point: THREE.Vector3; normal: THREE.Vector3 }) {
  const n = h.normal.clone().normalize()
  const f = V(-1, 0, 0).addScaledVector(n, n.x).normalize()
  return { n, f, u: n.clone().cross(f), at: (a: number, b: number, c: number) => h.point.clone().addScaledVector(f, a).addScaledVector(n, b).addScaledVector(n.clone().cross(f), c) }
}
function mastRows(at: (a: number, b: number, c: number) => THREE.Vector3, rows: [number, number, number, number][], count = 18) {
  return rows.map(([h, centre, chord, thick]) => Array.from({ length: count }, (_, i) => {
    const t = (i / count) * Math.PI * 2
    return at(centre + (Math.cos(t) * chord) / 2, h, (Math.sin(t) * thick) / 2)
  }))
}
/** Heated pitot probe: base plate, swept mast and a forward tube with an open mouth. */
export function pitot(out: Collector, name: string, cast: Cast, x: number, y: number, side: 1 | -1) {
  const fr = frameAt(onSide(cast, x, y, side))
  out.add(name, plate(fr.at(-0.01, 0.003, 0), fr.f, fr.u, ellipse(0.075, 0.045, 24), 0.008), satin())
  out.add(name, loft(mastRows(fr.at, [[0, -0.01, 0.11, 0.034], [0.05, 0.0, 0.085, 0.026], [0.105, 0.018, 0.06, 0.024]]), { capEnd: true }), satin())
  const a = fr.at(-0.03, 0.115, 0), tip = fr.at(0.2, 0.118, 0)
  const d = tip.clone().sub(a), L = d.length()
  out.add(name, turn(a, d, [[0, 0.0001], [0.012, 0.012], [0.05, 0.0155], [L - 0.06, 0.013], [L - 0.004, 0.0095], [L, 0.008]], 18), satin())
  out.add(name, turn(a, d, [[L - 0.001, 0.008], [L - 0.012, 0.007], [L - 0.012, 0.0001]], 16, { inward: true }), bore())
}
/** Angle-of-attack sensor: round plate, hub and the small wedge vane that follows the airflow. */
export function aoa(out: Collector, name: string, cast: Cast, x: number, y: number, side: 1 | -1) {
  const h = onSide(cast, x, y, side)
  const fr = frameAt(h)
  out.add(name, turn(h.point.clone().addScaledVector(fr.n, -0.004), fr.n, [[0, 0.088], [0.008, 0.088], [0.011, 0.083], [0.011, 0.0001]], 40, { sharp: 25 }), satin())
  out.add(name, turn(h.point.clone().addScaledVector(fr.n, 0.006), fr.n, [[0, 0.042], [0.014, 0.038], [0.02, 0.03], [0.02, 0.0001]], 28), satin())
  const rows = mastRows(fr.at, [[0.02, -0.045, 0.1, 0.018], [0.06, -0.052, 0.088, 0.014], [0.095, -0.062, 0.066, 0.009]])
  out.add(name, loft(rows, { capEnd: true }), vaneMetal())
}
/** Total air temperature probe: short mast with a forward air scoop on top. */
export function tat(out: Collector, name: string, cast: Cast, x: number, y: number, side: 1 | -1) {
  const fr = frameAt(onSide(cast, x, y, side))
  out.add(name, plate(fr.at(0, 0.003, 0), fr.f, fr.u, ellipse(0.07, 0.05, 24), 0.008), satin())
  out.add(name, loft(mastRows(fr.at, [[0, 0, 0.085, 0.04], [0.05, -0.006, 0.07, 0.034], [0.085, -0.012, 0.06, 0.032]]), { capEnd: true }), satin())
  const a = fr.at(-0.05, 0.1, 0), d = fr.at(0.05, 0.1, 0).sub(a)
  out.add(name, turn(a, d, [[0, 0.0001], [0.005, 0.014], [0.03, 0.02], [0.095, 0.019], [0.1, 0.017]], 18), satin())
  out.add(name, turn(a, d, [[0.099, 0.0165], [0.08, 0.014], [0.08, 0.0001]], 16, { inward: true }), bore())
}
/** Ice detector: swept mast with a thin sensing pin. */
export function iceDetector(out: Collector, name: string, cast: Cast, x: number, y: number, side: 1 | -1) {
  const fr = frameAt(onSide(cast, x, y, side))
  out.add(name, plate(fr.at(0, 0.003, 0), fr.f, fr.u, ellipse(0.055, 0.04, 22), 0.008), satin())
  out.add(name, loft(mastRows(fr.at, [[0, 0, 0.075, 0.034], [0.06, -0.008, 0.05, 0.022]]), { capEnd: true }), satin())
  out.add(name, bar(fr.at(-0.008, 0.055, 0), fr.at(-0.008, 0.09, 0), 0.0045, 10), satin())
}
/** Static port: a bare plate set flush in the skin with a ring of small holes. */
export function staticPort(out: Collector, name: string, cast: Cast, x: number, y: number, side: 1 | -1) {
  const h = onSide(cast, x, y, side)
  const fr = frameAt(h)
  out.add(name, plate(fr.at(0, 0.002, 0), fr.f, fr.u, ellipse(0.07, 0.07, 32), 0.004), satin())
  for (let i = 0; i < 6; i++) {
    const t = (i / 6) * Math.PI * 2
    out.add(name, plate(fr.at(Math.cos(t) * 0.02, 0.0045, Math.sin(t) * 0.02), fr.f, fr.u, ellipse(0.0035, 0.0035, 10), 0.001), bore())
  }
}
/** Blade antenna on the crown or belly. */
export function blade(out: Collector, name: string, cast: Cast, x: number, up: 1 | -1, height: number, chord: number, sweep: number, z = 0) {
  const h = cast(V(x, up > 0 ? 12 : -1, z), V(0, -up, 0), 14)
  if (!h) return
  const p = h.point
  const rows = [[-0.02, 1, 1], [0.15, 0.94, 0.9], [0.6, 0.72, 0.7], [0.92, 0.52, 0.5], [1, 0.4, 0.2]].map(([t, c, w]) => Array.from({ length: 20 }, (_, i) => {
    const a = (i / 20) * Math.PI * 2
    return V(p.x + sweep * t + (Math.cos(a) * chord * c) / 2 + (chord * (1 - c)) / 2, p.y + up * height * t, p.z + Math.sin(a) * 0.022 * w)
  }))
  out.add(name, loft(rows, { capEnd: true }), paint('white'))
  out.add(name, loft([[0, 0.62, 0.075], [0.012, 0.6, 0.07]].map(([dy, l, w]) => ellipse(l * chord, w, 24).map(([a, b]) => V(p.x + a, (cast(V(p.x + a, up > 0 ? 12 : -1, p.z + b), V(0, -up, 0), 14)?.point.y ?? p.y) + up * dy, p.z + b))), { capEnd: true }), paint('white'))
}
/** Low patch antenna (GPS, TCAS, ATC, DME, marker, radio altimeter): a shallow rounded plate. */
export function patch(out: Collector, name: string, cast: Cast, x: number, up: 1 | -1, l: number, w: number, t: number, z = 0) {
  const at = (a: number, b: number) => cast(V(x + a, up > 0 ? 12 : -1, z + b), V(0, -up, 0), 14)?.point
  const prof = smooth([[0, 1], [0.5, 0.97], [0.8, 0.86], [1, 0.6]])
  const rows = [0, 0.4, 0.8, 1].map((k) => ellipse((l / 2) * prof(k), (w / 2) * prof(k), 26).map(([a, b]) => {
    const p = at(a, b)
    return p ? p.add(V(0, up * t * (k - 0.08), 0)) : V(x + a, 0, z + b)
  }))
  out.add(name, loft(rows, { capEnd: true }), paint('white'))
}
