import type { Document } from '@gltf-transform/core'
import { Matrix3, Matrix4, Vector3 } from 'three'
import { meshBox, worldMatrix } from './gltf.ts'

// Aircraft-frame metres. The inner wing, pylons and tail remain at their surveyed
// stations. The target tip stations come from AC330 p.65, AC787 p.21 and AC777 Rev G p.18
// (64.80 m: the 777 source's outer wing is about 1 % long, its raked-tip kinks too, so it is
// registered from just outboard of the nacelles and tailplane, keeping the printed tip stations in x).
export const wingSpanFits: Record<string, { fixed: number; original: number; target: number }> = {
  a330: { fixed: 17, original: 30.073, target: 32 },
  b787: { fixed: 17, original: 30.599, target: 30.06 },
  b777: { fixed: 12, original: 32.7265, target: 32.4 },
}

export function fitWingStation(z: number, fit: typeof wingSpanFits[string], inverse = false) {
  const station = Math.abs(z)
  if (station <= fit.fixed) return z
  const ratio = (fit.target - fit.fixed) / (fit.original - fit.fixed)
  return Math.sign(z) * (fit.fixed + (station - fit.fixed) * (inverse ? 1 / ratio : ratio))
}

/** Register the original model and its merged details before quantization.
 * Work in aircraft coordinates even when multiple nodes instance a source mesh. */
export function registerWingSpan(doc: Document, frame: Matrix4, fit: typeof wingSpanFits[string]) {
  const vector = new Vector3()
  const value: number[] = []
  const slope = (fit.target - fit.fixed) / (fit.original - fit.fixed)
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const bounds = meshBox(node, frame)
    if (bounds.min.z >= -fit.fixed && bounds.max.z <= fit.fixed) continue
    const parent = node.getParentNode()
    const jointWindow = fit === wingSpanFits.a330 && /^light-(nav|strobe)-(left|right)$/.test(node.getName())
    if (parent?.getName() === 'walkaround-details' && bounds.max.z - bounds.min.z < 0.6 && !jointWindow) {
      // A lens or wick moves with its attachment. Keep its diameter and length.
      const station = (bounds.min.z + bounds.max.z) / 2
      const parentToFrame = worldMatrix(parent).premultiply(frame)
      vector.set(0, 0, fitWingStation(station, fit) - station)
        .applyMatrix3(new Matrix3().setFromMatrix4(parentToFrame).invert())
        .add(new Vector3(...node.getTranslation()))
      node.setTranslation([vector.x, vector.y, vector.z])
      continue
    }
    const world = worldMatrix(node).premultiply(frame)
    const local = world.clone().invert()
    const normalToWorld = new Matrix3().getNormalMatrix(world)
    const normalToLocal = normalToWorld.clone().invert()
    const linearToWorld = new Matrix3().setFromMatrix4(world)
    const linearToLocal = linearToWorld.clone().invert()
    const copy = mesh.clone()
    node.setMesh(copy)
    for (const original of mesh.listPrimitives()) {
      const position = original.getAttribute('POSITION')!
      const normal = original.getAttribute('NORMAL'), tangent = original.getAttribute('TANGENT')
      const updated = original.clone()
      const p = position.clone().setArray(new Float32Array(position.getCount() * 3))
      const n = normal?.clone().setArray(new Float32Array(normal.getCount() * 3))
      const t = tangent?.clone().setArray(new Float32Array(tangent.getCount() * 4))
      updated.setAttribute('POSITION', p)
      if (n) updated.setAttribute('NORMAL', n)
      if (t) updated.setAttribute('TANGENT', t)
      for (let i = 0; i < position.getCount(); i++) {
        position.getElement(i, value)
        vector.fromArray(value).applyMatrix4(world)
        const outboard = Math.abs(vector.z) > fit.fixed
        if (outboard) {
          vector.z = fitWingStation(vector.z, fit)
          vector.applyMatrix4(local).toArray(value)
        }
        p.setElement(i, value)
        if (n && normal) {
          normal.getElement(i, value)
          if (outboard) {
            vector.fromArray(value).applyMatrix3(normalToWorld)
            vector.z /= slope
            vector.applyMatrix3(normalToLocal).normalize().toArray(value)
          }
          n.setElement(i, value)
        }
        if (t && tangent) {
          tangent.getElement(i, value)
          if (outboard) {
            vector.fromArray(value).applyMatrix3(linearToWorld)
            vector.z *= slope
            vector.applyMatrix3(linearToLocal).normalize().toArray(value)
          }
          t.setElement(i, value)
        }
      }
      copy.removePrimitive(original).addPrimitive(updated)
    }
  }
}
