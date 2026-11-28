/**
 * Writes a three.js scene graph to a .glb with glTF-Transform, in Node.
 * Used by the converters (AC3D, OBJ) and by the procedural G500 builder.
 *
 * Every mesh becomes a node with its own name (mapping.json refers to names);
 * world transforms are baked into the vertices so the file is flat and simple.
 * Materials: MeshStandardMaterial / MeshPhysicalMaterial properties map to
 * glTF PBR; a texture is passed as material.userData.image = { data, mimeType }.
 */
import { Document, type Material as GMaterial, type Texture as GTexture } from '@gltf-transform/core'
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import * as THREE from 'three'
import { getIO } from './gltf.ts'

export interface ImageData {
  data: Uint8Array
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
}

export async function writeGlb(root: THREE.Object3D, path: string, extras: Record<string, unknown> = {}) {
  const doc = new Document()
  doc.getRoot().getAsset().generator = 'aircraft-explorer scripts'
  doc.getRoot().getAsset().extras = extras
  const buffer = doc.createBuffer()
  const scene = doc.createScene('scene')
  const mats = new Map<THREE.Material, GMaterial>()
  const texs = new Map<Uint8Array, GTexture>()
  let clearcoat: KHRMaterialsClearcoat | null = null

  const material = (m: THREE.Material): GMaterial => {
    const hit = mats.get(m)
    if (hit) return hit
    const s = m as THREE.MeshPhysicalMaterial
    const g = doc.createMaterial(m.name || `mat${mats.size}`)
    const c = s.color ?? new THREE.Color(1, 1, 1)
    g.setBaseColorFactor([c.r, c.g, c.b, m.transparent ? m.opacity : 1])
    g.setMetallicFactor(s.metalness ?? 0)
    g.setRoughnessFactor(s.roughness ?? 0.6)
    if (s.emissive) g.setEmissiveFactor([s.emissive.r * (s.emissiveIntensity ?? 1), s.emissive.g * (s.emissiveIntensity ?? 1), s.emissive.b * (s.emissiveIntensity ?? 1)])
    if (m.transparent) g.setAlphaMode('BLEND')
    else if (m.alphaTest > 0) g.setAlphaMode('MASK').setAlphaCutoff(m.alphaTest)
    if (m.side === THREE.DoubleSide) g.setDoubleSided(true)
    const img = m.userData.image as ImageData | undefined
    if (img) {
      let t = texs.get(img.data)
      if (!t) {
        t = doc.createTexture(`tex${texs.size}`).setImage(img.data).setMimeType(img.mimeType)
        texs.set(img.data, t)
      }
      g.setBaseColorTexture(t)
    }
    if (s.clearcoat) {
      clearcoat ??= doc.createExtension(KHRMaterialsClearcoat)
      g.setExtension(
        'KHR_materials_clearcoat',
        clearcoat.createClearcoat().setClearcoatFactor(s.clearcoat).setClearcoatRoughnessFactor(s.clearcoatRoughness ?? 0.1),
      )
    }
    mats.set(m, g)
    return g
  }

  root.updateMatrixWorld(true)
  const v = new THREE.Vector3()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.visible) return
    const geo = mesh.geometry.index ? mesh.geometry : (mesh.geometry.clone() as THREE.BufferGeometry)
    const pos = geo.getAttribute('position')
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)
    const P = new Float32Array(pos.count * 3)
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld)
      P.set([v.x, v.y, v.z], i * 3)
    }
    const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(P).setBuffer(buffer))
    const nrm = geo.getAttribute('normal')
    if (nrm) {
      const N = new Float32Array(nrm.count * 3)
      for (let i = 0; i < nrm.count; i++) {
        v.fromBufferAttribute(nrm, i).applyMatrix3(normalMatrix).normalize()
        N.set([v.x, v.y, v.z], i * 3)
      }
      prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(N).setBuffer(buffer))
    }
    const uv = geo.getAttribute('uv')
    if (uv) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(Float32Array.from(uv.array as Float32Array)).setBuffer(buffer))
    const index = geo.index
    if (index) {
      const arr = pos.count > 65535 ? Uint32Array.from(index.array) : Uint16Array.from(index.array)
      prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(arr).setBuffer(buffer))
    }
    prim.setMaterial(material(Array.isArray(mesh.material) ? mesh.material[0] : mesh.material))
    const gm = doc.createMesh(mesh.name).addPrimitive(prim)
    scene.addChild(doc.createNode(mesh.name).setMesh(gm))
  })
  await (await getIO()).write(path, doc)
}
