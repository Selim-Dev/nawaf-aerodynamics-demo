/**
 * Small exterior fittings shared by the Boeing aircraft: probes, static ports, window seals and joint lines,
 * placed on the skin by rays.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { frameMatrix, readDoc, worldMatrix } from './gltf.ts'
import { paint, sheet, type Add, type P3 } from './detailNacelle.ts'

export type SkinCast = (origin: THREE.Vector3, dir: THREE.Vector3, far?: number) => { point: THREE.Vector3; normal: THREE.Vector3 } | null

export const metal = paint('probe-metal', '#b9bdc0', 0.9, 0.32)
export const black = paint('probe-black', '#17191b', 0.3, 0.45)
export const plate = paint('static-plate', '#c9cbca', 0.35, 0.5)

/** A small turned part: profile [along, r] around a direction. */
export function revolveAt(at: P3, dir: P3, profile: [number, number][], seg = 14) {
  const d = new THREE.Vector3(...dir).normalize()
  const u = new THREE.Vector3(Math.abs(d.x) < 0.8 ? 1 : 0, Math.abs(d.x) < 0.8 ? 0 : 1, 0).cross(d).normalize(), v = new THREE.Vector3().crossVectors(d, u)
  return sheet(profile.map(([t, r]) => Array.from({ length: seg }, (_, j) => {
    const a = (j / seg) * Math.PI * 2, p = new THREE.Vector3(...at).addScaledVector(d, t).addScaledVector(u, r * Math.cos(a)).addScaledVector(v, r * Math.sin(a))
    return [p.x, p.y, p.z] as P3
  })), true)[0]
}

export function fittings(cast: SkinCast, add: Add) {
  const at = (x: number, y: number, side: number) => cast(new THREE.Vector3(x, y, side * 8), new THREE.Vector3(0, 0, -side), 10)
  /** Local axes on the skin: outward normal, and the direction aft along the surface. */
  const frame = (hit: { point: THREE.Vector3; normal: THREE.Vector3 }) => {
    const n = hit.normal.clone().normalize()
    const aft = new THREE.Vector3(1, 0, 0).addScaledVector(n, -n.x).normalize()
    const up = new THREE.Vector3().crossVectors(aft, n).normalize()
    return (along: number, lift: number, out: number): P3 => {
      const p = hit.point.clone().addScaledVector(aft, along).addScaledVector(up, lift).addScaledVector(n, out)
      return [p.x, p.y, p.z]
    }
  }
  /** Round plate that follows the curve of the skin, with a soft edge. */
  const disc = (x: number, y: number, side: number, r: number, proud: number, material: THREE.Material, name: string, rim = 0.0015) => {
    const hit = at(x, y, side)
    if (!hit) return null
    const L = frame(hit)
    const rows: P3[][] = [0.02, 0.5, 0.92, 1].map((k) => Array.from({ length: 32 }, (_, j) => {
      const b = (j / 32) * Math.PI * 2
      const p = L(Math.cos(b) * r * k, Math.sin(b) * r * k, 0.2)
      const onto = cast(new THREE.Vector3(...p), hit.normal.clone().negate(), 0.5)
      const q = (onto?.point ?? hit.point).clone().addScaledVector(hit.normal, k === 1 ? rim : proud)
      return [q.x, q.y, q.z] as P3
    }))
    add(name, sheet(rows, true)[0], material)
    return L
  }
  const bolts = (L: ReturnType<typeof frame>, r: number, n: number, out: number) => {
    const g: THREE.BufferGeometry[] = []
    for (let k = 0; k < n; k++) {
      const b = ((k + 0.5) / n) * Math.PI * 2
      const c = L(Math.cos(b) * r, Math.sin(b) * r, out), d = L(Math.cos(b) * r, Math.sin(b) * r, out + 1)
      g.push(revolveAt(c, [d[0] - c[0], d[1] - c[1], d[2] - c[2]], [[-0.004, 0.006], [0.0015, 0.0055], [0.002, 0.001]], 8))
    }
    return mergeGeometries(g)
  }
  const probes = 'air-data-probes'
  /** Angle-of-attack vane: dark round base with a ring of fasteners, vane swept aft. */
  const vane = (x: number, y: number, side: number, base: THREE.Material = black, r = 0.085) => {
    const L = disc(x, y, side, r, 0.004, base, probes)
    if (!L) return
    add(probes, bolts(L, r + 0.03, 16, 0), plate)
    const section = (out: number, x0: number, x1: number, t: number): P3[] => [[x0, 0], [x0 + (x1 - x0) * 0.35, t], [x1, 0], [x0 + (x1 - x0) * 0.35, -t]].map(([u, w]) => L(u, w, out))
    add(probes, sheet([section(0.002, -0.035, 0.055, 0.011), section(0.05, -0.012, 0.072, 0.008), section(0.105, 0.03, 0.084, 0.004)], true)[0], black)
    const c = L(0, 0, 0.003), d = L(0, 0, 1)
    add(probes, revolveAt(c, [d[0] - c[0], d[1] - c[1], d[2] - c[2]], [[-0.002, 0.034], [0.008, 0.032], [0.011, 0.02], [0.011, 0.001]], 20), black)
  }
  /** Pitot probe: strut (leaning forward by `rake`, downwards by `droop`) and a tube pointing forward. */
  const pitot = (x: number, y: number, side: number, rake = 0.035, droop = 0, reach = 0.115) => {
    const L = disc(x, y, side, 0.06, 0.004, metal, probes)
    if (!L) return
    add(probes, bolts(L, 0.047, 8, 0.004), plate)
    const k = reach / 0.115
    const strut = (t: number, chord: number, half: number): P3[] => Array.from({ length: 12 }, (_, j) => {
      const b = (j / 12) * Math.PI * 2
      return L(-rake * t * t + Math.cos(b) * chord * 0.5, -droop * t + Math.sin(b) * half, reach * t)
    })
    add(probes, sheet([strut(0, 0.08, 0.013), strut(0.52, 0.062, 0.011), strut(1, 0.052, 0.0105)], true)[0], metal)
    const tip = L(-rake - 0.185, -droop, reach + 0.003 * k), tail = L(0.035 - rake, -droop, reach + 0.003 * k)
    add(probes, revolveAt(tip, [tail[0] - tip[0], tail[1] - tip[1], tail[2] - tip[2]], [[0.01, 0.005], [0, 0.006], [0.002, 0.0085], [0.05, 0.0105], [0.2, 0.0115], [0.225, 0.008], [0.232, 0.001]], 16), metal)
  }
  /** Total air temperature probe: round base with fasteners and a short housing open at the front. */
  const tat = (x: number, y: number, side: number) => {
    const L = disc(x, y, side, 0.055, 0.005, metal, probes)
    if (!L) return
    add(probes, bolts(L, 0.07, 14, 0), plate)
    const box = (out: number, x0: number, x1: number, t: number): P3[] => [[x0, t], [x1, t], [x1, -t], [x0, -t]].map(([u, w]) => L(u, w, out))
    add(probes, sheet([box(0, -0.028, 0.035, 0.013), box(0.05, -0.024, 0.032, 0.012)], true)[0], metal)
    add(probes, sheet([box(0.05, -0.03, 0.042, 0.016), box(0.085, -0.024, 0.052, 0.013), box(0.086, 0, 0.02, 0.002)], true)[0], metal)
  }
  /** Round static port plate with its small holes. */
  const staticPort = (x: number, y: number, side: number, r: number, proud = 0.0025) => {
    const L = disc(x, y, side, r, proud, plate, probes, proud - 0.001)
    if (!L) return
    const ring = (c: [number, number], q: number) => sheet([0.01, 1].map((k) => Array.from({ length: 12 }, (_, j) => {
      const b = (j / 12) * Math.PI * 2
      return L(c[0] + Math.cos(b) * q * k, c[1] + Math.sin(b) * q * k, proud + 0.001)
    })), true)[0]
    add(probes, mergeGeometries(([[0, 0], [0.008, 0], [-0.008, 0], [0, 0.008], [0, -0.008]] as [number, number][]).map((c) => ring(c, 0.0024))), black)
  }
  return { at, disc, bolts, vane, pitot, tat, staticPort }
}

/** Closed border lines of a surface, in the aircraft frame. */
export async function borderLoops(id: string, path: string, only: RegExp): Promise<P3[][]> {
  const root = resolve(import.meta.dirname, '../..')
  const frame = frameMatrix(JSON.parse(readFileSync(join(root, 'src/data/aircraft', id, 'aircraft.json'), 'utf8')).frame)
  const doc = await readDoc(path)
  const loops: P3[][] = []
  for (const node of doc.getRoot().listNodes()) {
    let hit = false
    for (let p: typeof node | null = node; p && !hit; p = p.getParentNode()) hit = only.test(p.getName())
    if (!hit || !node.getMesh()) continue
    const m = worldMatrix(node).premultiply(frame)
    for (const prim of node.getMesh()!.listPrimitives()) {
      const pos = prim.getAttribute('POSITION')!, el: number[] = [], v = new THREE.Vector3()
      const ids = new Map<string, number>(), pts: P3[] = [], remap: number[] = []
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, el)
        v.set(el[0], el[1], el[2]).applyMatrix4(m)
        const k = [v.x, v.y, v.z].map((q) => Math.round(q * 500)).join(',')
        let n = ids.get(k)
        if (n === undefined) {
          ids.set(k, (n = pts.length))
          pts.push([v.x, v.y, v.z])
        }
        remap.push(n)
      }
      const count = new Map<string, number>(), next = new Map<number, number[]>()
      const idx = prim.getIndices()!.getArray()!
      for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) {
        const a = remap[idx[i + k]], b = remap[idx[i + ((k + 1) % 3)]]
        if (a === b) continue
        const e = a < b ? a + ',' + b : b + ',' + a
        count.set(e, (count.get(e) ?? 0) + 1)
      }
      for (const [e, n] of count) if (n === 1) {
        const [a, b] = e.split(',').map(Number)
        next.set(a, [...(next.get(a) ?? []), b])
        next.set(b, [...(next.get(b) ?? []), a])
      }
      const seen = new Set<number>()
      for (const start of next.keys()) {
        if (seen.has(start)) continue
        const loop: number[] = []
        let cur: number | undefined = start
        while (cur !== undefined && !seen.has(cur)) {
          seen.add(cur)
          loop.push(cur)
          cur = next.get(cur)!.find((q) => !seen.has(q))
        }
        if (loop.length > 5) loops.push(loop.map((i) => pts[i]))
      }
    }
  }
  return loops
}

/** A narrow raised band along a closed line, lying in the line's own surface (or, with `over`, on the skin beside it). */
export function sealBand(loop: P3[], width: number, lift: number, inside: P3, offset = 0, over?: SkinCast) {
  const pts = loop.map((p) => new THREE.Vector3(...p))
  const centre = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length)
  const normal = new THREE.Vector3()
  for (let i = 0; i < pts.length; i++) normal.add(pts[i].clone().sub(centre).cross(pts[(i + 1) % pts.length].clone().sub(centre)))
  if (normal.length() < 0.02) return null
  normal.normalize()
  if (normal.dot(centre.clone().sub(new THREE.Vector3(...inside))) < 0) normal.negate()
  // Even spacing, then a light smoothing that rounds the corners.
  const raw = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0).getSpacedPoints(96).slice(0, 96)
  const smooth = raw.map((p, i) => p.clone().multiplyScalar(0.5).addScaledVector(raw[(i + 95) % 96], 0.25).addScaledVector(raw[(i + 1) % 96], 0.25))
  const across = [[-0.5, 0.35], [-0.3, 1], [0.3, 1], [0.55, 0.15]]
  const base = smooth.map((p, i) => {
    const t = smooth[(i + 1) % 96].clone().sub(smooth[(i + 95) % 96]).normalize()
    const side = new THREE.Vector3().crossVectors(t, normal).normalize()
    if (side.dot(p.clone().sub(centre)) < 0) side.negate()
    return across.map(([w]) => p.clone().addScaledVector(side, offset + w * width))
  })
  // Height of the skin above the line's surface, evened out along the band.
  const raw2 = base.map((r) => r.map((q) => {
    const hit = over?.(q.clone().addScaledVector(normal, 0.2), normal.clone().negate(), 0.3)
    const h = hit ? hit.point.clone().sub(q).dot(normal) : 0
    return Math.abs(h) < 0.08 ? h : 0
  }))
  const height = (i: number, k: number) => Math.max(raw2[i][k], [-2, -1, 0, 1, 2].reduce((s, d) => s + raw2[(i + d + 96) % 96][k], 0) / 5)
  const rows: P3[][] = base.map((r, i) => r.map((q, k) => {
    const v = q.clone().addScaledVector(normal, across[k][1] * lift + (over ? height(i, k) : 0))
    return [v.x, v.y, v.z] as P3
  }))
  rows.push(rows[0])
  return sheet(rows, false)[0]
}
