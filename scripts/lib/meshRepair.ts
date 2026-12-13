/**
 * Repairs for sources exported as "triangle soup" with flipped faces (the 787): pieces of one surface
 * are joined, and neighbouring triangles get the same winding, so smooth normals no longer break up.
 */
import type { Document, Node, Primitive } from '@gltf-transform/core'
import * as THREE from 'three'
import { worldMatrix } from './gltf.ts'

/** Joins primitives of one material below each matching node into the first mesh that has it. Names stay. */
export function mergePieces(doc: Document, match: RegExp) {
  const root = doc.getRoot()
  let joined = 0
  for (const parent of root.listNodes().filter((n) => match.test(n.getName()))) {
    const kept = new Map<unknown, { node: Node; prim: Primitive; pos: number[]; idx: number[] }>()
    const visit = (node: Node) => {
      for (const prim of [...(node.getMesh()?.listPrimitives() ?? [])]) {
        if (prim.getMode() !== 4 || !prim.getIndices()) continue
        const key = prim.getMaterial()
        let k = kept.get(key)
        const first = !k
        if (!k) kept.set(key, (k = { node, prim, pos: [], idx: [] }))
        const m = worldMatrix(k.node).invert().multiply(worldMatrix(node))
        const base = k.pos.length / 3, pos = prim.getAttribute('POSITION')!, v = new THREE.Vector3(), el: number[] = []
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, el)
          v.fromArray(el).applyMatrix4(m)
          k.pos.push(v.x, v.y, v.z)
        }
        for (const i of prim.getIndices()!.getArray()!) k.idx.push(base + i)
        if (!first) {
          prim.dispose()
          joined++
        }
      }
      if (node.getMesh() && !node.getMesh()!.listPrimitives().length) node.setMesh(null)
      for (const c of node.listChildren()) visit(c)
    }
    visit(parent)
    for (const k of kept.values()) {
      for (const sem of k.prim.listSemantics()) k.prim.setAttribute(sem, null)
      const buffer = root.listBuffers()[0]
      k.prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(Float32Array.from(k.pos)).setBuffer(buffer))
      k.prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(k.idx)).setBuffer(buffer))
    }
  }
  return joined
}

/** Same winding for all triangles of a connected surface, facing out of closed bodies. Returns the number turned. */
export function orientFaces(g: THREE.BufferGeometry) {
  const idx = g.index!.array as Uint32Array, pos = g.getAttribute('position')
  const tris = idx.length / 3
  const edges = new Map<number, number[]>()
  const n = pos.count
  const key = (a: number, b: number) => (a < b ? a * n + b : b * n + a)
  for (let t = 0; t < tris; t++) for (let k = 0; k < 3; k++) {
    const e = key(idx[t * 3 + k], idx[t * 3 + ((k + 1) % 3)])
    const list = edges.get(e)
    if (list) list.push(t)
    else edges.set(e, [t])
  }
  const state = new Int8Array(tris)
  let turned = 0
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const directed = (t: number, p: number, q: number) => {
    for (let k = 0; k < 3; k++) if (idx[t * 3 + k] === p && idx[t * 3 + ((k + 1) % 3)] === q) return true
    return false
  }
  const flip = (t: number) => {
    const x = idx[t * 3 + 1]
    idx[t * 3 + 1] = idx[t * 3 + 2]
    idx[t * 3 + 2] = x
    turned++
  }
  for (let s = 0; s < tris; s++) {
    if (state[s]) continue
    state[s] = 1
    const part = [s]
    for (let i = 0; i < part.length; i++) {
      const t = part[i]
      for (let k = 0; k < 3; k++) {
        const p = idx[t * 3 + k], q = idx[t * 3 + ((k + 1) % 3)]
        const list = edges.get(key(p, q))!
        if (list.length !== 2) continue
        const o = list[0] === t ? list[1] : list[0]
        if (state[o]) continue
        state[o] = 1
        if (directed(o, p, q)) flip(o)
        part.push(o)
      }
    }
    // Outward: the signed volume about the part's own centre.
    const mid = new THREE.Vector3()
    for (const t of part) mid.add(a.fromBufferAttribute(pos, idx[t * 3]))
    mid.divideScalar(part.length)
    let volume = 0
    for (const t of part) {
      a.fromBufferAttribute(pos, idx[t * 3]).sub(mid)
      b.fromBufferAttribute(pos, idx[t * 3 + 1]).sub(mid)
      c.fromBufferAttribute(pos, idx[t * 3 + 2]).sub(mid)
      volume += a.dot(b.cross(c))
    }
    if (volume < 0) for (const t of part) flip(t)
  }
  g.index!.needsUpdate = true
  return turned
}

/**
 * Rounds off a coarse curved skin: long edges inside a box (aircraft frame) are split and the new
 * points lifted onto the curve given by the vertex normals. Open borders and creases stay where they are.
 */
export function refineCurved(g: THREE.BufferGeometry, toFrame: THREE.Matrix4, box: THREE.Box3, maxEdge: number, rounds: number, smooth = 0) {
  let pos = Array.from(g.getAttribute('position').array as Float32Array), idx = Array.from(g.index!.array as Uint32Array)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3()
  const at = (i: number, v: THREE.Vector3) => v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])
  for (let round = 0; round < rounds; round++) {
    const count = pos.length / 3, tris = idx.length / 3
    const face: THREE.Vector3[] = [], normal = Array.from({ length: count }, () => new THREE.Vector3())
    const edges = new Map<number, number[]>()
    const key = (p: number, q: number) => (p < q ? p * count + q : q * count + p)
    for (let t = 0; t < tris; t++) {
      const [i, j, k] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
      at(i, a); at(j, b); at(k, c)
      const n = e1.copy(b).sub(a).cross(e2.copy(c).sub(a)).clone()
      for (const v of [i, j, k]) normal[v].add(n)
      face.push(n.clone().normalize())
      for (const [p, q] of [[i, j], [j, k], [k, i]]) {
        const list = edges.get(key(p, q))
        if (list) list.push(t)
        else edges.set(key(p, q), [t])
      }
    }
    for (const n of normal) n.normalize()
    const mid = new Map<number, number>()
    for (const [k, list] of edges) {
      if (list.length !== 2 || face[list[0]].dot(face[list[1]]) < 0.8) continue
      const p = Math.floor(k / count), q = k % count
      at(p, a); at(q, b)
      const la = a.clone().applyMatrix4(toFrame), lb = b.clone().applyMatrix4(toFrame)
      if (la.distanceTo(lb) < maxEdge || !box.containsPoint(la) || !box.containsPoint(lb)) continue
      const m = a.clone().add(b).multiplyScalar(0.5)
      if (normal[p].dot(normal[q]) > 0.7) {
        const lift = normal[p].clone().multiplyScalar(-m.clone().sub(a).dot(normal[p])).addScaledVector(normal[q], -m.clone().sub(b).dot(normal[q]))
        m.addScaledVector(lift, 0.25)
      }
      mid.set(k, pos.length / 3)
      pos.push(m.x, m.y, m.z)
    }
    if (!mid.size) break
    const out: number[] = []
    for (let t = 0; t < tris; t++) {
      const v = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
      const m = v.map((p, n) => mid.get(key(p, v[(n + 1) % 3])))
      const cuts = m.filter((x) => x !== undefined).length
      if (!cuts) out.push(...v)
      else if (cuts === 3) out.push(v[0], m[0]!, m[2]!, m[0]!, v[1], m[1]!, m[2]!, m[1]!, v[2], m[0]!, m[1]!, m[2]!)
      else if (cuts === 1) {
        const n = m.findIndex((x) => x !== undefined)
        out.push(v[n], m[n]!, v[(n + 2) % 3], m[n]!, v[(n + 1) % 3], v[(n + 2) % 3])
      } else {
        const n = m.findIndex((x) => x === undefined) // the uncut edge runs from v[n] to v[n+1]
        const p = v[n], q = v[(n + 1) % 3], r = v[(n + 2) % 3], mq = m[(n + 1) % 3]!, mr = m[(n + 2) % 3]!
        out.push(p, q, mq, p, mq, mr, mr, mq, r)
      }
    }
    idx = out
  }
  // Taubin smoothing: takes the kinks out of straight-segment outlines without shrinking the body.
  if (smooth) {
    const count = pos.length / 3, tris = idx.length / 3
    const key = (p: number, q: number) => (p < q ? p * count + q : q * count + p)
    const face: THREE.Vector3[] = [], edges = new Map<number, number[]>()
    for (let t = 0; t < tris; t++) {
      const [i, j, k] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
      at(i, a); at(j, b); at(k, c)
      face.push(e1.copy(b).sub(a).cross(e2.copy(c).sub(a)).clone().normalize())
      for (const [p, q] of [[i, j], [j, k], [k, i]]) edges.set(key(p, q), [...(edges.get(key(p, q)) ?? []), t])
    }
    const near: number[][] = Array.from({ length: count }, () => [])
    const fixed = new Uint8Array(count)
    for (const [k, list] of edges) {
      const p = Math.floor(k / count), q = k % count
      near[p].push(q)
      near[q].push(p)
      if (list.length !== 2 || face[list[0]].dot(face[list[1]]) < 0.85) fixed[p] = fixed[q] = 1
    }
    for (let i = 0; i < count; i++) if (!box.containsPoint(at(i, a).clone().applyMatrix4(toFrame))) fixed[i] = 1
    for (let pass = 0; pass < smooth * 2; pass++) {
      const k = pass % 2 ? -0.53 : 0.5
      const nextPos = pos.slice()
      for (let i = 0; i < count; i++) {
        if (fixed[i] || near[i].length < 3) continue
        for (let d = 0; d < 3; d++) {
          let m = 0
          for (const n of near[i]) m += pos[n * 3 + d]
          nextPos[i * 3 + d] += k * (m / near[i].length - pos[i * 3 + d])
        }
      }
      pos = nextPos
    }
  }
  const next = new THREE.BufferGeometry()
  next.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  next.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1))
  return next
}

/**
 * Closes hairline cracks: border points closer than `gap` (local units) that are not neighbours on their own
 * border are joined, so a skin made of separate panels becomes one surface again.
 */
export function closeCracks(g: THREE.BufferGeometry, gap: number, clear: THREE.Vector3[] = [], margin = 0.06) {
  const pos = Float32Array.from(g.getAttribute('position').array as Float32Array), idx = Array.from(g.index!.array as Uint32Array)
  const n = pos.length / 3
  const key = (p: number, q: number) => (p < q ? p * n + q : q * n + p)
  const edges = new Map<number, number>()
  for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) edges.set(key(idx[i + k], idx[i + ((k + 1) % 3)]), (edges.get(key(idx[i + k], idx[i + ((k + 1) % 3)])) ?? 0) + 1)
  const near = new Map<number, Set<number>>()
  for (const [k, c] of edges) if (c === 1) {
    const p = Math.floor(k / n), q = k % n
    near.set(p, (near.get(p) ?? new Set()).add(q))
    near.set(q, (near.get(q) ?? new Set()).add(p))
  }
  // Points near `clear` (window panes) keep their place.
  const busy = new Set<string>()
  for (const p of clear) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) busy.add([Math.floor(p.x / margin) + a, Math.floor(p.y / margin) + b, Math.floor(p.z / margin) + c].join(','))
  for (const i of [...near.keys()]) if (busy.has([0, 1, 2].map((d) => Math.floor(pos[i * 3 + d] / margin)).join(','))) near.delete(i)
  const cell = new Map<string, number[]>()
  const at = (i: number) => [0, 1, 2].map((d) => Math.floor(pos[i * 3 + d] / gap))
  for (const i of near.keys()) {
    const k = at(i).join(',')
    cell.set(k, [...(cell.get(k) ?? []), i])
  }
  const parent = Int32Array.from({ length: n }, (_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  let joined = 0
  for (const i of near.keys()) {
    const [x, y, z] = at(i)
    const own = new Set([i])
    for (let ring = 0; ring < 3; ring++) for (const v of [...own]) for (const w of near.get(v) ?? []) own.add(w)
    let best = -1, bestD = gap
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of cell.get([x + a, y + b, z + c].join(',')) ?? []) {
      if (own.has(j)) continue
      const d = Math.hypot(pos[i * 3] - pos[j * 3], pos[i * 3 + 1] - pos[j * 3 + 1], pos[i * 3 + 2] - pos[j * 3 + 2])
      if (d < bestD) (bestD = d), (best = j)
    }
    if (best < 0) continue
    const a = find(i), b = find(best)
    if (a === b) continue
    parent[b] = a
    for (let d = 0; d < 3; d++) pos[a * 3 + d] = (pos[a * 3 + d] + pos[b * 3 + d]) / 2
    joined++
  }
  // Second pass: the two sides of a thin slit that share an end point. They are neighbours of neighbours on one
  // border, so the first pass leaves them alone; left open, each side is simplified on its own and a fold shows.
  for (const i of near.keys()) {
    const [x, y, z] = at(i)
    const p = find(i)
    const beside = new Set([...near.get(i)!].map(find))
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (const j of cell.get([x + a, y + b, z + c].join(',')) ?? []) {
      const q = find(j)
      if (q === find(i) || beside.has(q)) continue
      if (![...near.get(j)!].some((w) => beside.has(find(w)))) continue
      if (Math.hypot(pos[p * 3] - pos[q * 3], pos[p * 3 + 1] - pos[q * 3 + 1], pos[p * 3 + 2] - pos[q * 3 + 2]) > gap * 0.4) continue
      parent[q] = find(i)
      joined++
    }
  }
  const out: number[] = []
  for (let i = 0; i < idx.length; i += 3) {
    const t = [find(idx[i]), find(idx[i + 1]), find(idx[i + 2])]
    if (t[0] !== t[1] && t[1] !== t[2] && t[2] !== t[0]) out.push(...t)
  }
  const next = new THREE.BufferGeometry()
  next.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  next.setIndex(new THREE.BufferAttribute(Uint32Array.from(out), 1))
  return { geometry: next, joined }
}

/** Removes the triangles of one primitive whose centres lie in a box (aircraft frame). Returns the number removed. */
export function dropInBox(doc: Document, prim: Primitive, toFrame: THREE.Matrix4, box: THREE.Box3) {
  const idx = prim.getIndices()!.getArray()!, pos = prim.getAttribute('POSITION')!, el: number[] = []
  const keep: number[] = []
  const c = new THREE.Vector3(), v = new THREE.Vector3()
  for (let i = 0; i < idx.length; i += 3) {
    c.set(0, 0, 0)
    for (let k = 0; k < 3; k++) c.add(v.fromArray(pos.getElement(idx[i + k], el)))
    if (!box.containsPoint(c.multiplyScalar(1 / 3).applyMatrix4(toFrame))) keep.push(idx[i], idx[i + 1], idx[i + 2])
  }
  const gone = (idx.length - keep.length) / 3
  if (gone) prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(Uint32Array.from(keep)).setBuffer(doc.getRoot().listBuffers()[0]))
  return gone
}
