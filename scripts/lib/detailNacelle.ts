/**
 * Close-range engine parts for the Boeing aircraft, built in aircraft-frame metres:
 * smooth cowls, inlet lip, fan, spinner spiral, outlet guide vanes, exhaust and joint lines.
 * The cowl outline is measured on the source model, so the engine keeps its place and size.
 * Angle `a` runs from the top of the cowl towards the outboard side, in radians.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshBVH } from 'three-mesh-bvh'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { frameMatrix, readDoc, worldMatrix } from './gltf.ts'

const root = resolve(import.meta.dirname, '../..')
export type Add = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => void
export type P3 = [number, number, number]

export const paint = (name: string, color: string, metalness: number, roughness: number, clearcoat = 0) =>
  clearcoat
    ? new THREE.MeshPhysicalMaterial({ name, color, metalness, roughness, clearcoat, clearcoatRoughness: 0.14, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ name, color, metalness, roughness, side: THREE.DoubleSide })

export const finishes = {
  bareLip: paint('nacelle-lip', '#d3d6d8', 0.92, 0.3),
  liner: paint('nacelle-liner', '#8d9296', 0.2, 0.55),
  shroud: paint('nacelle-shroud', '#1b1d1f', 0.1, 0.7),
  blade: paint('fan-composite', '#111315', 0.15, 0.32),
  titanium: paint('fan-titanium', '#a9adb1', 0.9, 0.3),
  spinner: paint('fan-spinner', '#15171a', 0.1, 0.4),
  spiral: paint('fan-spiral', '#f2f3f2', 0, 0.45),
  vane: paint('fan-guide-vane', '#4b5054', 0.5, 0.5),
  dark: paint('engine-dark', '#101113', 0.2, 0.8),
  core: paint('engine-core-cowl', '#7c8084', 0.75, 0.4),
  exhaust: paint('engine-exhaust', '#6f675f', 0.9, 0.38),
  plug: paint('engine-plug', '#5f5850', 0.9, 0.42),
  seam: paint('cowl-joint', '#70777d', 0.05, 0.6),
  grey: paint('cowl-fitting', '#9aa0a5', 0.2, 0.5),
}

/** Rays against chosen nodes of a model, in the aircraft frame. */
export async function nodeSkin(id: string, path: string, only: RegExp, not?: RegExp) {
  const aircraft = JSON.parse(readFileSync(join(root, 'src/data/aircraft', id, 'aircraft.json'), 'utf8'))
  const frame = frameMatrix(aircraft.frame)
  const doc = await readDoc(path)
  const positions: number[] = []
  const v = new THREE.Vector3(), el: number[] = []
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    let hit = false, drop = false
    for (let p: typeof node | null = node; p; p = p.getParentNode()) {
      hit ||= only.test(p.getName())
      drop ||= !!not?.test(p.getName())
    }
    if (!hit || drop) continue
    const m = worldMatrix(node).premultiply(frame)
    // The 777 wing is moved onto the centreline by the delivery recipe (build-models).
    if (id === 'b777' && path.endsWith('source.glb'))
      for (let p: typeof node | null = node; p; p = p.getParentNode()) if (p.getName() === 'wing') { m.elements[14] += 0.31; break }
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const pos = prim.getAttribute('POSITION')!, idx = prim.getIndices()?.getArray()
      for (let i = 0; i < (idx ? idx.length : pos.getCount()); i++) {
        pos.getElement(idx ? idx[i] : i, el)
        v.set(el[0], el[1], el[2]).applyMatrix4(m)
        positions.push(v.x, v.y, v.z)
      }
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const bvh = new MeshBVH(g), ray = new THREE.Ray()
  return (o: P3, d: P3, far = 100) => {
    ray.origin.set(...o)
    ray.direction.set(...d).normalize()
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, far)
    if (!hit) return null
    const n = hit.face!.normal.clone()
    if (n.dot(ray.direction) > 0) n.negate()
    return { point: hit.point.clone(), normal: n, distance: hit.distance }
  }
}
export type NodeCast = Awaited<ReturnType<typeof nodeSkin>>

/** A smooth surface over a grid of points. `bands` splits it by row into separate geometries with shared normals. */
export function sheet(rows: P3[][], closed: boolean, bands?: number[], flip = false) {
  const n = rows[0].length, pos: number[] = []
  for (const r of rows) for (const p of r) pos.push(...p)
  const quads = (from: number, to: number) => {
    const idx: number[] = []
    for (let i = from; i < to; i++) for (let j = 0; j < (closed ? n : n - 1); j++) {
      const a = i * n + j, b = i * n + ((j + 1) % n), c = a + n, d = b + n
      if (flip) idx.push(a, b, c, b, d, c)
      else idx.push(a, c, b, b, c, d)
    }
    return idx
  }
  const whole = new THREE.BufferGeometry()
  whole.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  whole.setIndex(quads(0, rows.length - 1))
  whole.computeVertexNormals()
  if (!bands) return [whole]
  const edges = [0, ...bands, rows.length - 1]
  return edges.slice(0, -1).map((from, k) => {
    const g = new THREE.BufferGeometry(), to = edges[k + 1]
    const cut = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
      new THREE.Float32BufferAttribute(Float32Array.from((a.array as Float32Array).slice(from * n * 3, (to + 1) * n * 3)), 3)
    g.setAttribute('position', cut(whole.getAttribute('position')))
    g.setAttribute('normal', cut(whole.getAttribute('normal')))
    g.setIndex(quads(from, to).map((i) => i - from * n))
    return g
  })
}

/** Surface of revolution about a fore-aft line, from [x, r] points. */
export function revolve(profile: [number, number][], y: number, z: number, seg = 96) {
  return sheet(profile.map(([x, r]) => Array.from({ length: seg }, (_, j) => {
    const a = (j / seg) * Math.PI * 2
    return [x, y + r * Math.cos(a), z + r * Math.sin(a)] as P3
  })), true)[0]
}

/** Catmull-Rom through [x, r] points, sampled at n points. */
export function smoothProfile(points: [number, number][], n: number): [number, number][] {
  const c = new THREE.CatmullRomCurve3(points.map(([x, r]) => new THREE.Vector3(x, r, 0)), false, 'centripetal')
  return c.getSpacedPoints(n - 1).map((p) => [p.x, p.y])
}

/** Points through the given stations: cubic interpolation of y over x. */
export function curve(points: [number, number][]) {
  return (x: number) => {
    const n = points.length
    if (x <= points[0][0]) return points[0][1]
    if (x >= points[n - 1][0]) return points[n - 1][1]
    let i = 0
    while (x > points[i + 1][0]) i++
    const m = (k: number) => {
      const a = points[Math.max(0, k - 1)], b = points[Math.min(n - 1, k + 1)]
      return (b[1] - a[1]) / (b[0] - a[0])
    }
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], h = x1 - x0, t = (x - x0) / h
    return y0 * (1 + 2 * t) * (1 - t) ** 2 + m(i) * h * t * (1 - t) ** 2 + y1 * t * t * (3 - 2 * t) + m(i + 1) * h * t * t * (t - 1)
  }
}

/** Radius of a cowl about its axis: rays at many angles, fitted with a few harmonics so strakes and noise drop out. */
export function measuredRadius(cast: NodeCast, y: number, z: number, side: number, stations: number[], reach = 3, order = 3, limit = Infinity) {
  const table = stations.map((x) => {
    let samples: [number, number][] = []
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2
      const d: P3 = [0, Math.cos(a), side * Math.sin(a)]
      const hit = cast([x, y + d[1] * reach, z * side + d[2] * reach], [0, -d[1], -d[2]], reach - 0.4)
      if (hit && reach - hit.distance < limit) samples.push([a, reach - hit.distance])
    }
    // A ray that slips through a joint lands on the inner wall: drop hits far below the outer ones.
    const far = samples.map((q) => q[1]).sort((p, q) => p - q)[Math.floor(samples.length * 0.75)]
    samples = samples.filter((q) => q[1] > far - 0.28)
    let c: number[] = []
    for (let pass = 0; pass < 4; pass++) {
      c = fitHarmonics(samples, order)
      const keep = samples.filter(([a, r]) => Math.abs(harmonic(c, a) - r) < (pass < 2 ? 0.09 : 0.035))
      if (keep.length > 24) samples = keep
    }
    return c
  })
  const comp = Array.from({ length: order * 2 + 1 }, (_, k) => curve(stations.map((x, i) => [x, table[i][k]])))
  const last = stations[stations.length - 1]
  return (x: number, a: number) => {
    const r = harmonic(comp.map((f) => f(Math.min(x, last))), a)
    return x <= last ? r : r + ((r - harmonic(comp.map((f) => f(last - 0.3)), a)) / 0.3) * (x - last)
  }
}
function harmonic(c: number[], a: number) {
  let r = c[0]
  for (let k = 1; k * 2 < c.length; k++) r += c[k * 2 - 1] * Math.cos(k * a) + c[k * 2] * Math.sin(k * a)
  return r
}
function fitHarmonics(samples: [number, number][], order: number) {
  const n = order * 2 + 1
  const row = (a: number) => [1, ...Array.from({ length: order }, (_, k) => [Math.cos((k + 1) * a), Math.sin((k + 1) * a)]).flat()]
  const A = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0))
  for (const [a, r] of samples) {
    const b = row(a)
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) A[i][j] += b[i] * b[j]
      A[i][n] += b[i] * r
    }
  }
  for (let i = 0; i < n; i++) A[i][i] += 1e-6
  for (let i = 0; i < n; i++) {
    let p = i
    for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[p][i])) p = k
    ;[A[i], A[p]] = [A[p], A[i]]
    for (let k = 0; k < n; k++) {
      if (k === i) continue
      const f = A[k][i] / A[i][i]
      for (let j = i; j <= n; j++) A[k][j] -= f * A[i][j]
    }
  }
  return A.map((r, i) => r[n] / r[i])
}

/** A flat band laid on a surface: rows of [edge, edge] points. */
export function band(rows: [P3, P3][], closed: boolean, normal?: (p: P3) => P3) {
  const g = sheet(rows.map(([a, b]) => [a, b]).concat(closed ? [[rows[0][0], rows[0][1]]] : []), false)[0]
  if (normal) {
    const p = g.getAttribute('position'), nrm = g.getAttribute('normal') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) nrm.setXYZ(i, ...normal([p.getX(i), p.getY(i), p.getZ(i)]))
  }
  return g
}

export interface FanSpec {
  blades: number
  /** Blade tip and root radii at the leading edge, and root radius at the trailing edge. */
  tip: number
  hub: number
  hubAft: number
  /** Leading edge station at the root. */
  x: number
  /** Chord at root, mid-span and tip; stagger in degrees from the engine axis at the same places. */
  chord: [number, number, number]
  stagger: [number, number, number]
  /** Leading edge lean along the span (degrees about the axis; positive follows the rotation) at 0, 1/3, 2/3 and the tip. */
  lean: [number, number, number, number]
  /** Forward sweep of the leading edge, metres, at the same places. */
  sweep: [number, number, number, number]
}

/**
 * Fan blades with camber, twist and a titanium leading edge. Both engines turn the same way:
 * anticlockwise seen from the front (the leading edges lead), so this part is not mirrored.
 */
export function fanBlades(f: FanSpec, y: number, z: number) {
  const nSpan = 14, nChord = 9
  const quad = (v: [number, number, number], s: number) => v[0] * (1 - s) * (1 - 2 * s) + v[1] * 4 * s * (1 - s) + v[2] * s * (2 * s - 1)
  const lean = curve([0, 1 / 3, 2 / 3, 1].map((s, i) => [s, f.lean[i]])), sweep = curve([0, 1 / 3, 2 / 3, 1].map((s, i) => [s, f.sweep[i]]))
  // One section loop: trailing edge, pressure side, leading edge, suction side, back to the trailing edge.
  const loop: [number, number][] = []
  const spaced = (k: number) => 0.5 - 0.5 * Math.cos((Math.PI * k) / nChord)
  for (let k = nChord; k >= 0; k--) loop.push([spaced(k), -1])
  for (let k = 1; k < nChord; k++) loop.push([spaced(k), 1])
  const body: THREE.BufferGeometry[] = [], edge: THREE.BufferGeometry[] = []
  for (let b = 0; b < f.blades; b++) {
    const a0 = (b / f.blades) * Math.PI * 2
    const rows: P3[][] = []
    for (let i = 0; i <= nSpan; i++) {
      const s = i / nSpan
      const c = quad(f.chord, s), g = quad(f.stagger, s) * Math.PI / 180
      rows.push(loop.map(([u, sideOf]) => {
        const hub = f.hub + (f.hubAft - f.hub) * u - 0.02
        const r = hub + (f.tip - hub) * s
        const thick = 0.5 * c * (0.07 - 0.045 * s) * 2.6 * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4) / 0.5
        const camber = c * (0.09 - 0.06 * s) * 4 * u * (1 - u)
        const off = camber + sideOf * thick
        const ax = u * c * Math.cos(g) - off * Math.sin(g)
        const tan = u * c * Math.sin(g) + off * Math.cos(g)
        const phi = a0 - lean(s) * Math.PI / 180 + tan / r
        return [f.x - sweep(s) + ax, y + r * Math.cos(phi), z + r * Math.sin(phi)] as P3
      }))
    }
    const whole = sheet(rows, true)[0]
    const n = loop.length, idx = whole.index!.array
    const le: number[] = [], rest: number[] = []
    for (let q = 0; q < idx.length; q += 3) {
      const col = Math.min(idx[q] % n, idx[q + 1] % n, idx[q + 2] % n)
      const wraps = Math.max(idx[q] % n, idx[q + 1] % n, idx[q + 2] % n) - col > 2
      ;(!wraps && col >= nChord - 2 && col < nChord + 2 ? le : rest).push(idx[q], idx[q + 1], idx[q + 2])
    }
    const pick = (list: number[]) => {
      const g = new THREE.BufferGeometry()
      const map = new Map<number, number>(), p: number[] = [], nn: number[] = [], out: number[] = []
      const P = whole.getAttribute('position'), N = whole.getAttribute('normal')
      for (const i of list) {
        let k = map.get(i)
        if (k === undefined) {
          map.set(i, (k = map.size))
          p.push(P.getX(i), P.getY(i), P.getZ(i))
          nn.push(N.getX(i), N.getY(i), N.getZ(i))
        }
        out.push(k)
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3))
      g.setIndex(out)
      return g
    }
    body.push(pick(rest))
    edge.push(pick(le))
  }
  return { body: mergeGeometries(body), edge: mergeGeometries(edge) }
}

/** Spinner and its white spiral. `turn` = angle of the spiral's outer end; it winds clockwise outwards seen from the front when dir = 1. */
export function spinner(profile: [number, number][], y: number, z: number, spiral: { r0: number; r1: number; w0: number; w1: number; start: number; sweep: number }, ball = 0) {
  const at = curve(profile.map(([x, r]) => [r, x]))
  const rows: P3[][] = []
  const n = 72
  for (let i = 0; i <= n; i++) {
    const t = i / n
    const r = spiral.r0 + (spiral.r1 - spiral.r0) * t
    const a = spiral.start + spiral.sweep * t
    const half = 0.5 * (spiral.w0 + (spiral.w1 - spiral.w0) * t)
    rows.push([-1, -0.5, 0, 0.5, 1].map((k) => {
      const q = r + half * k
      return [at(Math.max(q, 0.004)) - 0.002, y + q * Math.cos(a), z + q * Math.sin(a)] as P3
    }))
  }
  const parts = [sheet(rows, false)[0]]
  if (ball) {
    const a = spiral.start, cy = y + spiral.r0 * Math.cos(a), cz = z + spiral.r0 * Math.sin(a)
    const ring: P3[][] = []
    for (let k = 0; k <= 3; k++) ring.push(Array.from({ length: 24 }, (_, j) => {
      const b = (j / 24) * Math.PI * 2, q = (k / 3) * ball
      const py = cy + q * Math.cos(b), pz = cz + q * Math.sin(b)
      return [at(Math.max(Math.hypot(py - y, pz - z), 0.004)) - 0.0035, py, pz] as P3
    }))
    parts.push(sheet(ring, true)[0])
  }
  return { body: revolve(profile, y, z, 64), spiral: mergeGeometries(parts) }
}

/** Straight vanes between an inner and an outer radius (fan outlet guide vanes). */
export function vanes(count: number, x: number, chord: number, rIn: [number, number], rOut: number, sweep: number, y: number, z: number) {
  const out: THREE.BufferGeometry[] = []
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2
    const rows: P3[][] = []
    for (let i = 0; i <= 3; i++) {
      const s = i / 3, r = rIn[0] + (rOut - rIn[0]) * s
      rows.push([0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => {
        const t = -0.07 * u * (2 - u) / r
        return [x + sweep * s + chord * u, y + r * Math.cos(a + t), z + r * Math.sin(a + t)] as P3
      }))
    }
    out.push(sheet(rows, false)[0])
  }
  return mergeGeometries(out)
}

/** Thin fin standing on a surface: outline points along the root, with height, thickness tapering to the edge. */
export function strake(root: P3[], height: number[], outward: P3[], side: P3[], thickness: number) {
  const rows: P3[][] = root.map((p, i) => {
    const o = outward[i], s = side[i], h = height[i]
    const pt = (k: number, w: number): P3 => [p[0] + o[0] * h * k + s[0] * w, p[1] + o[1] * h * k + s[1] * w, p[2] + o[2] * h * k + s[2] * w]
    return [pt(-0.12, thickness), pt(0.5, thickness * 0.7), pt(1, 0.002), pt(1, -0.002), pt(0.5, -thickness * 0.7), pt(-0.12, -thickness)]
  })
  return sheet(rows, false)[0]
}
