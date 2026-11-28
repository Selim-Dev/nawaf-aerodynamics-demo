/**
 * Shared glTF helpers for the model scripts: an IO that reads and writes every
 * extension the source models use (Draco and meshopt included), plus the
 * aircraft-frame transform used by the app.
 */
import { NodeIO, type Document, type Node } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import draco3d from 'draco3dgltf'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import * as THREE from 'three'

export interface Frame {
  scale: number
  rotation: [number, number, number]
  offset: [number, number, number]
}

let io: NodeIO | null = null

export async function getIO() {
  if (io) return io
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
  io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
    'meshopt.decoder': MeshoptDecoder,
    'meshopt.encoder': MeshoptEncoder,
  })
  return io
}

export async function readDoc(path: string): Promise<Document> {
  return (await getIO()).read(path)
}

/** Same composition as frameMatrix() in src/scene/classifyParts.ts: offset, then XYZ rotation in degrees, then uniform scale. */
export function frameMatrix(frame: Frame) {
  const d = Math.PI / 180
  const r = frame.rotation
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...frame.offset),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0] * d, r[1] * d, r[2] * d)),
    new THREE.Vector3(frame.scale, frame.scale, frame.scale),
  )
}

export function worldMatrix(node: Node) {
  return new THREE.Matrix4().fromArray(node.getWorldMatrix())
}

/** World-space box of one node's own mesh (not its children), optionally through a frame matrix. */
export function meshBox(node: Node, frame?: THREE.Matrix4) {
  const box = new THREE.Box3()
  const mesh = node.getMesh()
  if (!mesh) return box
  const m = worldMatrix(node)
  if (frame) m.premultiply(frame)
  const v = new THREE.Vector3()
  for (const prim of mesh.listPrimitives()) {
    const pos = prim.getAttribute('POSITION')
    if (!pos) continue
    const el: number[] = [0, 0, 0]
    for (let i = 0; i < pos.getCount(); i++) {
      pos.getElement(i, el)
      box.expandByPoint(v.set(el[0], el[1], el[2]).applyMatrix4(m))
    }
  }
  return box
}

export function triangles(node: Node) {
  let n = 0
  for (const prim of node.getMesh()?.listPrimitives() ?? []) {
    const idx = prim.getIndices()
    n += (idx ? idx.getCount() : (prim.getAttribute('POSITION')?.getCount() ?? 0)) / 3
  }
  return Math.round(n)
}

export const fmt = (n: number, d = 2) => (Math.abs(n) < 0.005 ? 0 : n).toFixed(d)
export const fmtV = (v: THREE.Vector3, d = 2) => `${fmt(v.x, d)},${fmt(v.y, d)},${fmt(v.z, d)}`
