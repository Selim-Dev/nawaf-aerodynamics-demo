import type { Document, Mesh, Primitive } from '@gltf-transform/core'
import { compactPrimitive } from '@gltf-transform/functions'
import { Box3, Vector3, MathUtils, type Matrix4 } from 'three'
import { worldMatrix } from './gltf.ts'
import { connectedBounds, displaceAxially } from './meshSections.ts'

// AC320 §2-7-0, sheet 2, PDF p.80. Stations are measured aft from the nose.
const stations = [
  { name: 'forward', target: 8.16, width: 1.82 },
  { name: 'aft', target: 22.69, width: 1.82 },
  { name: 'bulk', target: 26.29, width: .95 },
]

function positionsInFrame(primitive: Primitive, world: Matrix4) {
  const position = primitive.getAttribute('POSITION')!
  const tuple = [0, 0, 0]
  return Array.from({ length: position.getCount() }, (_, i) =>
    new Vector3().fromArray(position.getElement(i, tuple)).applyMatrix4(world))
}

function stationFor(box: Box3) {
  if (box.max.z > -.35 || box.max.y > 3.8) return undefined
  return stations.find(({ target, width }) =>
    Math.abs(box.max.x - box.min.x - width) < .2 &&
    Math.abs((box.max.x + box.min.x) / 2 - target) < 1.1)
}

export function registerA320CargoDoors(doc: Document, frame: Matrix4) {
  const nodes = doc.getRoot().listNodes()
  const body = nodes.find((node) => node.getName() === 'Cylinder.027')
  const seals = nodes.find((node) => node.getName() === 'Cylinder.016')
  if (!body?.getMesh() || !seals?.getMesh()) throw new Error('Missing A320 cargo-door skin or surrounding joints')

  const locations = new Map<string, Box3>()
  const joints = seals.getMesh()!.listPrimitives()
  for (const primitive of joints) {
    const points = positionsInFrame(primitive, worldMatrix(seals).premultiply(frame))
    const indices = primitive.getIndices()!.getArray()!
    const bounds = connectedBounds(indices, points)
    for (const box of new Set(Array.from(indices, (vertex) => bounds(vertex)))) {
      const station = stationFor(box)
      if (station) locations.set(station.name, box)
    }
  }
  // Rigidly translate each complete rim, including its matching cutout edge.
  // Blend into the fixed lower shell between doors, below the window belt.
  const offsets: [number, number][] = [[6, 0]]
  for (const station of stations) {
    const box = locations.get(station.name)
    if (!box) throw new Error(`Missing A320 ${station.name} cargo-door joint`)
    const shift = station.target - (box.min.x + box.max.x) / 2
    offsets.push([box.min.x - .07, shift], [box.max.x + .07, shift])
    if (station.name === 'forward') offsets.push([10.4, 0], [20.3, 0])
  }
  offsets.push([28.5, 0])
  const displacement = (p: Vector3) => {
    const i = offsets.findIndex(([x]) => p.x <= x)
    if (i < 1) return 0
    const [a, start] = offsets[i - 1], [b, end] = offsets[i]
    const shift = MathUtils.lerp(start, end, (p.x - a) / (b - a))
    return shift * (1 - MathUtils.smoothstep(p.y, 3.65, 4.08)) * (1 - MathUtils.smoothstep(p.z, -.46, -.04))
  }
  const world = worldMatrix(body).premultiply(frame)
  const doors = new Map<string, Mesh>()
  for (const primitive of body.getMesh()!.listPrimitives()) {
    const position = primitive.getAttribute('POSITION')!
    const points = positionsInFrame(primitive, world)
    const indices = primitive.getIndices()!.getArray()!
    const bounds = connectedBounds(indices, points)
    const groups = new Map<string, number[]>()
    for (let i = 0; i < indices.length; i += 3) {
      const station = stationFor(bounds(indices[i]))?.name ?? 'fuselage'
      if (!groups.has(station)) groups.set(station, [])
      groups.get(station)!.push(indices[i], indices[i + 1], indices[i + 2])
    }
    displaceAxially(primitive, world, displacement, true)
    const Index = position.getCount() > 65535 ? Uint32Array : Uint16Array
    for (const [name, faces] of groups) {
      if (name === 'fuselage') continue
      const tag = 'cargo-door-' + name
      if (!doors.has(tag)) {
        const mesh = doc.createMesh(tag)
        body.addChild(doc.createNode(tag).setMesh(mesh))
        doors.set(tag, mesh)
      }
      const leaf = primitive.clone().setIndices(doc.createAccessor().setBuffer(position.getBuffer()).setType('SCALAR').setArray(new Index(faces)))
      compactPrimitive(leaf)
      doors.get(tag)!.addPrimitive(leaf)
    }
    const fixed = groups.get('fuselage')
    if (fixed && groups.size > 1) {
      primitive.setIndices(doc.createAccessor().setBuffer(position.getBuffer()).setType('SCALAR').setArray(new Index(fixed)))
      compactPrimitive(primitive)
    } else if (!fixed) {
      body.getMesh()!.removePrimitive(primitive)
    }
  }
  if (doors.size !== stations.length) throw new Error('Missing a separate A320 cargo-door face')
  for (const primitive of joints) displaceAxially(primitive, worldMatrix(seals).premultiply(frame), displacement, true)
}
