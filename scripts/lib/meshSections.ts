import type { Primitive } from '@gltf-transform/core'
import * as THREE from 'three'

/** Move positions along the aircraft longitudinal axis and transform surface normals and tangents with them. */
export function displaceAxially(
  prim: Primitive,
  world: THREE.Matrix4,
  displacement: (position: THREE.Vector3) => number,
  variesAcrossSection: boolean,
) {
  const pos = prim.getAttribute('POSITION')!,
    normal = prim.getAttribute('NORMAL'),
    tangent = prim.getAttribute('TANGENT')
  const pp = pos.clone().setArray(new Float32Array(pos.getCount() * 3))
  const nn = normal?.clone().setArray(new Float32Array(pos.getCount() * 3))
  const tt = tangent?.clone().setArray(new Float32Array(pos.getCount() * 4))
  const inverse = world.clone().invert(),
    linear = new THREE.Matrix3().setFromMatrix4(world),
    toLocal = linear.clone().invert()
  const normalToWorld = toLocal.clone().transpose(),
    normalToLocal = linear.clone().transpose()
  const at = new THREE.Vector3(),
    sample = new THREE.Vector3(),
    work = new THREE.Vector3(),
    el: number[] = []
  const slope = (axis: 'x' | 'y' | 'z') => {
    sample.copy(at)
    sample[axis] += 0.002
    const hi = displacement(sample)
    sample[axis] -= 0.004
    return (hi - displacement(sample)) / 0.004
  }
  for (let i = 0; i < pos.getCount(); i++) {
    at.fromArray(pos.getElement(i, el)).applyMatrix4(world)
    const dx = displacement(at),
      sx = 1 + slope('x'),
      sy = variesAcrossSection ? slope('y') : 0,
      sz = variesAcrossSection ? slope('z') : 0
    work.copy(at)
    work.x += dx
    pp.setElement(i, work.applyMatrix4(inverse).toArray())
    if (normal && nn) {
      work.fromArray(normal.getElement(i, el)).applyMatrix3(normalToWorld)
      work.x /= sx
      work.y -= sy * work.x
      work.z -= sz * work.x
      nn.setElement(i, work.applyMatrix3(normalToLocal).normalize().toArray())
    }
    if (tangent && tt) {
      work.fromArray(tangent.getElement(i, el)).applyMatrix3(linear)
      work.x = sx * work.x + sy * work.y + sz * work.z
      tt.setElement(i, [...work.applyMatrix3(toLocal).normalize().toArray(), el[3]])
    }
  }
  prim.setAttribute('POSITION', pp)
  if (nn) prim.setAttribute('NORMAL', nn)
  if (tt) prim.setAttribute('TANGENT', tt)
}

/** Return the connected skin island of each vertex, including coincident vertices across UV seams. */
export function connectedBounds(indices: ArrayLike<number>, positions: THREE.Vector3[]) {
  const parent: number[] = []
  const coincident = new Map<string, number>()
  for (const [index, p] of positions.entries()) {
    const key = [p.x, p.y, p.z].map((x) => Math.round(x * 450)).join('/')
    parent[index] = coincident.get(key) ?? index
    coincident.set(key, parent[index])
  }
  function root(i: number) {
    while (i !== parent[i]) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = root(indices[i])
    parent[root(indices[i + 1])] = a
    parent[root(indices[i + 2])] = a
  }
  const spans = new Map<number, THREE.Box3>()
  for (let i = 0; i < indices.length; i++) {
    const vertex = indices[i]
    const id = root(vertex)
    if (!spans.has(id)) spans.set(id, new THREE.Box3())
    spans.get(id)!.expandByPoint(positions[vertex])
  }
  return (vertex: number) => spans.get(root(vertex))!
}
