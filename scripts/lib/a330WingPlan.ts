import type { Document } from '@gltf-transform/core'
import { Matrix3, Matrix4, Vector3 } from 'three'
import { meshBox, worldMatrix } from './gltf.ts'
import { displaceAxially } from './meshSections.ts'
import { splitOnPlanes } from './finish.ts'

// Span, delivered skin LE/TE before chord registration, Airbus LE/TE (metres).
// AC A330, Dec 2025, A330-900 2-2-0 p.66. Calibrate the nose and
// centreline to the 63.66 m length and 64.00 m span. At a pylon or
// flap-track fairing use the continuous wing edge on either side of it.
export const wingPlan = [
  [2.82, 21.55, 34.30, 21.55, 34.30],
  [3.10, 21.664, 34.303, 22.337, 33.335],
  [3.67, 22.494, 34.303, 22.996, 33.398],
  [5.34, 23.835, 34.335, 24.051, 33.582],
  [7.00, 25.075, 34.389, 25.099, 33.765],
  [8.47, 26.174, 34.436, 26.027, 33.926],
  [9.27, 26.757, 34.508, 26.532, 34.172],
  [11.00, 27.957, 34.930, 27.624, 34.747],
  [13.97, 30.015, 36.103, 29.498, 35.738],
  [17.00, 32.111, 37.245, 31.410, 36.861],
  [20.00, 33.927, 38.333, 33.303, 37.977],
  [24.00, 36.340, 39.750, 35.827, 39.469],
  [28.60, 39.113, 41.440, 38.729, 41.361],
  [29.40, 39.595, 41.734, 39.366, 41.763],
  [30.00, 39.957, 41.955, 40.010, 42.129],
  [30.50, 40.359, 42.179, 40.635, 42.477],
  [31.00, 40.995, 42.585, 41.392, 42.835],
  [31.50, 41.925, 43.188, 42.249, 43.260],
  [31.90, 43.202, 44.034, 43.011, 43.661],
  [31.99, 43.877, 44.456, 43.360, 43.732],
] as const

// Front elevation on p.65. The inner section uses the exposed upper wing
// above the nacelle and gear. Outboard of station 17 both contours are
// visible, so retain the measured depth as the sharklet turns upwards.
// Span, old upper skin, Airbus upper skin, ratio of projected depths.
export const wingHeights = [
  [2.82, 4.65, 4.65, 1], [3.1, 4.653, 4.674, 1],
  [3.67, 4.711, 4.671, 1], [5.34, 4.884, 4.800, 1],
  [9.27, 5.291, 5.104, 1], [11, 5.466, 5.238, 1],
  [13.97, 5.744, 5.467, 1], [17, 6.025, 5.701, 0.975],
  [20, 6.273, 5.933, 0.853], [24, 6.573, 6.242, 0.794],
  [27, 6.772, 6.474, 0.848], [28.6, 6.878, 6.597, 0.894],
  [29.4, 6.932, 6.659, 0.889], [30, 6.971, 6.704, 0.812],
  [30.5, 7.077, 6.769, 0.692], [31, 7.313, 6.929, 0.649],
  [31.5, 7.755, 7.230, 0.468], [31.9, 8.535, 7.642, 0.331],
  [31.99, 8.702, 7.732, 0.363],
] as const

const clamp = (v: number) => Math.max(0, Math.min(1, v))
export function a330WingLift(x: number, y: number, z: number) {
  const station = Math.abs(z)
  if (station <= 2.82 || x < 18 || x > 49) return 0
  let i = 1
  while (i < wingHeights.length - 1 && station > wingHeights[i][0]) i++
  const a = wingHeights[i - 1], b = wingHeights[i]
  const t = clamp((station - a[0]) / (b[0] - a[0]))
  const upper = a[1] + t * (b[1] - a[1]), target = a[2] + t * (b[2] - a[2])
  const ratio = a[3] + t * (b[3] - a[3])
  // Taper into the attachment above the pylon, leaving the engine ground datum fixed.
  const extent = clamp((y - 2.98) / 0.38) * clamp((x - (19.5 + 0.6 * station)) / 1.5)
  return extent * (target - upper + (ratio - 1) * (y - upper))
}

export function a330WingShift({ x, z }: Pick<Vector3, 'x' | 'z'>) {
  const station = Math.abs(z)
  if (station <= wingPlan[0][0] || x < 18 || x > 49) return 0
  let i = 1
  while (i < wingPlan.length - 1 && station > wingPlan[i][0]) i++
  const a = wingPlan[i - 1], b = wingPlan[i]
  const t = clamp((station - a[0]) / (b[0] - a[0]))
  const at = (k: 1 | 2 | 3 | 4) => a[k] + t * (b[k] - a[k])
  const leading = at(1), trailing = at(2)
  const fraction = clamp((x - leading) / (trailing - leading))
  // Blend into the fixed pylon forward of the wing. The ends of the actual
  // flap fairings and dischargers travel with their trailing-edge mounts.
  const extent = clamp((x - leading + 1.4) / 1.25) * clamp((trailing + 3.4 - x) / 1.2)
  return extent * ((1 - fraction) * (at(3) - leading) + fraction * (at(4) - trailing))
}

/** Applied once to the span-registered source, including the surface joints. */
export function registerA330WingPlan(doc: Document, frame: Matrix4) {
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    if (/^fit-(?:main-gear|nose-gear|engine-[12](?:$|-))/.test(node.getName())) continue
    const box = meshBox(node, frame)
    if (box.max.x < 18 || box.min.x > 49 || box.max.y < 3.4 ||
      Math.max(-box.min.z, box.max.z) <= wingPlan[0][0]) continue
    const world = worldMatrix(node).premultiply(frame)
    const center = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 }
    const fitting = node.getParentNode()?.getName() === 'walkaround-details' && !/^light-(nav|strobe)-(left|right)$/.test(node.getName()) &&
      box.max.z - box.min.z < 0.65 && box.max.x - box.min.x < 2.0
    const copy = mesh.clone()
    node.setMesh(copy)
    for (const prim of mesh.listPrimitives()) {
      const updated = prim.clone()
      const rigidShift = a330WingShift(center)
      // The original skin has individual triangles spanning the sharklet
      // transition. Give those faces vertices at the actual change in sweep.
      const planes = [3.10, 28.60, 29.40, 31.50].flatMap(station => [station, -station])
        .filter(z => box.min.z < z && box.max.z > z).map(z => (at: Vector3) => at.z - z)
      if (!fitting && planes.length && updated.getIndices()) splitOnPlanes(doc, updated, world, planes)
      displaceAxially(updated, world, fitting ? () => rigidShift : at =>
        a330WingShift(at) * clamp((at.y - 2.98) / 0.38), !fitting)
      const vertical = new Matrix4().set(0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1).multiply(world)
      const rigidLift = a330WingLift(center.x + rigidShift, center.y, center.z)
      displaceAxially(updated, vertical, fitting ? () => rigidLift : at =>
        a330WingLift(at.y, at.x, at.z), !fitting)
      copy.removePrimitive(prim).addPrimitive(updated)
    }
  }
  seatTipWindows(doc, frame)
}

/** Register the photo to the final forward-facing skin. Long triangles in the
 * source cross the change in sweep, so fitting only before deformation can bury
 * one optic inside an otherwise correctly dimensioned wing. */
function seatTipWindows(doc: Document, frame: Matrix4) {
  const nodes = doc.getRoot().listNodes()
  for (const sign of [1, -1]) {
    const side = sign > 0 ? 'left' : 'right'
    const lights = nodes.filter(n => n.getName() === 'light-nav-' + side || n.getName() === 'light-strobe-' + side)
    if (!lights.length) continue
    const triangles: Vector3[][] = []
    const el: number[] = []
    for (const node of nodes) {
      const mesh = node.getMesh()
      if (!mesh || node.getParentNode()?.getName() === 'walkaround-details') continue
      const box = meshBox(node, frame)
      if (Math.max(sign * box.min.z, sign * box.max.z) < 30 ||
        Math.min(sign * box.min.z, sign * box.max.z) > 30.6 || box.min.x > 44 || box.max.x < 39) continue
      const world = worldMatrix(node).premultiply(frame)
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION')!, ind = prim.getIndices()
        const vertices = Array.from({ length: pos.getCount() }, (_, i) =>
          new Vector3().fromArray(pos.getElement(i, el)).applyMatrix4(world))
        for (let i = 0; i < (ind?.getCount() ?? vertices.length); i += 3) {
          const tri = [0, 1, 2].map(k => vertices[ind ? ind.getScalar(i + k) : i + k])
          if (tri.some(v => sign * v.z >= 30) && tri.some(v => sign * v.z <= 30.6)) triangles.push(tri)
        }
      }
    }
    type Segment = { a: Vector3; b: Vector3; normal: Vector3 }
    const slices = new Map<number, Segment[]>()
    for (const node of lights) {
      const world = worldMatrix(node).premultiply(frame), inverse = world.clone().invert()
      const normalToLocal = new Matrix3().setFromMatrix4(world).transpose()
      for (const prim of node.getMesh()!.listPrimitives()) {
        // The untextured starboard material loses unused UVs during pruning.
        // Reuse the port aperture's unobscured silhouette and sample the actual
        // starboard skin. Its two schematic materials remain side-specific.
        const template = sign > 0 ? node : nodes.find(n => n.getName() === node.getName().replace('-right', '-left'))!
        const original = template.getMesh()!.listPrimitives()[0]
        const input = original.getAttribute('POSITION')!, uv = original.getAttribute('TEXCOORD_0')!
        const originalNormals = original.getAttribute('NORMAL')!
        const pos = input.clone().setArray(input.getArray()!.slice())
        const normals = originalNormals.clone().setArray(originalNormals.getArray()!.slice())
        const templateWorld = worldMatrix(template).premultiply(frame)
        if (sign < 0) {
          const originalIndex = original.getIndices()!
          const index = originalIndex.clone().setArray(originalIndex.getArray()!.slice())
          for (let j = 0; j < index.getCount(); j += 3) {
            const b = index.getScalar(j + 1)
            index.setScalar(j + 1, index.getScalar(j + 2)); index.setScalar(j + 2, b)
          }
          prim.setIndices(index)
        }
        for (let i = 0; i < pos.getCount(); i++) {
          const at = new Vector3().fromArray(input.getElement(i, el)).applyMatrix4(templateWorld)
          at.z = sign * Math.abs(at.z)
          const z = Math.round(at.z * 100000) / 100000
          let slice = slices.get(z)
          if (!slice) {
            slice = []
            for (const tri of triangles) {
              const points: Vector3[] = []
              for (let k = 0; k < 3; k++) {
                const a = tri[k], b = tri[(k + 1) % 3]
                if ((a.z < z) !== (b.z < z)) points.push(a.clone().lerp(b, (z - a.z) / (b.z - a.z)))
              }
              if (points.length === 2) {
                const normal = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0])).normalize()
                if (normal.x > 0) normal.negate()
                slice.push({ a: points[0], b: points[1], normal })
              }
            }
            slices.set(z, slice)
          }
          if (!slice.length) throw new Error('Missing A330 window skin at span ' + z)
          let low = Infinity, high = -Infinity
          for (const segment of slice) for (const v of [segment.a, segment.b]) {
            low = Math.min(low, v.y); high = Math.max(high, v.y)
          }
          const y = (low + high) * .5 + (.56 - uv.getElement(i, el)[1]) * .285
          at.y = Math.max(low + .003, Math.min(high - .003, y))
          let x = Infinity
          const normal = new Vector3(-1, 0, 0)
          for (const { a, b, normal: face } of slice) {
            if ((a.y < at.y) === (b.y < at.y)) continue
            const hit = a.x + (b.x - a.x) * (at.y - a.y) / (b.y - a.y)
            if (hit >= x) continue
            x = hit
            normal.copy(face)
          }
          if (!Number.isFinite(x)) throw new Error('Missing A330 window intersection at span ' + z)
          at.x = x - .003
          pos.setElement(i, at.applyMatrix4(inverse).toArray())
          normals.setElement(i, normal.applyMatrix3(normalToLocal).normalize().toArray())
        }
        prim.setAttribute('POSITION', pos).setAttribute('NORMAL', normals)
      }
    }
  }
}
