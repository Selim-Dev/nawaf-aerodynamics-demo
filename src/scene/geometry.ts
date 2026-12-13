/**
 * Small procedural-geometry toolkit used by the placeholder airliner and by
 * the systems layer (fuel tanks are slices of the wing surface).
 * All coordinates are aircraft-frame metres (see src/data/schema.ts).
 */
import * as THREE from 'three'
import type { Surface, V3 } from '../data/schema'
import { filletedPath } from './routeCurve'

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _n = new THREE.Vector3()

/**
 * Builds an indexed grid surface. Each quad's winding is chosen so its face
 * normal agrees with `outward`, which keeps lighting correct without having
 * to reason about parameter directions.
 */
export function gridSurface(
  rows: number,
  cols: number,
  pos: (i: number, j: number) => THREE.Vector3,
  outward: (p: THREE.Vector3) => THREE.Vector3,
  closedCols = false,
): THREE.BufferGeometry {
  const positions: number[] = []
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const p = pos(i, j)
      positions.push(p.x, p.y, p.z)
    }
  const index: number[] = []
  const P = (k: number) => _a.set(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]).clone()
  for (let i = 0; i < rows - 1; i++)
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j
      const b = (i + 1) * cols + j
      const c = (i + 1) * cols + j + 1
      const d = i * cols + j + 1
      pushQuad(index, a, b, c, d, P(a), P(b), P(c), P(d), outward)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  if (closedCols) weldSeamNormals(g, rows, cols)
  return g
}

function pushQuad(
  index: number[],
  a: number, b: number, c: number, d: number,
  pa: THREE.Vector3, pb: THREE.Vector3, pc: THREE.Vector3, pd: THREE.Vector3,
  outward: (p: THREE.Vector3) => THREE.Vector3,
) {
  const center = pa.clone().add(pb).add(pc).add(pd).multiplyScalar(0.25)
  _b.subVectors(pc, pa)
  _c.subVectors(pd, pb)
  _n.crossVectors(_b, _c) // diagonal cross: robust when one edge is degenerate
  if (_n.lengthSq() < 1e-14) {
    _b.subVectors(pb, pa)
    _c.subVectors(pd, pa)
    _n.crossVectors(_b, _c)
  }
  if (_n.dot(outward(center)) >= 0) index.push(a, b, c, a, c, d)
  else index.push(a, c, b, a, d, c)
}

/** Averages normals on the duplicated first/last column of a closed surface. */
function weldSeamNormals(g: THREE.BufferGeometry, rows: number, cols: number) {
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i < rows; i++) {
    const a = i * cols
    const b = i * cols + cols - 1
    _a.fromBufferAttribute(n, a).add(_b.fromBufferAttribute(n, b)).normalize()
    n.setXYZ(a, _a.x, _a.y, _a.z)
    n.setXYZ(b, _a.x, _a.y, _a.z)
  }
  n.needsUpdate = true
}

/** Merges geometries that only have position + normal (+ optional uv). */
export function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  let offset = 0
  for (const g of geos) {
    if (!g.getAttribute('normal')) g.computeVertexNormals()
    const p = g.getAttribute('position')
    const n = g.getAttribute('normal')
    for (let k = 0; k < p.count; k++) {
      pos.push(p.getX(k), p.getY(k), p.getZ(k))
      nor.push(n.getX(k), n.getY(k), n.getZ(k))
    }
    if (g.index) for (let k = 0; k < g.index.count; k++) idx.push(g.index.getX(k) + offset)
    else for (let k = 0; k < p.count; k++) idx.push(k + offset)
    offset += p.count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  out.setIndex(idx)
  return out
}

/** NACA 00xx half-thickness distribution, as a fraction of chord, at chord station c. */
export function nacaHalf(c: number, tc: number) {
  return 5 * tc * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4)
}

export interface PanelOptions {
  /** Mirror to the starboard side (z -> -z). */
  mirror?: boolean
  /** Scales thickness, e.g. 0.8 for a tank that sits inside the skin. */
  shrink?: number
  chordSteps?: number
  spanSteps?: number
}

/** Point on a lifting surface at span fraction s, chord fraction c, side +1 top / -1 bottom. */
export function surfacePoint(s: Surface, sf: number, cf: number, side: number, shrink = 1, mirror = false) {
  const le = new THREE.Vector3().fromArray(s.rootLE).lerp(new THREE.Vector3().fromArray(s.tipLE), sf)
  if (s.spanStation) {
    const [fraction, z] = s.spanStation
    le.z = sf <= fraction ? THREE.MathUtils.lerp(s.rootLE[2], z, sf / fraction)
      : THREE.MathUtils.lerp(z, s.tipLE[2], (sf - fraction) / (1 - fraction))
  }
  let chord = THREE.MathUtils.lerp(s.rootChord, s.tipChord, sf)
  if (s.planform) {
    let i = 1
    while (i < s.planform.length - 1 && le.z > s.planform[i][0]) i++
    const a = s.planform[i - 1], b = s.planform[i]
    const f = THREE.MathUtils.clamp((le.z - a[0]) / (b[0] - a[0]), 0, 1)
    le.x = THREE.MathUtils.lerp(a[1], b[1], f)
    le.y += THREE.MathUtils.lerp(a[3], b[3], f)
    chord = THREE.MathUtils.lerp(a[2], b[2], f) - le.x
  }
  const tc = THREE.MathUtils.lerp(s.thickness[0], s.thickness[1], sf)
  const half = nacaHalf(cf, tc) * chord * shrink
  const p = le.add(new THREE.Vector3(cf * chord, 0, 0)).addScaledVector(new THREE.Vector3().fromArray(s.normal), half * side)
  if (mirror) p.z = -p.z
  return p
}

/**
 * A closed solid slice of a lifting surface between span fractions
 * `span[0]..span[1]` and chord fractions `chord[0]..chord[1]`.
 * Used for wings, control surfaces and the fuel tanks inside the wing.
 */
export function liftingPanel(
  s: Surface,
  span: [number, number],
  chord: [number, number],
  opts: PanelOptions = {},
): THREE.BufferGeometry {
  const { mirror = false, shrink = 1, chordSteps = 14, spanSteps = 6 } = opts
  const normal = new THREE.Vector3().fromArray(s.normal)
  if (mirror) normal.z = -normal.z
  const spanDir = new THREE.Vector3().fromArray(s.tipLE).sub(new THREE.Vector3().fromArray(s.rootLE)).normalize()
  if (mirror) spanDir.z = -spanDir.z

  // Cosine spacing packs stations near the leading edge where curvature is high.
  const cs: number[] = []
  for (let i = 0; i <= chordSteps; i++) {
    const t = i / chordSteps
    const cosT = (1 - Math.cos(t * Math.PI)) / 2
    cs.push(THREE.MathUtils.lerp(chord[0], chord[1], chord[0] === 0 ? cosT : t))
  }
  const ss: number[] = []
  for (let j = 0; j <= spanSteps; j++) ss.push(THREE.MathUtils.lerp(span[0], span[1], j / spanSteps))
  const station = s.spanStation?.[0]
  if (station !== undefined && station > span[0] && station < span[1] && ss.every((v) => Math.abs(v - station) > 1e-6)) {
    ss.push(station)
    ss.sort((a, b) => a - b)
  }

  const P = (sf: number, cf: number, side: number) => surfacePoint(s, sf, cf, side, shrink, mirror)
  const parts: THREE.BufferGeometry[] = []
  for (const side of [1, -1]) {
    parts.push(
      gridSurface(cs.length, ss.length, (i, j) => P(ss[j], cs[i], side), () => normal.clone().multiplyScalar(side)),
    )
  }
  // Caps: trailing edge (and leading edge when the slice starts aft of it).
  const chordCap = (cf: number, dir: number) =>
    gridSurface(2, ss.length, (i, j) => P(ss[j], cf, i === 0 ? 1 : -1), () => new THREE.Vector3(dir, 0, 0))
  parts.push(chordCap(chord[1], 1))
  if (chord[0] > 0.001) parts.push(chordCap(chord[0], -1))
  // Caps at the two span ends.
  const spanCap = (sf: number, dir: number) =>
    gridSurface(2, cs.length, (i, j) => P(sf, cs[j], i === 0 ? 1 : -1), () => spanDir.clone().multiplyScalar(dir))
  parts.push(spanCap(span[0], -1), spanCap(span[1], 1))
  return mergeSimple(parts)
}

/**
 * Surface of revolution around an axis parallel to +X through (y0, z0).
 * `radius` gives the radius at each x; `yOffset` lets the axis bend (fuselage upsweep);
 * `yScale` stretches the section vertically (the A320 fuselage is 3.95 m wide and 4.14 m tall).
 */
export function revolve(
  xs: number[],
  radius: (x: number) => number,
  y0: number,
  z0: number,
  segments = 40,
  yOffset: (x: number) => number = () => 0,
  yScale = 1,
): THREE.BufferGeometry {
  const pos = (i: number, j: number) => {
    const x = xs[i]
    const th = (j / segments) * Math.PI * 2
    const r = radius(x)
    return new THREE.Vector3(x, y0 + yOffset(x) + r * yScale * Math.cos(th), z0 + r * Math.sin(th))
  }
  return gridSurface(
    xs.length,
    segments + 1,
    pos,
    (p) => new THREE.Vector3(0, p.y - (y0 + yOffset(p.x)), p.z - z0),
    true,
  )
}

/** Evenly spaced numbers from a to b inclusive with roughly `step` spacing. */
export function range(a: number, b: number, step: number) {
  const n = Math.max(1, Math.round((b - a) / step))
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)
}

export const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2])

// ---------- Solid kit: detailed hardware (equipment.ts) and pipe fittings (routeGeometry.ts) ----------

/** How one surface of a solid looks. Stored per vertex, so a whole unit stays one mesh and one draw call. */
export interface Finish {
  color: THREE.Color
  rough: number
  metal: number
  /** 1 = shows the circuit colour of the component or route. */
  circuit?: number
  /** 1 = repainted when the component has its own documented `color`. For pipes: 1 = the pipe wall. */
  paint?: number
}

export type Dir = readonly [number, number, number]
/** One section of a turned solid: [height along the axis, radius, finish from here to the next section]. */
export type Section = readonly [number, number, Finish?]

const CREASE = Math.cos((38 * Math.PI) / 180)
const UP = new THREE.Vector3(0, 1, 0)

/** A point on a swept pipe, with its frame and its distance from the start. */
export interface Station { p: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3; b: THREE.Vector3; s: number }

/** Samples a path: straight runs only every `step` metres and at the `extra` distances, bends `bend` times each, without twisting. */
export function pathStations(path: THREE.CurvePath<THREE.Vector3>, step = Infinity, bend = 6, extra: number[] = []): Station[] {
  const out: Station[] = []
  let s = 0
  const add = (p: THREE.Vector3, t: THREE.Vector3) => {
    const last = out[out.length - 1]
    if (last) {
      const d = last.p.distanceTo(p)
      if (d < 1e-6) return
      s += d
    }
    out.push({ p, t: t.normalize(), n: new THREE.Vector3(), b: new THREE.Vector3(), s })
  }
  for (const curve of path.curves) {
    const straight = curve instanceof THREE.LineCurve3
    const length = curve.getLength()
    const n = straight ? Math.max(1, Math.ceil(length / step)) : Math.max(bend, Math.ceil(length / step))
    for (let i = out.length ? 1 : 0; i <= n; i++) add(curve.getPoint(i / n), curve.getTangent(i / n))
  }
  for (const at of extra) {
    const i = out.findIndex((x) => x.s > at)
    if (i < 1 || at - out[i - 1].s < 1e-4 || out[i].s - at < 1e-4) continue
    const a = out[i - 1], b = out[i], k = (at - a.s) / (b.s - a.s)
    out.splice(i, 0, { p: a.p.clone().lerp(b.p, k), t: a.t.clone().lerp(b.t, k).normalize(), n: new THREE.Vector3(), b: new THREE.Vector3(), s: at })
  }
  // Parallel transport: the section never spins around the pipe at a bend.
  const first = out[0]
  const start = Math.abs(first.t.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0)
  first.b.crossVectors(first.t, start).normalize()
  first.n.crossVectors(first.b, first.t).normalize()
  for (let i = 1; i < out.length; i++) {
    const q = new THREE.Quaternion().setFromUnitVectors(out[i - 1].t, out[i].t)
    out[i].n.copy(out[i - 1].n).applyQuaternion(q)
    out[i].b.copy(out[i - 1].b).applyQuaternion(q)
  }
  return out
}

/** Builds one merged mesh out of small machined-looking solids with bevelled edges and smooth normals. */
export class SolidKit {
  private pos: number[] = []
  private nor: number[] = []
  private col: number[] = []
  private fin: number[] = []
  private uvs: number[] = []
  private idx: number[] = []
  private m = new THREE.Matrix4()
  private nm = new THREE.Matrix3()
  private v = new THREE.Vector3()
  private w = new THREE.Vector3()
  /** Texture coordinates written to new vertices (pipes use them for the moving flow bands). */
  uv: [number, number] = [0, 0]

  /** Below 1 the round solids use fewer facets. Set by the caller when a shape comes out too heavy. */
  detail = 1

  get triangles() { return this.idx.length / 3 }

  // Section boundaries fall between complete solids. All sections share the
  // fit of the complete unit, even when a small fitting is picked on its own.
  private sections?: { name: string; vertex: number; index: number }[]
  startSection(name: string) {
    this.sections ??= []
    this.sections.push({ name, vertex: this.pos.length / 3, index: this.idx.length })
  }

  // Record rigid groups before fitting the merged mesh. The pivot must undergo
  // the same basis change, centring and scale as the vertices it controls.
  private joints?: { name: string; first: number; end: number; pivot: THREE.Vector3 }[]
  beginJoint(name: string, origin: Dir) {
    this.joints ??= []
    this.joints.push({ name, first: this.pos.length / 3, end: 0, pivot: new THREE.Vector3(...origin).applyMatrix4(this.m) })
  }
  endJoint() {
    this.joints!.at(-1)!.end = this.pos.length / 3
  }

  /** Draws in a frame at (x, y, z), turned by `q` relative to the current one. */
  at(x: number, y: number, z: number, draw: () => void, q?: THREE.Quaternion, scale: Dir = [1, 1, 1]) {
    const keep = this.m.clone()
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q ?? new THREE.Quaternion(), new THREE.Vector3(...scale)))
    this.nm.getNormalMatrix(this.m)
    draw()
    this.m.copy(keep)
    this.nm.getNormalMatrix(this.m)
  }

  /** Draws in a frame whose +Y axis points along `dir`. */
  aim(x: number, y: number, z: number, dir: Dir, draw: () => void) {
    this.at(x, y, z, draw, new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(...dir).normalize()))
  }

  turn(axis: 'x' | 'y' | 'z', degrees: number, draw: () => void, x = 0, y = 0, z = 0) {
    const a = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0)
    this.at(x, y, z, draw, new THREE.Quaternion().setFromAxisAngle(a, degrees * Math.PI / 180))
  }

  /** `n` copies around the Y axis. */
  around(n: number, draw: (i: number) => void, start = 0) {
    for (let i = 0; i < n; i++) this.turn('y', start + (i * 360) / n, () => draw(i))
  }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, f: Finish) {
    this.v.set(x, y, z).applyMatrix4(this.m)
    this.w.set(nx, ny, nz).applyMatrix3(this.nm).normalize()
    this.pos.push(this.v.x, this.v.y, this.v.z)
    this.nor.push(this.w.x, this.w.y, this.w.z)
    this.col.push(f.color.r, f.color.g, f.color.b)
    this.fin.push(f.rough * 255, f.metal * 255, (f.circuit ?? 0) * 255, (f.paint ?? 0) * 255)
    this.uvs.push(this.uv[0], this.uv[1])
    return this.pos.length / 3 - 1
  }

  /** One triangle, wound to agree with its vertex normals. Slivers are dropped. */
  tri(a: number, b: number, c: number) {
    const p = this.pos, n = this.nor
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2]
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    if (x * x + y * y + z * z < 1e-18) return
    const d = x * (n[a * 3] + n[b * 3] + n[c * 3]) + y * (n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1]) + z * (n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2])
    if (d >= 0) this.idx.push(a, b, c)
    else this.idx.push(a, c, b)
  }

  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }

  /** Box centred at (x, y, z). The edges are bevelled and catch the light. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, f: Finish, bevel = Math.min(w, h, d) * 0.14) {
    const s = [w / 2, h / 2, d / 2]
    if (bevel <= 0) {
      // Small or hidden: six plain faces.
      for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
        const n = [0, 0, 0]
        n[axis] = side
        const u = (axis + 1) % 3, v = (axis + 2) % 3
        const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
          const p = [0, 0, 0]
          p[axis] = side * s[axis]
          p[u] = i * s[u]
          p[v] = j * s[v]
          return this.vert(x + p[0], y + p[1], z + p[2], n[0], n[1], n[2], f)
        })
        this.quad(q[0], q[1], q[2], q[3])
      }
      return
    }
    const b = Math.min(bevel, s[0] * 0.95, s[1] * 0.95, s[2] * 0.95)
    const first = this.pos.length / 3
    for (let c = 0; c < 8; c++) {
      const sign = [c & 1 ? 1 : -1, c & 2 ? 1 : -1, c & 4 ? 1 : -1]
      for (let axis = 0; axis < 3; axis++) {
        const p = [0, 1, 2].map((k) => sign[k] * (k === axis ? s[k] : s[k] - b))
        const n = [0, 0, 0]
        n[axis] = sign[axis]
        this.vert(x + p[0], y + p[1], z + p[2], n[0], n[1], n[2], f)
      }
    }
    const id = (c: number, axis: number) => first + c * 3 + axis
    for (let axis = 0; axis < 3; axis++) {
      const u = 1 << ((axis + 1) % 3), v = 1 << ((axis + 2) % 3), bit = 1 << axis
      for (const side of [0, bit]) this.quad(id(side, axis), id(side | u, axis), id(side | u | v, axis), id(side | v, axis))
      // The four bevels that run along this axis.
      const a1 = (axis + 1) % 3, a2 = (axis + 2) % 3
      for (const q of [0, u, v, u | v]) this.quad(id(q, a1), id(q | bit, a1), id(q | bit, a2), id(q, a2))
    }
    for (let c = 0; c < 8; c++) this.tri(id(c, 0), id(c, 1), id(c, 2))
  }

  /** Turned solid around Y. Corners sharper than 38 degrees stay crisp. `flat` gives facets (a hexagon nut). */
  lathe(sections: Section[], f: Finish, seg = 20, flat = false, x = 0, y = 0, z = 0, arc = [0, 360]) {
    // Round bodies are drawn with fewer facets than asked for: smooth normals hide it.
    // All large ones share one count, so a ring sits evenly on its body.
    if (!flat) seg = seg >= 20 ? Math.round(24 * this.detail ** 0.4) : Math.max(Math.min(seg, 9), Math.round(seg * this.detail))
    const normals: [number, number][] = []
    for (let i = 0; i < sections.length - 1; i++) {
      const dy = sections[i + 1][0] - sections[i][0], dr = sections[i + 1][1] - sections[i][1]
      const l = Math.hypot(dy, dr) || 1
      normals.push([dy / l, -dr / l])
    }
    const blend = (i: number, j: number): [number, number] => {
      const a = normals[i], b = normals[j]
      if (!a || !b || a[0] * b[0] + a[1] * b[1] < CREASE) return normals[i]
      const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1
      return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]
    }
    const angle = (j: number) => (arc[0] + ((arc[1] - arc[0]) * j) / seg) * Math.PI / 180
    let finish = f
    for (let i = 0; i < sections.length - 1; i++) {
      finish = sections[i][2] ?? finish
      const [y0, r0] = sections[i], [y1, r1] = sections[i + 1]
      if (Math.abs(y1 - y0) + Math.abs(r1 - r0) < 1e-7) continue
      const n0 = flat ? normals[i] : blend(i, i - 1), n1 = flat ? normals[i] : blend(i, i + 1)
      if (flat) {
        for (let j = 0; j < seg; j++) {
          const a = angle(j), b = angle(j + 1), mid = (a + b) / 2
          const nx = Math.sin(mid) * n0[0], nz = Math.cos(mid) * n0[0]
          const q = [[a, y0, r0], [b, y0, r0], [b, y1, r1], [a, y1, r1]].map(([t, h, r]) =>
            this.vert(x + r * Math.sin(t), y + h, z + r * Math.cos(t), nx, n0[1], nz, finish))
          this.quad(q[0], q[1], q[2], q[3])
        }
        continue
      }
      const base = this.pos.length / 3
      for (let j = 0; j <= seg; j++) {
        const t = angle(j), sin = Math.sin(t), cos = Math.cos(t)
        this.vert(x + r0 * sin, y + y0, z + r0 * cos, n0[0] * sin, n0[1], n0[0] * cos, finish)
        this.vert(x + r1 * sin, y + y1, z + r1 * cos, n1[0] * sin, n1[1], n1[0] * cos, finish)
      }
      for (let j = 0; j < seg; j++) {
        const k = base + j * 2
        if (r0 > 1e-6) this.tri(k, k + 2, k + 3)
        if (r1 > 1e-6) this.tri(k, k + 3, k + 1)
      }
    }
  }

  /** Cylinder along Y from y to y + h with a chamfered far end. It stands on something, so the near end is open. */
  cyl(x: number, y: number, z: number, r: number, h: number, f: Finish, seg = 16, chamfer = Math.min(r, h) * 0.12, flat = false) {
    this.lathe(chamfer > 0 ? [[0, r], [h - chamfer, r], [h, r - chamfer], [h, 0]] : [[0, r], [h, r], [h, 0]], f, seg, flat, x, y, z)
  }

  /** Shaft or pin along Y with both ends closed. */
  pin(x: number, y: number, z: number, r: number, h: number, f: Finish, seg = 14) {
    const c = Math.min(r, h) * 0.12
    this.lathe([[0, 0], [0, r - c], [c, r], [h - c, r], [h, r - c], [h, 0]], f, seg, false, x, y, z)
  }

  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, f: Finish, seg = 18, rings = 10) {
    const s: Section[] = []
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * Math.PI
      s.push([-Math.cos(a), i === 0 || i === rings ? 0 : Math.sin(a)])
    }
    this.at(x, y, z, () => this.lathe(s, f, seg), undefined, [rx, ry, rz])
  }

  /** Hexagon bolt head standing on a surface at the current origin, along +Y. */
  bolt(x: number, y: number, z: number, r: number, f: Finish, h = r * 0.75) {
    this.lathe([[0, r], [h, r], [h, 0]], f, 6, true, x, y, z)
  }

  /** Bolt heads on a circle in the XZ plane, facing +Y (or -Y with `down`). */
  bolts(n: number, ring: number, y: number, r: number, f: Finish, down = false, start = 0) {
    n = Math.max(4, Math.round(n * Math.min(1, this.detail + 0.15)))
    for (let i = 0; i < n; i++) {
      const a = (start + (i * 360) / n) * Math.PI / 180
      const x = ring * Math.sin(a), z = ring * Math.cos(a)
      if (down) this.turn('x', 180, () => this.bolt(0, 0, 0, r, f), x, y, z)
      else this.bolt(x, y, z, r, f)
    }
  }

  /** Solid with an outline in XY, from z0 to z1, with bevelled front and back edges. */
  prism(outline: readonly (readonly [number, number])[], z0: number, z1: number, f: Finish, bevel = 0.1 * (z1 - z0), crease = CREASE) {
    const pts = THREE.ShapeUtils.isClockWise(outline.map(([x, y]) => new THREE.Vector2(x, y))) ? [...outline].reverse() : [...outline]
    const n = pts.length
    const edge = pts.map((p, i) => {
      const q = pts[(i + 1) % n]
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1
      return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l] as const
    })
    const corner = pts.map((_, i) => {
      const a = edge[(i + n - 1) % n], b = edge[i]
      const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1
      const k = 1 / Math.max(0.5, (x / l) * b[0] + (y / l) * b[1])
      return [(x / l), (y / l), k] as const
    })
    const inset = pts.map((p, i) => [p[0] - corner[i][0] * corner[i][2] * bevel, p[1] - corner[i][1] * corner[i][2] * bevel] as const)
    const faces = THREE.ShapeUtils.triangulateShape(inset.map(([x, y]) => new THREE.Vector2(x, y)), [])
    for (const [z, zs, nz] of [[z1, z1 - bevel, 1], [z0, z0 + bevel, -1]]) {
      const cap = inset.map(([x, y]) => this.vert(x, y, z, 0, 0, nz, f))
      for (const [a, b, c] of faces) this.tri(cap[a], cap[b], cap[c])
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, e = edge[i]
        this.quad(cap[i], cap[j], this.vert(pts[j][0], pts[j][1], zs, e[0], e[1], 0, f), this.vert(pts[i][0], pts[i][1], zs, e[0], e[1], 0, f))
      }
    }
    const smooth = (i: number, k: number) => {
      const a = edge[(i + n) % n], b = edge[(k + n) % n]
      if (a[0] * b[0] + a[1] * b[1] < crease) return a
      const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1
      return [x / l, y / l] as const
    }
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = smooth(i, i - 1), b = smooth(i, i + 1)
      const v = [[pts[i], z0 + bevel, a], [pts[j], z0 + bevel, b], [pts[j], z1 - bevel, b], [pts[i], z1 - bevel, a]] as const
      const q = v.map(([p, z, m]) => this.vert(p[0], p[1], z, m[0], m[1], 0, f))
      this.quad(q[0], q[1], q[2], q[3])
    }
  }

  /** Sweeps a round (or lobed) section along stations. Both ends are closed. */
  sweep(st: Station[], radius: number | ((s: number, angle: number, i: number) => number), f: Finish | ((s: number, angle: number, i: number) => Finish), radial = 10, caps = true) {
    const R = typeof radius === 'number' ? () => radius : radius
    const F = typeof f === 'function' ? f : () => f
    const total = st[st.length - 1].s || 1
    const base = this.pos.length / 3
    st.forEach(({ p, n, b, t, s }, i) => {
      const before = st[Math.max(0, i - 1)], after = st[Math.min(st.length - 1, i + 1)]
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a)
        const r = R(s, a, i)
        const nx = n.x * c + b.x * d, ny = n.y * c + b.y * d, nz = n.z * c + b.z * d
        this.uv = [s / total, j / radial]
        // A swelling wall leans its light with it.
        const slope = typeof radius === 'number' ? 0 : (R(after.s, a, i) - R(before.s, a, i)) / Math.max(1e-6, after.s - before.s)
        this.vert(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx - t.x * slope, ny - t.y * slope, nz - t.z * slope, F(s, a, i))
      }
    })
    const ring = radial + 1
    for (let i = 0; i < st.length - 1; i++) for (let j = 0; j < radial; j++) {
      const k = base + i * ring + j
      this.quad(k, k + 1, k + ring + 1, k + ring)
    }
    if (caps) for (const [i, dir] of [[0, -1], [st.length - 1, 1]] as const) {
      const { p, t } = st[i]
      const centre = this.vert(p.x, p.y, p.z, t.x * dir, t.y * dir, t.z * dir, F(st[i].s, 0, i))
      const rim: number[] = []
      for (let j = 0; j <= radial; j++) {
        const k = (base + i * ring + j) * 3
        // Already in the outer frame: copy the rim rather than transform it twice.
        this.pos.push(this.pos[k], this.pos[k + 1], this.pos[k + 2])
        this.nor.push(this.nor[centre * 3], this.nor[centre * 3 + 1], this.nor[centre * 3 + 2])
        this.col.push(this.col[k], this.col[k + 1], this.col[k + 2])
        const q = (base + i * ring + j) * 4
        this.fin.push(this.fin[q], this.fin[q + 1], this.fin[q + 2], this.fin[q + 3])
        this.uvs.push(0, 0)
        rim.push(this.pos.length / 3 - 1)
      }
      for (let j = 0; j < radial; j++) this.tri(centre, rim[j], rim[j + 1])
    }
    this.uv = [0, 0]
  }

  /** A bent rod, pipe, cable or handle through the given points. */
  rod(points: readonly Dir[], r: number, f: Finish, radial = 8, bend = r * 3) {
    const st = pathStations(filletedPath(points.map((p) => new THREE.Vector3(...p)), bend), Infinity, this.detail < 1 ? 3 : 4)
    this.sweep(st, r, f, Math.max(5, Math.round(radial * this.detail)))
  }

  /** Closes the mesh. With `size`, it is fitted exactly to that box, centred on the origin. */
  build(size?: Dir, withUv = false): THREE.BufferGeometry {
    const pos = new Float32Array(this.pos)
    const nor = new Float32Array(this.nor)
    /** How much the fit stretches each axis. The review page reports uneven fits. */
    let fit: number[] | undefined
    if (size) {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
      for (const v of this.idx) for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], pos[v * 3 + k])
        hi[k] = Math.max(hi[k], pos[v * 3 + k])
      }
      const scale = size.map((s, k) => s / Math.max(1e-9, hi[k] - lo[k]))
      fit = scale
      for (const { pivot } of this.joints ?? []) {
        for (let k = 0; k < 3; k++) pivot.setComponent(k, (pivot.getComponent(k) - (lo[k] + hi[k]) / 2) * scale[k])
      }
      for (let i = 0; i < pos.length; i += 3) {
        let l = 0
        for (let k = 0; k < 3; k++) {
          pos[i + k] = (pos[i + k] - (lo[k] + hi[k]) / 2) * scale[k]
          nor[i + k] /= scale[k]
          l += nor[i + k] ** 2
        }
        l = Math.sqrt(l) || 1
        for (let k = 0; k < 3; k++) nor[i + k] /= l
      }
    }
    const g = new THREE.BufferGeometry()
    if (fit) g.userData.fit = fit
    if (this.joints) g.userData.joints = this.joints
    if (this.sections) g.userData.sections = this.sections
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.col), 3))
    g.setAttribute('finish', new THREE.BufferAttribute(new Uint8Array(this.fin), 4, true))
    if (withUv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uvs), 2))
    g.setIndex(this.idx)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}
