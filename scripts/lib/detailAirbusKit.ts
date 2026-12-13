/**
 * Shape helpers for the Airbus exteriors (detailA330.ts, detailA320.ts).
 * Everything is in the aircraft frame: metres, nose at X=0, +X aft, +Y up, +Z left.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PAINTS, type PaintName } from './finish.ts'

export type P3 = [number, number, number]
export type Cast = (origin: THREE.Vector3, dir: THREE.Vector3, far?: number) => { point: THREE.Vector3; normal: THREE.Vector3; node: string } | null
export type Add = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => void
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const UP = V(0, 1, 0)

const paints = new Map<string, THREE.Material>()
/** A finish from finish.ts. The app and the build give equal names one material. */
export function paint(name: PaintName) {
  let m = paints.get(name)
  if (!m) {
    const p: { color: string; metal: number; rough: number; coat?: number } = PAINTS[name]
    m = new THREE.MeshPhysicalMaterial({ name: 'finish-' + name, color: p.color, metalness: p.metal, roughness: p.rough, clearcoat: p.coat ?? 0, clearcoatRoughness: 0.14, side: THREE.DoubleSide })
    paints.set(name, m)
  }
  return m
}
export function material(name: string, color: string, rough: number, metal = 0, coat = 0) {
  let m = paints.get(name)
  if (!m) {
    m = new THREE.MeshPhysicalMaterial({ name, color, roughness: rough, metalness: metal, clearcoat: coat, clearcoatRoughness: 0.12, side: THREE.DoubleSide })
    paints.set(name, m)
  }
  return m
}

/** Joins everything that shares a name and a material, so a part is one draw call. */
export class Collector {
  private parts = new Map<string, { name: string; material: THREE.Material; list: THREE.BufferGeometry[] }>()
  add: Add = (name, geometry, mat) => {
    const key = name + '|' + mat.name
    let p = this.parts.get(key)
    if (!p) this.parts.set(key, (p = { name, material: mat, list: [] }))
    const g = geometry.index ? geometry.clone() : indexed(geometry)
    for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal') g.deleteAttribute(a)
    p.list.push(g)
  }
  flush(add: Add) {
    for (const p of this.parts.values()) add(p.name, p.list.length > 1 ? mergeGeometries(p.list)! : p.list[0], p.material)
  }
}
function indexed(g: THREE.BufferGeometry) {
  const c = g.clone()
  c.setIndex([...Array(c.getAttribute('position').count).keys()])
  return c
}

/**
 * Skin through rows of points. `closed` joins the last point of a row to the first.
 * A row listed in `crease` keeps a hard edge. Normals face away from each row's centre unless `inward`.
 */
export function loft(rows: THREE.Vector3[][], o: { closed?: boolean; crease?: number[]; inward?: boolean; capStart?: boolean; capEnd?: boolean; orient?: 'centre' | 'none' } = {}) {
  const closed = o.closed ?? true
  const cuts = [0, ...(o.crease ?? []).filter((c) => c > 0 && c < rows.length - 1), rows.length - 1]
  const pieces: THREE.BufferGeometry[] = []
  for (let k = 0; k + 1 < cuts.length; k++) pieces.push(strip(rows.slice(cuts[k], cuts[k + 1] + 1), closed))
  if (o.capStart) pieces.push(fan(rows[0]))
  if (o.capEnd) pieces.push(fan([...rows[rows.length - 1]].reverse()))
  const g = pieces.length > 1 ? mergeGeometries(pieces)! : pieces[0]
  if (o.orient === 'none') return g
  // Flip when most of the area faces the rows' centres.
  const centre = V(0, 0, 0)
  const centres = rows.map((r) => r.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / r.length))
  centres.forEach((c) => centre.add(c))
  centre.multiplyScalar(1 / centres.length)
  let sum = 0
  const pos = g.getAttribute('position'), idx = g.index!
  const a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0)
  for (let i = 0; i < idx.count; i += 3) {
    a.fromBufferAttribute(pos, idx.getX(i)); b.fromBufferAttribute(pos, idx.getX(i + 1)); c.fromBufferAttribute(pos, idx.getX(i + 2))
    const mid = a.clone().add(b).add(c).multiplyScalar(1 / 3)
    let best = centres[0]
    for (const q of centres) if (q.distanceToSquared(mid) < best.distanceToSquared(mid)) best = q
    sum += b.sub(a).cross(c.sub(a)).dot(mid.sub(best))
  }
  if (sum < 0 !== !!o.inward) flip(g)
  return g
}
export function flip(g: THREE.BufferGeometry) {
  const idx = g.index!
  for (let i = 0; i < idx.count; i += 3) { const t = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, t) }
  const n = g.getAttribute('normal')
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i))
  return g
}
function strip(rows: THREE.Vector3[][], closed: boolean) {
  const n = rows[0].length, P: number[] = [], I: number[] = []
  for (const r of rows) for (const p of r) P.push(p.x, p.y, p.z)
  const m = closed ? n : n - 1
  for (let i = 0; i + 1 < rows.length; i++)
    for (let j = 0; j < m; j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n
      I.push(a, c, b, b, c, d)
    }
  // Collapsed rows (a point) leave empty triangles behind.
  const keep: number[] = []
  const q = (k: number) => V(P[k * 3], P[k * 3 + 1], P[k * 3 + 2])
  for (let i = 0; i < I.length; i += 3) {
    const [A, B, C] = [q(I[i]), q(I[i + 1]), q(I[i + 2])]
    if (B.sub(A).cross(C.sub(A)).length() > 1e-10) keep.push(I[i], I[i + 1], I[i + 2])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(keep)
  g.computeVertexNormals()
  return g
}
/** Flat cap over a ring of points (fan from its centre). */
export function fan(ring: THREE.Vector3[]) {
  const c = ring.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / ring.length)
  const P = [c.x, c.y, c.z], I: number[] = []
  for (const p of ring) P.push(p.x, p.y, p.z)
  for (let i = 0; i < ring.length; i++) I.push(0, 1 + i, 1 + ((i + 1) % ring.length))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  g.computeVertexNormals()
  return g
}

/** Profile [s, r] turned about an axis; corners sharper than `sharp` degrees stay sharp. */
export function turn(at: THREE.Vector3, dir: THREE.Vector3, profile: [number, number][], seg = 48, o: { inward?: boolean; sharp?: number; from?: number; to?: number } = {}) {
  const d = dir.clone().normalize()
  const u = Math.abs(d.y) < 0.9 ? V(0, 1, 0).cross(d).normalize() : V(1, 0, 0).cross(d).normalize()
  const w = d.clone().cross(u)
  const open = o.from !== undefined
  const count = open ? seg + 1 : seg
  const rows = profile.map(([s, r]) => Array.from({ length: count }, (_, j) => {
    const t = open ? o.from! + ((o.to! - o.from!) * j) / seg : (j / seg) * Math.PI * 2
    return at.clone().addScaledVector(d, s).addScaledVector(u, Math.cos(t) * r).addScaledVector(w, Math.sin(t) * r)
  }))
  const crease: number[] = []
  for (let i = 1; i + 1 < profile.length; i++) {
    const a = V(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1], 0).normalize()
    const b = V(profile[i + 1][0] - profile[i][0], profile[i + 1][1] - profile[i][1], 0).normalize()
    if (a.dot(b) < Math.cos(((o.sharp ?? 32) * Math.PI) / 180)) crease.push(i)
  }
  const g = loft(rows, { closed: !open, crease, orient: 'none' })
  // Outward side: to the left of the profile's direction is away from the axis.
  const i0 = g.index!
  const pos = g.getAttribute('position')
  const A = V(0, 0, 0).fromBufferAttribute(pos, i0.getX(0)), B = V(0, 0, 0).fromBufferAttribute(pos, i0.getX(1)), C = V(0, 0, 0).fromBufferAttribute(pos, i0.getX(2))
  const n = B.clone().sub(A).cross(C.clone().sub(A)).normalize()
  const rel = A.clone().add(B).add(C).multiplyScalar(1 / 3).sub(at)
  const s = rel.dot(d)
  const radial = rel.addScaledVector(d, -s).normalize()
  const [p0, p1] = profile
  const out = radial.multiplyScalar(p1[0] - p0[0]).addScaledVector(d, -(p1[1] - p0[1]))
  if (out.dot(n) < 0 !== !!o.inward) flip(g)
  return g
}

/** A round bar between two points with softened ends. */
export function bar(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 14, r2 = r) {
  const l = a.distanceTo(b), e = Math.min(r, r2) * 0.18
  return turn(a, b.clone().sub(a), [[0, 0.0001], [0, r - e], [e, r], [l - e, r2], [l, r2 - e], [l, 0.0001]], seg, { sharp: 60 })
}
/** Pipe along a path. */
export function pipe(path: THREE.Vector3[], r: number, seg = 8, steps = 0) {
  const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal')
  return new THREE.TubeGeometry(curve, steps || Math.max(6, path.length * 5), r, seg, false)
}
/** Bar with a rounded rectangular section from a to b; `side` is the direction of width w0/w1, the other is h0/h1. */
export function beam(a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3, w0: number, h0: number, w1 = w0, h1 = h0, round = 0.3) {
  const d = b.clone().sub(a).normalize()
  const s = side.clone().addScaledVector(d, -side.dot(d)).normalize()
  const t = d.clone().cross(s)
  const ring = (at: THREE.Vector3, w: number, h: number) => roundRect(w, h, round).map(([x, y]) => at.clone().addScaledVector(s, x).addScaledVector(t, y))
  return loft([ring(a, w0, h0), ring(b, w1, h1)], { capStart: true, capEnd: true })
}
/** Rounded rectangle outline, centred, as x/y pairs. */
export function roundRect(w: number, h: number, round = 0.3, n = 3): [number, number][] {
  const r = Math.min(w, h) * 0.5 * round, out: [number, number][] = []
  for (const [cx, cy, a0] of [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]] as const)
    for (let i = 0; i <= n; i++) {
      const t = ((a0 + (90 * i) / n) * Math.PI) / 180
      out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)])
    }
  return out
}
/** Plate with an outline in the plane (u, v) at `at`, thickness t along the plane's normal. */
export function plate(at: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, outline: [number, number][], t: number) {
  const U = u.clone().normalize(), N = U.clone().cross(v).normalize(), W = N.clone().cross(U)
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 8 })
  g.translate(0, 0, -t / 2)
  g.applyMatrix4(new THREE.Matrix4().makeBasis(U, W, N).setPosition(at))
  return g
}
/** Rectangle pad standing on a surface point. */
export function pad(at: THREE.Vector3, normal: THREE.Vector3, along: THREE.Vector3, w: number, h: number, t: number, round = 0.4) {
  const n = normal.clone().normalize()
  const u = along.clone().addScaledVector(n, -along.dot(n)).normalize()
  return plate(at, u, n.clone().cross(u), roundRect(w, h, round, 4), t)
}
export function ringAt(at: THREE.Vector3, dir: THREE.Vector3, r0: number, r1: number, t: number, seg = 48) {
  return turn(at, dir, [[0, r0], [0, r1], [t, r1], [t, r0], [0, r0]], seg, { sharp: 20 })
}
export const lerp = THREE.MathUtils.lerp
/** Piecewise-linear lookup with smooth ends. */
export function curve(points: [number, number][]) {
  return (x: number) => {
    if (x <= points[0][0]) return points[0][1]
    for (let i = 1; i < points.length; i++)
      if (x <= points[i][0]) return lerp(points[i - 1][1], points[i][1], (x - points[i - 1][0]) / (points[i][0] - points[i - 1][0]))
    return points[points.length - 1][1]
  }
}
/** Monotone cubic lookup (no overshoot) through points. */
export function smooth(points: [number, number][]) {
  const n = points.length, d: number[] = [], m: number[] = []
  for (let i = 0; i + 1 < n; i++) d.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]))
  m.push(d[0])
  for (let i = 1; i + 1 < n; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]))
  m.push(d[n - 2])
  return (x: number) => {
    if (x <= points[0][0]) return points[0][1]
    if (x >= points[n - 1][0]) return points[n - 1][1]
    let i = 0
    while (x > points[i + 1][0]) i++
    const h = points[i + 1][0] - points[i][0], t = (x - points[i][0]) / h
    return (2 * t ** 3 - 3 * t * t + 1) * points[i][1] + (t ** 3 - 2 * t * t + t) * h * m[i] + (-2 * t ** 3 + 3 * t * t) * points[i + 1][1] + (t ** 3 - t * t) * h * m[i + 1]
  }
}

/**
 * A joint drawn on a skin: each point of a path is dropped on the surface along `dir`
 * and a narrow ribbon is laid just above it, so it can neither float nor sink.
 */
export function seam(cast: Cast, path: THREE.Vector3[], dir: (p: THREE.Vector3) => THREE.Vector3, o: { width?: number; step?: number; lift?: number; far?: number; closed?: boolean; keep?: (p: THREE.Vector3, node: string) => boolean } = {}) {
  const width = o.width ?? 0.012, step = o.step ?? 0.06, lift = o.lift ?? 0.0025
  const pts: THREE.Vector3[] = []
  const src = o.closed ? [...path, path[0]] : path
  for (let i = 0; i + 1 < src.length; i++) {
    const n = Math.max(1, Math.ceil(src[i].distanceTo(src[i + 1]) / step))
    for (let k = 0; k < n; k++) pts.push(src[i].clone().lerp(src[i + 1], k / n))
  }
  pts.push(src[src.length - 1].clone())
  const hits = pts.map((p) => {
    const d = dir(p)
    const h = cast(p, d, o.far ?? 8)
    return h && (!o.keep || o.keep(h.point, h.node)) ? h : null
  })
  const pieces: THREE.BufferGeometry[] = []
  let run: { l: THREE.Vector3; r: THREE.Vector3; n: THREE.Vector3 }[] = []
  const flush = () => {
    if (run.length > 1) {
      const P: number[] = [], N: number[] = [], I: number[] = []
      run.forEach((q, i) => {
        P.push(...q.l.toArray(), ...q.r.toArray()); N.push(...q.n.toArray(), ...q.n.toArray())
        if (i) { const a = (i - 1) * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) }
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
      g.setIndex(I)
      pieces.push(g)
    }
    run = []
  }
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i]
    if (!h) { flush(); continue }
    const prev = hits[i - 1] ?? h, next = hits[i + 1] ?? h
    if (i && hits[i - 1] && hits[i - 1]!.point.distanceTo(h.point) > step * 4) flush()
    const t = next.point.clone().sub(prev.point)
    if (t.lengthSq() < 1e-9) continue
    const n = h.normal.clone()
    const side = t.normalize().cross(n).normalize()
    // Each edge lands on the skin itself, so the ribbon follows facets.
    const edge = (s: number) => {
      const p = h.point.clone().addScaledVector(side, s * width / 2)
      const q = cast(p.clone().addScaledVector(n, 0.04), n.clone().negate(), 0.09)
      return q ? q.point.addScaledVector(q.normal, lift) : p.addScaledVector(n, lift)
    }
    run.push({ l: edge(-1), r: edge(1), n })
  }
  flush()
  return pieces.length ? (pieces.length > 1 ? mergeGeometries(pieces)! : pieces[0]) : null
}

// ------------------------------------------------------------------ wheels

export interface WheelSpec {
  r: number
  width: number
  /** Rim radius (bead) and the dish of the outer face. */
  rim: number
  hub: number
  bolts: number
  holes: number
  grooves?: number
}
/** Tyre, rim, hub cap, tie bolts and ventilation holes. `side` is the outward direction along Z. */
export function wheel(c: Collector, name: string, at: THREE.Vector3, side: 1 | -1, s: WheelSpec, seg = 56) {
  const Z = V(0, 0, side)
  const w = s.width / 2
  // Tyre section from the inner bead over the tread to the outer bead.
  const tread: [number, number][] = []
  const g = s.grooves ?? 4
  const flat = w * 0.62
  tread.push([-flat, s.r * 0.985])
  for (let i = 0; i < g; i++) {
    const x = -flat * 0.86 + (flat * 1.72 * (i + 0.5)) / g
    const crown = s.r - 0.012 * (x / flat) ** 2 * (s.r / 0.7)
    tread.push([x - 0.012, crown], [x - 0.008, crown - 0.012], [x + 0.008, crown - 0.012], [x + 0.012, crown])
  }
  tread.push([flat, s.r * 0.985])
  const shoulder = (sgn: number): [number, number][] => [[0.80, 0.95], [0.93, 0.875], [0.995, 0.77], [1, 0.70], [0.965, 0.62]].map(([k, h]) => [sgn * w * k, s.rim + (s.r - s.rim) * ((h - 0.5) / 0.5)] as [number, number])
  const lip = (sgn: number): [number, number][] => [[sgn * w * 0.86, s.rim + 0.012], [sgn * w * 0.84, s.rim - 0.004]]
  const profile: [number, number][] = [...lip(-1).reverse(), ...shoulder(-1).reverse(), ...tread, ...shoulder(1), ...lip(1)]
  c.add(name, turn(at, Z, profile, seg, { sharp: 38 }), paint('tyre'))
  // Rim: a rolled flange, a recessed web and the hub.
  const hub = paint('hub')
  const web = w * 0.50
  const face: [number, number][] = [
    [w * 0.84, s.rim - 0.004], [w * 0.885, s.rim + 0.006], [w * 0.90, s.rim - 0.008], [w * 0.86, s.rim - 0.026],
    [w * 0.70, s.rim - 0.032], [web, s.rim * 0.88], [web * 0.94, s.rim * 0.80], [web * 1.02, s.rim * 0.62], [web * 1.10, s.hub * 1.5], [web * 1.16, s.hub * 1.06],
    [w * 0.90, s.hub], [w * 0.93, s.hub * 0.9], [w * 0.94, s.hub * 0.4], [w * 0.94, 0.0001],
  ]
  c.add(name, turn(at, Z, face, seg, { sharp: 30 }), hub)
  const back: [number, number][] = [[-w * 0.84, s.rim - 0.004], [-w * 0.885, s.rim + 0.004], [-w * 0.88, s.rim - 0.02], [-w * 0.30, s.rim - 0.03]]
  c.add(name, turn(at, Z, back, seg, { sharp: 30, inward: true }), hub)
  // Barrel between the two beads, so nothing shows through.
  c.add(name, turn(at, Z, [[-w * 0.84, s.rim - 0.004], [w * 0.84, s.rim - 0.004]], seg), hub)
  const boltR = s.rim * 0.845
  for (let i = 0; i < s.bolts; i++) {
    const t = (i / s.bolts) * Math.PI * 2
    const p = at.clone().add(V(Math.cos(t) * boltR, Math.sin(t) * boltR, side * (web * 0.94)))
    c.add(name, turn(p, Z, [[0, 0.017], [0.020, 0.017], [0.024, 0.012], [0.024, 0.0001]], 8, { sharp: 30 }), paint('gear'))
  }
  const holeR = s.rim * 0.715
  const size = Math.min(0.046, (Math.PI * holeR) / s.holes * 0.56)
  for (let i = 0; i < s.holes; i++) {
    const t = ((i + 0.5) / s.holes) * Math.PI * 2
    const p = at.clone().add(V(Math.cos(t) * holeR, Math.sin(t) * holeR, side * (web * 0.985 + 0.010)))
    const radial = V(Math.cos(t), Math.sin(t), 0)
    c.add(name, plate(p, V(-Math.sin(t), Math.cos(t), 0), radial, ellipse(size, size * 0.72), 0.003), paint('darkDuct'))
  }
}
export const ellipse = (a: number, b: number, n = 14): [number, number][] => Array.from({ length: n }, (_, i) => [a * Math.cos((i / n) * 2 * Math.PI), b * Math.sin((i / n) * 2 * Math.PI)])
/** Multi-disc brake pack behind a wheel: torque-plate ring with pistons. */
export function brake(c: Collector, name: string, at: THREE.Vector3, inboard: 1 | -1, r: number, t: number, pistons: number) {
  const Z = V(0, 0, inboard)
  c.add(name, turn(at, Z, [[0, r * 0.5], [0, r], [t * 0.16, r * 0.985], [t * 0.2, r * 0.94], [t * 0.36, r * 0.94], [t * 0.4, r * 0.985], [t * 0.56, r], [t, r * 0.96], [t, r * 0.35]], 40, { sharp: 28 }), paint('darkDuct'))
  for (let i = 0; i < pistons; i++) {
    const a = (i / pistons) * Math.PI * 2
    const p = at.clone().add(V(Math.cos(a) * r * 0.72, Math.sin(a) * r * 0.72, inboard * t))
    c.add(name, turn(p, Z, [[-0.01, r * 0.12], [0.05, r * 0.12], [0.06, r * 0.09], [0.06, 0.0001]], 12), paint('gear'))
  }
}

// ------------------------------------------------------------------ turbofan parts

export interface FanSpec {
  blades: number
  /** Radius, axial leading edge, axial trailing edge (m from the fan's origin), stagger angle at that radius (deg), lean (deg about the axis), thickness share. */
  sections: [number, number, number, number, number, number][]
  /** +1: the tips lead anticlockwise seen from the front. */
  hand: 1 | -1
}
export function fanBlades(at: THREE.Vector3, s: FanSpec, n = 8) {
  const pieces: THREE.BufferGeometry[] = []
  const section = (r: number, x0: number, x1: number, stagger: number, lean: number, thick: number, base: number) => {
    const span = x1 - x0
    const width = span * Math.tan((stagger * Math.PI) / 180)
    const chord = Math.hypot(span, width)
    const mid = (x0 + x1) / 2
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < n * 2; i++) {
      const up = i < n
      const k = up ? i / n : (2 * n - i) / n
      const t = 0.5 - 0.5 * Math.cos(Math.PI * k)
      const half = thick * chord * 0.5 * 2.6 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4) / 0.6 * (up ? 1 : -1)
      const camber = 0.055 * chord * 4 * t * (1 - t)
      const along = (t - 0.5) * chord, across = half + camber
      const ca = span / chord, sa = width / chord
      const x = mid + along * ca - across * sa * 0.5
      // Across the disc: the leading edge leads in the direction of rotation.
      const arc = -along * sa - across * ca
      const ang = base + (s.hand * arc) / r + (s.hand * lean * Math.PI) / 180
      // Angles run anticlockwise seen from the front (looking along +X): from +Y towards +Z is the aircraft's left, the viewer's right.
      pts.push(V(at.x + x, at.y + Math.cos(ang) * r, at.z - Math.sin(ang) * r))
    }
    return pts
  }
  const radii = s.sections.map((q) => q[0])
  const at5 = [1, 2, 3, 4, 5].map((k) => smooth(s.sections.map((q) => [q[0], q[k]] as [number, number])))
  const rows = 12
  for (let b = 0; b < s.blades; b++) {
    const base = (b / s.blades) * Math.PI * 2
    const list = Array.from({ length: rows }, (_, i) => {
      const r = lerp(radii[0], radii[radii.length - 1], i / (rows - 1))
      return section(r, at5[0](r), at5[1](r), at5[2](r), at5[3](r), at5[4](r), base)
    })
    pieces.push(loft(list, { capEnd: true }))
  }
  return mergeGeometries(pieces)!
}
/** A comma-shaped swirl painted on a spinner cone: a ribbon that widens from the tip. */
export function swirl(at: THREE.Vector3, radius: (x: number) => number, o: { x0: number; x1: number; turns: number; w0: number; w1: number; start: number; hand: 1 | -1 }, lift = 0.003) {
  const n = 72, rows: THREE.Vector3[][] = []
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const a = o.start + o.hand * t * o.turns * Math.PI * 2
    const x = lerp(o.x0, o.x1, t)
    const w = Math.max(0.002, lerp(o.w0, o.w1, t) * Math.sqrt(Math.sin(Math.min(1, t * 6, (1 - t) * 14) * Math.PI / 2)))
    rows.push([-0.5, 0.5].map((k) => {
      const xx = x + k * w
      const r = radius(xx) + lift
      return V(at.x + xx - lift * 0.5, at.y + Math.cos(a) * r, at.z - Math.sin(a) * r)
    }))
  }
  return loft(rows, { closed: false, orient: 'none' })
}

/**
 * Lamp cover that wraps the leading edge of a wingtip: a lens-shaped patch laid on the skin, a few
 * millimetres proud of it, so it follows the edge instead of sitting on it as a ball.
 * `surface(x, span, top)` returns the skin's upper or lower point at a station.
 */
export function edgeLens(surface: (x: number, span: number, top: boolean) => { point: THREE.Vector3; normal: THREE.Vector3 } | null, xFrom: number, xTo: number, span: number, half: number, depth: number, lift = 0.006,
  image?: { range: [number, number]; edges: (fraction: number) => [number, number]; pixelX: (fraction: number) => number }) {
  const rows: THREE.Vector3[][] = []
  const uv: number[] = []
  const U = 22, S = 10
  for (let i = 0; i <= U; i++) {
    const fraction = image ? lerp(image.range[0], image.range[1], i / U) : i / U
    const u = -1 + 2 * fraction, z = span + half * u
    let a = xFrom, b = xFrom
    while (b < xTo && !surface(b, z, true)) { a = b; b += 0.02 }
    if (b >= xTo) return null
    for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (surface(m, z, true)) b = m; else a = m }
    const bounds = image?.edges(fraction)
    const width = depth * (bounds ? (bounds[1] - bounds[0]) : Math.sqrt(Math.max(0, 1 - u * u)))
    const row: THREE.Vector3[] = []
    for (let k = -S; k <= S; k++) {
      const s = k / S, d = 0.0015 + Math.pow(Math.abs(s), 1.9) * width
      const h = surface(b + d, z, s > 0)
      if (!h) return null
      // At the very nose both normals lean forward; a straight forward push keeps the sheet smooth.
      const n = h.normal.clone().lerp(V(-1, 0, 0), Math.max(0, 1 - Math.abs(s) * 3)).normalize()
      const edge = Math.min(1, (1 - Math.abs(s)) * 5, (1 - Math.abs(u)) * 6)
      row.push(h.point.clone().addScaledVector(n, lerp(0.0015, lift, edge)))
      if (image && bounds) uv.push(image.pixelX(fraction), lerp(bounds[1], bounds[0], (s + 1) / 2))
    }
    rows.push(row)
  }
  const g = loft(rows, { closed: false, orient: 'none' })
  if (uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  const n = g.getAttribute('normal')
  let sx = 0
  for (let i = 0; i < n.count; i++) sx += n.getX(i)
  return sx > 0 ? flip(g) : g
}
