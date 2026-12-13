/**
 * Source objects that a rebuilt shape replaces. A whole object goes when its bounding box lies
 * inside one of the boxes (aircraft frame: x0, x1, y0, y1, |z|0, |z|1) and its material matches.
 */
import type { Document, Node } from '@gltf-transform/core'
import * as THREE from 'three'
import { meshBox, worldMatrix } from './gltf.ts'

export interface StripRule { box: [number, number, number, number, number, number]; material?: RegExp; node?: RegExp }
export const STRIP: Record<string, StripRule[]> = {
  a320: [
    // CFM56 lip, barrel, fan, spinner, nozzle, centre body and the cowl seals; main wheels; flap-track fairings.
    { box: [0, 40, -1, 13, 0, 20], node: /^Cylinder\.(023|028|029|030|067|085|025|026|083|084|024|033|031|035)$/ },
    { box: [0, 40, -1, 13, 0, 20], node: /^Cylinder\.(082|086|087|088|089|091|092|093|094|095)$/ },
    { box: [0, 40, -1, 13, 0, 20], node: /^Cube(\.00[34])?$/ },
  ],
  a330: [
    // Engines and pylons (the wing skin and slats are larger than the box).
    { box: [21, 32.6, 0.4, 5.25, 7.9, 12.2] },
    // Flap-track fairings (three on the source, four on the aircraft).
    { box: [29.5, 38.1, 3.7, 5.7, 7.4, 16.4], material: /^(0131_Silver|0020_Red|material_0)$/ },
    // The lamp cluster behind the wing-root window (48,000 triangles), beacons that the details place, flat antenna blades,
    // red marks on the sharklet.
    { box: [22.85, 22.9, 4.05, 4.25, 3.8, 4.0], material: /^(Color_004|material_17|material_14|material_15|Color_005|material_0)$/ },
    { box: [23.2, 29.6, 1.7, 8.2, 0, 0.7], material: /^Color_A06$/ },
    { box: [8.9, 46.5, 7.6, 8.7, 0, 0.06], material: /^(material|material_0)$/ },
    { box: [14, 39, 1.4, 2.8, 0, 0.06], material: /^(material|material_0|0020_Red_2)$/ },
    { box: [42.4, 44.4, 7.1, 8.6, 29.2, 30.1], material: /^Color_A01$/ },
    // Main gear and its leg door; the dark bay panels under the wing stay.
    { box: [29.9, 33.6, -0.2, 4.4, 3.1, 6.6], material: /^(material_24|material_25|material_9|Color_009|Color_002|Color_006|Metal_Aluminum_Anodized_1|0131_Silver_1)$/ },
    { box: [30.2, 33.5, 1.4, 4.0, 5.7, 5.8] },
    // Nose gear, its lamps; the doors and the bay panel stay.
    { box: [4.9, 7.6, -0.2, 3.3, 0, 0.8], material: /^(material_24|Color_002|Color_006|Lisanne_Caulk|material_67|Translucent_Glass_Blue_1)$/ },
    { box: [6.3, 7.4, -0.2, 1.2, 0, 0.8] },
    { box: [6.6, 6.82, 1.8, 2.2, 0, 0.5] },
  ],
}
export function strippedNode(id: string, node: Node, frame: THREE.Matrix4) {
  const rules = STRIP[id]
  if (!rules || !node.getMesh()) return false
  const b = meshBox(node, frame)
  const z0 = b.min.z > 0 ? b.min.z : b.max.z < 0 ? -b.max.z : 0
  const z1 = Math.max(Math.abs(b.min.z), Math.abs(b.max.z))
  const names = node.getMesh()!.listPrimitives().map((p) => p.getMaterial()?.getName() ?? '')
  return rules.some(({ box, material, node: re }) =>
    b.min.x >= box[0] && b.max.x <= box[1] && b.min.y >= box[2] && b.max.y <= box[3] && z0 >= box[4] && z1 <= box[5] && (b.min.z > 0 || b.max.z < 0 || box[4] === 0) &&
    (!material || names.every((m) => material.test(m))) && (!re || re.test(node.getName())))
}
export function stripNodes(doc: Document, id: string, frame: THREE.Matrix4) {
  let n = 0
  for (const node of doc.getRoot().listNodes()) if (strippedNode(id, node, frame)) { node.setMesh(null); n++ }
  return n
}

/**
 * Mirrored source objects whose faces look inward (a mirroring matrix and reversed faces cancel twice).
 * A330: every skin of the right wing, which therefore showed its unpainted back.
 */
const INSIDE_OUT: Record<string, [number, number, number, number, number, number]> = { a330: [21, 43, 2.8, 7.3, -29.2, -2.5] }
export function turnInsideOut(doc: Document, id: string, frame: THREE.Matrix4) {
  const box = INSIDE_OUT[id]
  let n = 0
  if (box) for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh || worldMatrix(node).premultiply(frame).determinant() > 0) continue
    const b = meshBox(node, frame)
    if (b.min.x < box[0] || b.max.x > box[1] || b.min.y < box[2] || b.max.y > box[3] || b.min.z < box[4] || b.max.z > box[5]) continue
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices()
      if (prim.getMode() !== 4 || !idx) continue
      const a = idx.getArray()!.slice()
      for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]]
      prim.setIndices(idx.clone().setArray(a))
      const normal = prim.getAttribute('NORMAL')
      if (normal) prim.setAttribute('NORMAL', normal.clone().setArray(Float32Array.from(normal.getArray()!, (v) => -v)).setNormalized(false))
      n++
    }
  }
  return n
}
