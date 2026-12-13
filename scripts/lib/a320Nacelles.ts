import type { Document, Material, Mesh } from '@gltf-transform/core'
import { connectedBounds, displaceAxially } from './meshSections.ts'
import { compactPrimitive } from '@gltf-transform/functions'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { readFileSync } from 'node:fs'
import { worldMatrix } from './gltf.ts'

// These fitted source meshes contain both nacelles. Other underwing meshes
// belong to the gear or wing even where they overlap the nacelle's bounding box.
const installations: Record<string, string> = {
  'Cylinder.067': 'fan',
  'Cylinder.085': 'fan',
  'Cylinder.025': 'spinner',
  'Cylinder.026': 'spinner',
  'Cylinder.083': 'spinner',
  'Cylinder.084': 'spinner',
  Cylinder: 'shell',
  'Cylinder.023': 'intake',
  'Cylinder.028': 'intake',
  'Cylinder.029': 'intake',
  'Cylinder.030': 'intake',
  'Cylinder.024': 'nozzle',
  'Cylinder.033': 'centerbody',
  'Cube.002': 'pylon',
  // Axial seals on both cowl joins, the external painted strip and the
  // inboard nacelle strake must move with the outer fan cowl.
  'Cylinder.035': 'fan-cowl',
  'Cylinder.036': 'fan-cowl',
  'Plane.002': 'fan-cowl',
  'Cylinder.034': 'assembly',
  'Cylinder.031': 'assembly',
  'Cylinder.032': 'assembly',
  'Cube.077': 'assembly',
  'Cube.001': 'assembly',
  'Plane.001': 'assembly',
}

// Source mesh stations and their counterparts on the aircraft. The section lengths are those of AC320 §2-12, p.130,
// 2-12-0-991-028-A01 (inlet cowl 0.93 m, fan cowl 1.3 m, fan reverser 1.2 m, 0.33 m, primary nozzle 1.2 m). The inlet
// front stands at 11.19 m (36.71 ft) from the nose, the CFM56 station of the General Aircraft Dimensions (2-2-0, p.45 and
// p.47). p.130 gives "11 m (36.1 ft)"; for the V2500 both kinds of page give 11.12 m (p.45, p.134).
// The cone beyond the nozzle keeps its original projection.
export const INLET_FRONT = 11.19
const stations = [
  [11.435, INLET_FRONT],
  [12.075, INLET_FRONT + 0.93],
  [13.44, INLET_FRONT + 2.23],
  [14.76, INLET_FRONT + 3.43],
  [15.02, INLET_FRONT + 3.76],
  [16.34, INLET_FRONT + 4.96],
]

function aircraftSurface(mesh: Mesh, matrix: THREE.Matrix4) {
  const geometry = new THREE.BufferGeometry()
  const vertices: number[] = []
  const point = new THREE.Vector3()
  const element = [0, 0, 0]
  for (const primitive of mesh.listPrimitives()) {
    const positions = primitive.getAttribute('POSITION')!
    const indices = primitive.getIndices()!.getArray()!
    for (const index of indices) {
      point.fromArray(positions.getElement(index, element)).applyMatrix4(matrix)
      vertices.push(point.x, point.y, point.z)
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  return new MeshBVH(geometry)
}

export function nacelleRegistration(doc: Document, frame: THREE.Matrix4) {
  const wing = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === 'Cylinder.076')
  if (!wing?.getMesh())
    throw new Error('The A320 nacelle installation requires the original wing attachment surface')
  const world = worldMatrix(wing).premultiply(frame)
  const surface = aircraftSurface(wing.getMesh()!, world)
  return (point: THREE.Vector3, pylon: boolean) => {
    const x = point.x
    let offset = stations.at(-1)![1] - stations.at(-1)![0]
    if (x <= stations[0][0]) offset = stations[0][1] - stations[0][0]
    else
      for (let i = 1; i < stations.length; i++) {
        const [end, target] = stations[i],
          [start, from] = stations[i - 1]
        if (x > end) continue
        offset = THREE.MathUtils.lerp(from, target, (x - start) / (end - start)) - x
        break
      }
    if (!pylon) return offset
    // Leave the existing wing joint fixed. Only the forward fairing and
    // engine-side mount move the complete distance with the nacelle.
    const contact = surface.closestPointToPoint(point, undefined, 0, 0.3)
    const clearance = contact?.distance ?? 0.3
    return (
      offset *
      THREE.MathUtils.smoothstep(clearance, 0.015, 0.3) *
      (1 - THREE.MathUtils.smoothstep(x, 16.34, 18.83))
    )
  }
}

/** SA70 pp.358–361: three flush handles across the lower centre seam. The
 * stations and handle footprint are proportional to the course illustration.
 * Project the artwork onto the actual curved skin to avoid floating labels. */
function fitFanCowlLatches(doc: Document, frame: THREE.Matrix4) {
  const buffer = doc.getRoot().listBuffers()[0]
  const scene = doc.getRoot().listScenes()[0]
  const texture = doc
    .createTexture('CFM56 fan-cowl latch face · SA70 p.361')
    .setImage(readFileSync(new URL('../assets/a320-cfm/fan-cowl-handle.png', import.meta.url)))
    .setMimeType('image/png')
  const handle = doc
    .createMaterial('Training latch face')
    .setBaseColorTexture(texture)
    .setMetallicFactor(0.12)
    .setRoughnessFactor(0.54)
  const seam = doc
    .createMaterial('Lower fan-cowl closure')
    .setBaseColorFactor([0.16, 0.15, 0.14, 1])
    .setMetallicFactor(0)
    .setRoughnessFactor(0.86)
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 1, 0))
  const stations = [
    ['forward', 0.18],
    ['middle', 0.5],
    ['aft', 0.82],
  ] as const
  const shell = doc
    .getRoot()
    .listNodes()
    .find((node) => node.getName() === 'Cylinder')
  for (const side of [1, 2]) {
    const cowl = shell?.listChildren().find((node) => node.getName() === `cfm-${side}-fan-cowl`)
    if (!cowl?.getMesh()) throw new Error(`Missing A320 engine ${side} fan cowl`)
    const surface = aircraftSurface(cowl.getMesh()!, worldMatrix(cowl).premultiply(frame))
    const centreline = side === 1 ? 5.754 : -5.754
    function fitStrip(
      name: string,
      centre: THREE.Vector3,
      across: THREE.Vector3,
      along: THREE.Vector3,
      material: Material,
      offset: number,
      segments = 10,
    ) {
      const positions: number[] = []
      const normals: number[] = []
      const textureCoordinates: number[] = []
      const indices: number[] = []
      for (let row = 0; row <= segments; row++) {
        for (let col = 0; col <= 1; col++) {
          ray.origin
            .copy(centre)
            .addScaledVector(across, col - 0.5)
            .addScaledVector(along, row / segments - 0.5)
          const hit = surface.raycastFirst(ray, THREE.DoubleSide, 0, 1.5)
          if (!hit?.face) throw new Error(`The ${name} face missed the engine ${side} cowl`)
          const normal = hit.face.normal.clone()
          if (normal.y > 0) normal.negate()
          const vertex = hit.point.clone().addScaledVector(normal, offset).sub(centre)
          positions.push(vertex.x, vertex.y, vertex.z)
          normals.push(normal.x, normal.y, normal.z)
          textureCoordinates.push(1 - col, row / segments)
        }
        if (row > 0) {
          const start = (row - 1) * 2
          indices.push(start, start + 1, start + 2, start + 1, start + 3, start + 2)
        }
      }
      const primitive = doc
        .createPrimitive()
        .setMaterial(material)
        .setAttribute(
          'POSITION',
          doc.createAccessor().setType('VEC3').setBuffer(buffer).setArray(new Float32Array(positions)),
        )
        .setAttribute(
          'NORMAL',
          doc.createAccessor().setType('VEC3').setBuffer(buffer).setArray(new Float32Array(normals)),
        )
        .setAttribute(
          'TEXCOORD_0',
          doc.createAccessor().setType('VEC2').setBuffer(buffer).setArray(new Float32Array(textureCoordinates)),
        )
        .setIndices(doc.createAccessor().setType('SCALAR').setBuffer(buffer).setArray(new Uint16Array(indices)))
      const placement = frame.clone().invert().multiply(new THREE.Matrix4().makeTranslation(centre))
      scene.addChild(
        doc.createNode(name).setMatrix(placement.toArray()).setMesh(doc.createMesh(name).addPrimitive(primitive)),
      )
    }
    // The fore and aft joins slope around the cowl. Find their intersections
    // with the *lower* centreline. An unrestricted ray can hit the roof before
    // reaching the lower shell at the forward station.
    function lowerJoin(from: number, direction: number) {
      for (let step = 0; step <= 100; step++) {
        const x = from + direction * step * 0.002
        const hits = [-0.003, 0.003].every(dz => {
          ray.origin.set(x, 0, centreline + dz)
          return surface.raycastFirst(ray, THREE.DoubleSide, 0, 1.5) !== null
        })
        if (hits) return x + direction * 0.002
      }
      throw new Error(`Missing lower fan-cowl join on engine ${side}`)
    }
    // Fan cowl from A-A to B-B of p.130 (0.93 m and 2.23 m aft of the inlet front).
    const forwardJoin = lowerJoin(INLET_FRONT + 0.93, 1)
    const aftJoin = lowerJoin(INLET_FRONT + 2.23, -1)
    const seamCentre = new THREE.Vector3((forwardJoin + aftJoin) / 2, 0, centreline)
    fitStrip(
      `cfm-${side}-latch-row`,
      seamCentre,
      new THREE.Vector3(0, 0, -0.006),
      new THREE.Vector3(aftJoin - forwardJoin, 0, 0),
      seam,
      0.0013,
      120,
    )
    for (const [label, fraction] of stations) {
      const centre = new THREE.Vector3(INLET_FRONT + 0.93 + 1.3 * fraction, 0, centreline)
      fitStrip(
        `cfm-${side}-latch-${label}`,
        centre,
        new THREE.Vector3(0.044, 0, 0),
        new THREE.Vector3(0, 0, 0.212),
        handle,
        0.0026,
      )
    }
  }
}

export function partitionA320Nacelles(doc: Document, frame: THREE.Matrix4) {
  const displacement = nacelleRegistration(doc, frame)
  for (const node of doc.getRoot().listNodes()) {
    const name = installations[node.getName()],
      mesh = node.getMesh()
    if (!name || !mesh) continue
    const xf = worldMatrix(node).premultiply(frame),
      children = new Map<string, Mesh>()
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute('POSITION')!,
        index = primitive.getIndices()!
      const indices = index.getArray()!
      const element = [0, 0, 0],
        groups = new Map<string, number[]>()
      const positions = Array.from({ length: position.getCount() }, (_, i) =>
        new THREE.Vector3().fromArray(position.getElement(i, element)).applyMatrix4(xf),
      )
      const bounds = name === 'shell' ? connectedBounds(indices, positions) : undefined
      const section = (vertex: number) => {
        if (!bounds) return name
        const box = bounds(vertex)
        const mid = (box.min.x + box.max.x) / 2
        return mid < 12.04 ? 'intake' : mid < 13.46 ? 'fan-cowl' : 'reverser'
      }
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i],
          b = indices[i + 1],
          c = indices[i + 2]
        const tag = 'cfm-' + (positions[a].z > 0 ? '1-' : '2-') + section(a)
        if (!groups.has(tag)) groups.set(tag, [])
        groups.get(tag)!.push(a, b, c)
      }
      for (const [tag, faces] of groups) {
        let child = children.get(tag)
        if (!child) {
          child = doc.createMesh(tag)
          children.set(tag, child)
          node.addChild(doc.createNode(tag).setMesh(child))
        }
        const Index = position.getCount() > 65535 ? Uint32Array : Uint16Array
        const copy = primitive
          .clone()
          .setIndices(
            doc.createAccessor().setType('SCALAR').setArray(new Index(faces)).setBuffer(position.getBuffer()),
          )
        compactPrimitive(copy)
        displaceAxially(copy, xf, (point) => displacement(point, name === 'pylon'), name === 'pylon')
        child.addPrimitive(copy)
      }
    }
    node.setMesh(null)
  }
  fitFanCowlLatches(doc, frame)
}
