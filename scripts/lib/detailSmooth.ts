/**
 * Rounds coarse skins. A long edge whose two ends carry different normals bends outward to the curve
 * those normals describe (a point-normal triangle edge), and the triangles beside it are split.
 * Whether an edge bends depends on that edge alone, so neighbours always agree and no crack opens.
 * Hard corners, open borders and flat areas stay exactly as they are.
 */
import type { Document, Primitive } from '@gltf-transform/core'
import * as THREE from 'three'
import { worldMatrix } from './gltf.ts'

export interface SmoothRule {
  /** Aircraft-frame boxes (x0, x1, y0, y1, |z|0, |z|1) whose edges may bend. */
  boxes: [number, number, number, number, number, number][]
  /** Areas that must not move: small fittings in systems.json sit on this skin to the millimetre. */
  skip?: [number, number, number, number, number, number][]
  /** Objects that share an outer surface: normals are averaged inside a group only. */
  group?: (node: string) => string
  node?: RegExp
  material?: RegExp
  crease?: number
  minEdge?: number
  tolerance?: number
  passes?: number
}

interface Work { prim: Primitive; m: THREE.Matrix4; inv: THREE.Matrix4; group: string; pos: number[]; extra: { sem: string; size: number; values: number[] }[]; idx: number[] }

export function smoothFacets(doc: Document, frame: THREE.Matrix4, rules: SmoothRule[]) {
  for (const rule of rules) {
    const work: Work[] = []
    const seen = new Set<Primitive>()
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh || (rule.node && !rule.node.test(node.getName()))) continue
      const m = worldMatrix(node).premultiply(frame)
      for (const prim of mesh.listPrimitives()) {
        if (seen.has(prim) || prim.getMode() !== 4 || !prim.getIndices()) continue
        if (rule.material && !rule.material.test(prim.getMaterial()?.getName() ?? '')) continue
        seen.add(prim)
        const p = prim.getAttribute('POSITION')!, el: number[] = [], v = new THREE.Vector3(), pos: number[] = []
        for (let i = 0; i < p.getCount(); i++) pos.push(...v.fromArray(p.getElement(i, el)).applyMatrix4(m).toArray())
        const extra = prim.listSemantics().filter((s) => s !== 'POSITION').map((sem) => {
          const a = prim.getAttribute(sem)!, values: number[] = []
          for (let i = 0; i < a.getCount(); i++) values.push(...a.getElement(i, el).slice(0, a.getElementSize()))
          return { sem, size: a.getElementSize(), values }
        })
        work.push({ prim, m, inv: m.clone().invert(), group: rule.group ? rule.group(node.getName()) : '', pos, extra, idx: Array.from(prim.getIndices()!.getArray()!, Number) })
      }
    }
    const before = work.reduce((s, w) => s + w.idx.length / 3, 0)
    const crease = Math.cos(((rule.crease ?? 40) * Math.PI) / 180)
    const minEdge = rule.minEdge ?? 0.22, tol = rule.tolerance ?? 0.0035
    const within = (list: SmoothRule['boxes'], x: number, y: number, z: number) => list.some((b) => x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3] && Math.abs(z) >= b[4] && Math.abs(z) <= b[5])
    const inBox = (x: number, y: number, z: number) => within(rule.boxes, x, y, z) && !within(rule.skip ?? [], x, y, z)
    for (let pass = 0; pass < (rule.passes ?? 3); pass++) {
      // Weld by position inside a group; a vertex is smooth when every face around it agrees with their mean.
      const ids = new Map<string, number>()
      const P: THREE.Vector3[] = [], sum: THREE.Vector3[] = [], faces: THREE.Vector3[][] = []
      const vid = work.map((w) => {
        const out = new Int32Array(w.pos.length / 3)
        for (let i = 0; i < out.length; i++) {
          const k = w.group + '|' + Math.round(w.pos[i * 3] * 500) + '|' + Math.round(w.pos[i * 3 + 1] * 500) + '|' + Math.round(w.pos[i * 3 + 2] * 500)
          let n = ids.get(k)
          if (n === undefined) { n = P.length; ids.set(k, n); P.push(new THREE.Vector3().fromArray(w.pos, i * 3)); sum.push(new THREE.Vector3()); faces.push([]) }
          out[i] = n
        }
        return out
      })
      const edges = new Map<string, number>()
      const a = new THREE.Vector3(), b = new THREE.Vector3()
      work.forEach((w, wi) => {
        for (let i = 0; i < w.idx.length; i += 3) {
          const t = [0, 1, 2].map((k) => vid[wi][w.idx[i + k]])
          if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue
          const n = a.copy(P[t[1]]).sub(P[t[0]]).cross(b.copy(P[t[2]]).sub(P[t[0]])).clone()
          const area = n.length()
          if (area < 1e-9) continue
          for (let k = 0; k < 3; k++) {
            sum[t[k]].add(n)
            faces[t[k]].push(n.clone().divideScalar(area))
            const [u, v] = [t[k], t[(k + 1) % 3]]
            const key = u < v ? u + '_' + v : v + '_' + u
            edges.set(key, (edges.get(key) ?? 0) + 1)
          }
        }
      })
      const normal = sum.map((s, i) => {
        if (s.lengthSq() < 1e-14) return null
        const n = s.clone().normalize()
        return faces[i].length && faces[i].every((f) => f.dot(n) > crease) ? n : null
      })
      // Which edges bend, and by how much.
      const bend = new Map<string, THREE.Vector3>()
      for (const [key, count] of edges) {
        if (count !== 2) continue
        const [u, v] = key.split('_').map(Number)
        const pu = P[u], pv = P[v], nu = normal[u], nv = normal[v]
        if (!nu || !nv) continue
        const L = pu.distanceTo(pv)
        if (L < minEdge || nu.dot(nv) < 0.5) continue
        const mx = (pu.x + pv.x) / 2, my = (pu.y + pv.y) / 2, mz = (pu.z + pv.z) / 2
        if (!inBox(mx, my, mz)) continue
        const d = pv.clone().sub(pu)
        const off = nu.clone().multiplyScalar(d.dot(nu)).sub(nv.clone().multiplyScalar(d.dot(nv))).multiplyScalar(-1 / 8)
        const s = off.length()
        if (s < tol || s > L * 0.14) continue
        bend.set(key, off)
      }
      if (!bend.size) break
      work.forEach((w, wi) => {
        const ids2 = vid[wi], next: number[] = [], mids = new Map<string, number>()
        const split = (i: number, j: number) => {
          const u = ids2[i], v = ids2[j]
          const key = u < v ? u + '_' + v : v + '_' + u
          const off = bend.get(key)
          if (!off) return -1
          const local = i < j ? i + ',' + j : j + ',' + i
          const hit = mids.get(local)
          if (hit !== undefined) return hit
          const n = w.pos.length / 3
          for (let k = 0; k < 3; k++) w.pos.push((w.pos[i * 3 + k] + w.pos[j * 3 + k]) / 2 + off.getComponent(k))
          for (const e of w.extra) {
            const mid: number[] = []
            for (let k = 0; k < e.size; k++) mid.push((e.values[i * e.size + k] + e.values[j * e.size + k]) / 2)
            if (e.sem === 'NORMAL') { const l = Math.hypot(...mid) || 1; for (let k = 0; k < 3; k++) mid[k] /= l }
            e.values.push(...mid)
          }
          mids.set(local, n)
          return n
        }
        for (let i = 0; i < w.idx.length; i += 3) {
          const [A, B, C] = [w.idx[i], w.idx[i + 1], w.idx[i + 2]]
          const ab = split(A, B), bc = split(B, C), ca = split(C, A)
          const n = (ab >= 0 ? 1 : 0) + (bc >= 0 ? 1 : 0) + (ca >= 0 ? 1 : 0)
          if (n === 0) next.push(A, B, C)
          else if (n === 3) next.push(A, ab, ca, ab, B, bc, ca, bc, C, ab, bc, ca)
          else if (n === 1) {
            if (ab >= 0) next.push(A, ab, C, ab, B, C)
            else if (bc >= 0) next.push(A, B, bc, A, bc, C)
            else next.push(A, B, ca, ca, B, C)
          } else if (ab < 0) next.push(C, ca, bc, ca, A, bc, A, B, bc)
          else if (bc < 0) next.push(A, ab, ca, ab, B, ca, B, C, ca)
          else next.push(B, bc, ab, bc, C, ab, C, A, ab)
        }
        w.idx = next
      })
    }
    const buffer = doc.getRoot().listBuffers()[0]
    const v = new THREE.Vector3()
    for (const w of work) {
      const count = w.pos.length / 3
      const out = new Float32Array(count * 3)
      for (let i = 0; i < count; i++) v.fromArray(w.pos, i * 3).applyMatrix4(w.inv).toArray(out, i * 3)
      w.prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(out).setBuffer(buffer))
      for (const e of w.extra) w.prim.setAttribute(e.sem, doc.createAccessor().setType(e.size === 2 ? 'VEC2' : e.size === 3 ? 'VEC3' : 'VEC4').setArray(Float32Array.from(e.values)).setBuffer(buffer))
      w.prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(count > 65535 ? Uint32Array.from(w.idx) : Uint16Array.from(w.idx)).setBuffer(buffer))
    }
    console.log(`rounded    ${Math.round(before).toLocaleString()} → ${Math.round(work.reduce((s, w) => s + w.idx.length / 3, 0)).toLocaleString()} triangles in ${work.length} primitives`)
  }
}

export const SMOOTH: Record<string, SmoothRule[]> = {
  a320: [{ boxes: [[0.01, 38, 1.2, 12.1, 0, 17.2]], group: (n) => n, skip: [[18.2, 21.4, 1.5, 2.3, 0.5, 2.2]], node: /^Cylinder\.(027|009|001|011|076)$/, crease: 36, tolerance: 0.0025, minEdge: 0.12 }],
  // SketchUp skins: each surface has a front (Material3) and a back (Material2) copy.
  a330: [{ boxes: [[0.01, 1.3, 1.2, 17.3, 0, 32.1], [1.3, 3.6, 1.2, 5.68, 0, 32.1], [1.3, 3.6, 6.44, 17.3, 0, 32.1], [3.6, 63.7, 1.2, 17.3, 0, 32.1]], group: (n) => n, skip: [[27.5, 30.2, 1.5, 2.2, 0.5, 2.2], [33, 36, 1.5, 2.6, 0, 2.2]], node: /^Material[23]$/, crease: 38, tolerance: 0.003 }],
}

export interface RelaxRule {
  boxes: [number, number, number, number, number, number][]
  node: RegExp
  material?: RegExp
  radius: number
  /** Neighbours that lean more than this (degrees) belong to another surface. */
  within: number
  group?: (node: string) => string
}
export const RELAX: Record<string, RelaxRule[]> = {
  a320: [{ boxes: [[0.1, 37.6, 1.6, 6.2, 0, 2.2]], node: /^Cylinder\.(027|009)$/, radius: 0.4, within: 22, group: (n) => n }],
  a330: [
    { boxes: [[0.2, 63.7, 1.2, 8.6, 0, 3.3]], node: /^Material[23]$/, radius: 0.55, within: 24, group: (n) => n },
    { boxes: [[22, 45, 2.5, 9, 3.3, 32.1], [50, 63.7, 6.5, 17.3, 0, 10]], node: /^Material[23]$/, radius: 0.3, within: 18, group: (n) => n },
  ],
}

/**
 * Evens out shading where long thin triangles make a round skin look creased: each vertex normal becomes
 * the area-weighted mean of the skin around it that faces nearly the same way. Positions do not change.
 */
export function relaxNormals(doc: Document, frame: THREE.Matrix4, rules: RelaxRule[]) {
  for (const rule of rules) {
    const cell = rule.radius
    const grids = new Map<string, Map<string, number[]>>()
    const inBox = (p: THREE.Vector3) => rule.boxes.some((b) => p.x >= b[0] && p.x <= b[1] && p.y >= b[2] && p.y <= b[3] && Math.abs(p.z) >= b[4] && Math.abs(p.z) <= b[5])
    const work: { prim: Primitive; m: THREE.Matrix4; group: string }[] = []
    const seen = new Set<Primitive>()
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), el: number[] = []
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh || !rule.node.test(node.getName())) continue
      const m = worldMatrix(node).premultiply(frame)
      const group = rule.group ? rule.group(node.getName()) : ''
      let grid = grids.get(group)
      if (!grid) grids.set(group, (grid = new Map()))
      for (const prim of mesh.listPrimitives()) {
        if (seen.has(prim) || prim.getMode() !== 4 || !prim.getIndices() || !prim.getAttribute('NORMAL')) continue
        if (rule.material && !rule.material.test(prim.getMaterial()?.getName() ?? '')) continue
        seen.add(prim)
        work.push({ prim, m, group })
        const pos = prim.getAttribute('POSITION')!, idx = prim.getIndices()!.getArray()!
        for (let i = 0; i < idx.length; i += 3) {
          a.fromArray(pos.getElement(idx[i], el)).applyMatrix4(m); b.fromArray(pos.getElement(idx[i + 1], el)).applyMatrix4(m); c.fromArray(pos.getElement(idx[i + 2], el)).applyMatrix4(m)
          n.copy(b).sub(a).cross(c.clone().sub(a))
          const area = n.length() / 2
          if (area < 1e-8) continue
          n.normalize()
          // Spread large triangles over several samples.
          const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
          const k = Math.min(12, Math.max(1, Math.ceil(longest / (cell * 0.5))))
          const count = k * k
          for (let u = 0; u < k; u++) for (let v = 0; v < k; v++) {
            let s = (u + 0.5) / k, t = (v + 0.5) / k
            if (s + t > 1) { s = 1 - s; t = 1 - t }
            const x = a.x + (b.x - a.x) * s + (c.x - a.x) * t, y = a.y + (b.y - a.y) * s + (c.y - a.y) * t, z = a.z + (b.z - a.z) * s + (c.z - a.z) * t
            const key = Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell)
            let list = grid.get(key)
            if (!list) grid.set(key, (list = []))
            list.push(x, y, z, n.x, n.y, n.z, area / count)
          }
        }
      }
    }
    const limit = Math.cos((rule.within * Math.PI) / 180), R2 = rule.radius ** 2
    let changed = 0
    const buffer = doc.getRoot().listBuffers()[0]
    for (const { prim, m, group } of work) {
      const grid = grids.get(group)!
      const pos = prim.getAttribute('POSITION')!, nrm = prim.getAttribute('NORMAL')!
      const toWorld = new THREE.Matrix3().getNormalMatrix(m), back = toWorld.clone().invert()
      const flip = m.determinant() < 0 ? -1 : 1
      const out = new Float32Array(pos.getCount() * 3)
      // Corners of needle-thin triangles: their own direction means nothing, so they take the skin's.
      const needle = new Uint8Array(pos.getCount())
      const idx = prim.getIndices()!.getArray()!
      for (let i = 0; i < idx.length; i += 3) {
        a.fromArray(pos.getElement(idx[i], el)).applyMatrix4(m); b.fromArray(pos.getElement(idx[i + 1], el)).applyMatrix4(m); c.fromArray(pos.getElement(idx[i + 2], el)).applyMatrix4(m)
        const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
        const height = n.copy(b).sub(a).cross(c.clone().sub(a)).length() / (longest || 1)
        if (longest > 0.22 && height < Math.min(0.02, longest * 0.04)) for (let k = 0; k < 3; k++) needle[idx[i + k]] = 1
      }
      for (let i = 0; i < pos.getCount(); i++) {
        a.fromArray(pos.getElement(i, el)).applyMatrix4(m)
        nrm.getElement(i, el)
        out.set([el[0], el[1], el[2]], i * 3)
        if (!inBox(a)) continue
        n.fromArray(el).applyMatrix3(toWorld).normalize()
        c.copy(n).multiplyScalar(0.0004)
        const cx = Math.floor(a.x / cell), cy = Math.floor(a.y / cell), cz = Math.floor(a.z / cell)
        for (let x = cx - 1; x <= cx + 1; x++) for (let y = cy - 1; y <= cy + 1; y++) for (let z = cz - 1; z <= cz + 1; z++) {
          const list = grid.get(x + ',' + y + ',' + z)
          if (!list) continue
          for (let k = 0; k < list.length; k += 7) {
            const d2 = (list[k] - a.x) ** 2 + (list[k + 1] - a.y) ** 2 + (list[k + 2] - a.z) ** 2
            if (d2 > R2) continue
            const dot = flip * (list[k + 3] * n.x + list[k + 4] * n.y + list[k + 5] * n.z)
            if (needle[i] ? dot < -0.2 : dot < limit) continue
            const w = flip * list[k + 6] * (1 - d2 / R2) ** 2
            c.x += list[k + 3] * w; c.y += list[k + 4] * w; c.z += list[k + 5] * w
          }
        }
        c.normalize().applyMatrix3(back).normalize().toArray(out, i * 3)
        changed++
      }
      prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(out).setBuffer(buffer))
    }
    console.log(`relaxed    ${changed.toLocaleString()} normals`)
  }
}
