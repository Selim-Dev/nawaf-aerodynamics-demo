/**
 * Shapes for the walk-around items of walkA320.ts, walkB777.ts and the others: blade antennas, low fairings,
 * flat plates, flush handles and joint bands, each laid on the shipped skin by rays (build-details.ts `cast`).
 * Aircraft frame: metres, nose X=0, +X aft, +Y up, +Z left. Where a source gives no third dimension
 * (a blade's thickness, a plate's width), the builders say which generic proportion they use.
 */
import * as THREE from 'three'
import { V, flip, loft, type Cast } from './detailAirbusKit.ts'

export interface Spot {
  point: THREE.Vector3
  /** Outward normal. */
  n: THREE.Vector3
  /** Aft along the skin. */
  u: THREE.Vector3
  /** n × u: to the left of the direction of flight on the top, to the right underneath. */
  w: THREE.Vector3
}

/** A skin point with its local axes. `along` (default +X) sets u. */
export function spot(hit: { point: THREE.Vector3; normal: THREE.Vector3 }, along = V(1, 0, 0)): Spot {
  const n = hit.normal.clone().normalize()
  const u = along.clone().addScaledVector(n, -along.dot(n)).normalize()
  return { point: hit.point.clone(), n, u, w: n.clone().cross(u).normalize() }
}

/** Crown (top = true) or belly point on the centreline at station x, by a vertical ray. */
export function centreline(cast: Cast, x: number, top: boolean, keep?: (node: string) => boolean) {
  const h = cast(V(x, top ? 40 : -20, 0), V(0, top ? -1 : 1, 0), 60)
  return h && (!keep || keep(h.node)) ? h : null
}

/**
 * Point of a fuselage section that lies `drop` below its crown (top) or above its belly (bottom), on one side:
 * how a profile drawing shows an item that stands beside the centreline.
 */
export function offCentre(cast: Cast, x: number, top: boolean, drop: number, side: 1 | -1) {
  const c = centreline(cast, x, top)
  if (!c) return null
  const y = c.point.y + (top ? -drop : drop)
  return cast(V(x, y, side * 8), V(0, 0, -side), 8)
}

/** Lays a point of the local plane onto the skin beneath it, then lifts it by h along the spot's normal. */
function onto(cast: Cast, s: Spot, a: number, b: number, h: number) {
  const p = s.point.clone().addScaledVector(s.u, a).addScaledVector(s.w, b)
  const hit = cast(p.clone().addScaledVector(s.n, 0.4), s.n.clone().negate(), 0.8)
  return (hit ? hit.point : p).addScaledVector(s.n, h)
}

function outwards(g: THREE.BufferGeometry, n: THREE.Vector3, centre: THREE.Vector3) {
  // Flip when most of the surface faces the inside.
  const pos = g.getAttribute('position'), idx = g.index!
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0)
  let sum = 0
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i)); b.fromBufferAttribute(pos, idx.getX(i + 1)); c.fromBufferAttribute(pos, idx.getX(i + 2))
    const mid = a.clone().add(b).add(c).multiplyScalar(1 / 3)
    sum += b.sub(a).cross(c.sub(a)).dot(mid.sub(centre))
  }
  if (sum < 0) flip(g)
  void n
  return g
}

/** Superellipse point of exponent p at angle t, scaled to half sizes ha (along u) and hb (along w). */
const superellipse = (t: number, ha: number, hb: number, p: number): [number, number] => {
  const c = Math.cos(t), s = Math.sin(t)
  return [ha * Math.sign(c) * Math.abs(c) ** (2 / p), hb * Math.sign(s) * Math.abs(s) ** (2 / p)]
}

/**
 * Low fairing or plate that follows the skin: planform `length` × `width` (a superellipse, `p` 2 = ellipse,
 * 4+ = rounded rectangle), height `height`. `profile` gives the height share from the rim (r = 1) to the top (r = 0).
 */
export function fairing(cast: Cast, s: Spot, length: number, width: number, height: number,
  o: { p?: number; profile?: (r: number) => number; seg?: number; sink?: number; centre?: [number, number] } = {}) {
  const p = o.p ?? 2.6, seg = o.seg ?? 40, sink = o.sink ?? 0.004
  const prof = o.profile ?? ((r: number) => Math.sqrt(Math.max(0, 1 - r * r)))
  const [ca, cb] = o.centre ?? [0, 0]
  const radii = [1, 0.985, 0.95, 0.9, 0.82, 0.72, 0.6, 0.46, 0.3, 0.14, 0]
  const rows = radii.map((r) => Array.from({ length: seg }, (_, j) => {
    const [a, b] = superellipse((j / seg) * Math.PI * 2, (length / 2) * r, (width / 2) * r, p)
    return onto(cast, s, ca + a, cb + b, prof(r) * height - (r === 1 ? sink : 0))
  }))
  const g = loft(rows, { closed: true, orient: 'none' })
  return outwards(g, s.n, s.point.clone().addScaledVector(s.n, -1))
}

/** Flat-topped plate profile: vertical-ish rim over the outer `bevel` share of the radius. */
export const flatTop = (bevel = 0.12) => (r: number) => Math.min(1, Math.sqrt(Math.max(0, (1 - r) / bevel)))

/**
 * Blade antenna or drain mast standing on the skin: side profile from the root chord [le0, te0] (m along u from the spot)
 * to the tip chord [le1, te1] at `height`, with a rounded top over the last `round` share. Sections are thin
 * airfoils of thickness `thick` × chord (generic: the profile drawings show only the side). `lean` tips it along w.
 */
export function blade(cast: Cast, s: Spot, o: { le0: number; te0: number; le1: number; te1: number; height: number; thick?: number; round?: number; sink?: number; lean?: number; rows?: number }) {
  const thick = o.thick ?? 0.12, round = o.round ?? 0.3, sink = o.sink ?? 0.01, n = o.rows ?? 14, lean = o.lean ?? 0
  const base = onto(cast, s, (o.le0 + o.te0) / 2, 0, 0)
  const rows: THREE.Vector3[][] = []
  const N = 20
  for (let i = 0; i <= n; i++) {
    const k = i / n
    let le = o.le0 + (o.le1 - o.le0) * k, te = o.te0 + (o.te1 - o.te0) * k
    // Rounded top: the chord closes towards the middle of the tip chord.
    const top = 1 - round
    if (k > top) {
      const q = (k - top) / round, mid = (o.le1 + o.te1) / 2, f = Math.sqrt(Math.max(0, 1 - q * q))
      le = mid + (le - mid) * f
      te = mid + (te - mid) * f
    }
    const chord = Math.max(0.002, te - le), t = Math.max(0.0015, chord * thick * (1 - 0.35 * k))
    const h = -sink + (o.height + sink) * k
    rows.push(Array.from({ length: N }, (_, j) => {
      // Teardrop section: blunt leading edge, fine trailing edge.
      const a = (j / N) * Math.PI * 2, x = (1 - Math.cos(a)) / 2, y = Math.sin(a) * (0.5 * t) * (1 - x) ** 0.6 * Math.min(1, x * 6) ** 0.5
      return base.clone().addScaledVector(s.u, le + x * chord - (o.le0 + o.te0) / 2).addScaledVector(s.w, y + lean * k * o.height).addScaledVector(s.n, h)
    }))
  }
  const g = loft(rows, { closed: true, capEnd: true, orient: 'none' })
  return outwards(g, s.n, base.clone().addScaledVector(s.n, o.height * 0.5))
}

/**
 * A narrow band laid on the skin along a closed outline given in the spot's plane (a, b in metres along u and w):
 * door bands and panel joints. Points are dropped on the skin and lifted by `lift`.
 */
export function band(cast: Cast, s: Spot, path: [number, number][], width: number, lift = 0.003, step = 0.01) {
  // Points no more than `step` apart, so the band follows the skin's facets instead of cutting under them.
  const outline: [number, number][] = []
  path.forEach(([a, b], i) => {
    const [c, d] = path[(i + 1) % path.length], k = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / step))
    for (let j = 0; j < k; j++) outline.push([a + ((c - a) * j) / k, b + ((d - b) * j) / k])
  })
  const n = outline.length, rows: THREE.Vector3[][] = []
  for (let i = 0; i <= n; i++) {
    const [a, b] = outline[i % n], [pa, pb] = outline[(i - 1 + n) % n], [na, nb] = outline[(i + 1) % n]
    let ta = na - pa, tb = nb - pb
    const l = Math.hypot(ta, tb) || 1
    ta /= l; tb /= l
    rows.push([-0.5, 0.5].map((k) => onto(cast, s, a - tb * k * width, b + ta * k * width, lift)))
  }
  const g = loft(rows, { closed: false, orient: 'none' })
  return outwards(g, s.n, s.point.clone().addScaledVector(s.n, -1))
}

/** Flat patch over a closed, star-shaped outline in the spot's plane, dropped on the skin and lifted by `lift` (a painted flap, a placard). */
export function decal(cast: Cast, s: Spot, path: [number, number][], lift = 0.0015, step = 0.01) {
  const outline: [number, number][] = []
  path.forEach(([a, b], i) => {
    const [c, d] = path[(i + 1) % path.length], k = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / step))
    for (let j = 0; j < k; j++) outline.push([a + ((c - a) * j) / k, b + ((d - b) * j) / k])
  })
  const ca = outline.reduce((t, p) => t + p[0], 0) / outline.length, cb = outline.reduce((t, p) => t + p[1], 0) / outline.length
  const pts = [onto(cast, s, ca, cb, lift), ...outline.map(([a, b]) => onto(cast, s, a, b, lift))]
  const P: number[] = [], I: number[] = []
  for (const p of pts) P.push(p.x, p.y, p.z)
  for (let i = 1; i <= outline.length; i++) I.push(0, i, (i % outline.length) + 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  g.computeVertexNormals()
  return outwards(g, s.n, s.point.clone().addScaledVector(s.n, -1))
}

/** Rounded rectangle outline (half sizes ha, hb, corner radius r), as plane points. */
export function roundedOutline(ha: number, hb: number, r: number, per = 6): [number, number][] {
  const out: [number, number][] = []
  for (const [cx, cy, a0] of [[ha - r, hb - r, 0], [-ha + r, hb - r, 90], [-ha + r, -hb + r, 180], [ha - r, -hb + r, 270]] as const)
    for (let i = 0; i <= per; i++) {
      const t = ((a0 + (90 * i) / per) * Math.PI) / 180
      out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)])
    }
  return out
}
