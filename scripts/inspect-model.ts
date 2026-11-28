/**
 * Lists what is inside a model, to decide how much of the mapping can use mesh
 * names and how much needs volumes.
 *
 *   npm run inspect-model -- assets-src/model.glb
 *   npm run inspect-model -- public/aircraft/b737/model.glb --frame src/data/aircraft/b737/aircraft.json
 *   npm run inspect-model -- <file> --frame '{"scale":1,"rotation":[0,90,0],"offset":[0,0,0]}' --sort x --grep wing --min-tris 100
 *
 * With --frame, every box is in the aircraft frame (metres; nose tip on the
 * ground at the origin, +X aft, +Y up, +Z port), which is what mapping.json
 * and systems.json use. Rows: triangles, material, box centre, box size, name.
 *
 * Options: --sort tris|x|name (default tris), --grep <regex>, --min-tris <n>,
 * --materials (list materials and their users).
 */
import { readFileSync, statSync } from 'node:fs'
import * as THREE from 'three'
import { fmt, fmtV, frameMatrix, meshBox, readDoc, triangles, type Frame } from './lib/gltf.ts'

const args = process.argv.slice(2)
const file = args[0]
const opt = (name: string) => {
  const i = args.indexOf(name)
  return i > 0 ? args[i + 1] : undefined
}
if (!file) {
  console.error('usage: npm run inspect-model -- <file.glb> [--frame aircraft.json|json] [--sort tris|x|name] [--grep re] [--min-tris n] [--materials]')
  process.exit(1)
}

let frame: THREE.Matrix4 | undefined
const frameArg = opt('--frame')
if (frameArg) {
  const json = frameArg.trim().startsWith('{') ? JSON.parse(frameArg) : JSON.parse(readFileSync(frameArg, 'utf8'))
  frame = frameMatrix((json.frame ?? json) as Frame)
}

const doc = await readDoc(file)
const root = doc.getRoot()
const rows: { name: string; tris: number; mat: string; box: THREE.Box3 }[] = []
const all = new THREE.Box3()
for (const node of root.listNodes()) {
  const mesh = node.getMesh()
  if (!mesh) continue
  const box = meshBox(node, frame)
  all.union(box)
  const mats = [...new Set(mesh.listPrimitives().map((p) => p.getMaterial()?.getName() || '(none)'))]
  // Exporters often put the meaningful name on a parent ("Cylinder_25 > Object_34"); show the nearest one.
  let name = node.getName() || mesh.getName() || '(unnamed)'
  const generic = /^(Object_\d+|mesh_?\d*|node_?\d*|Mesh\d*|\(unnamed\))$/i
  if (generic.test(name)) {
    for (let p = node.getParentNode(); p; p = p.getParentNode())
      if (p.getName() && !generic.test(p.getName())) {
        name = `${p.getName()} > ${name}`
        break
      }
  }
  rows.push({ name, tris: triangles(node), mat: mats.join('+'), box })
}

const totalTris = rows.reduce((s, r) => s + r.tris, 0)
const size = all.getSize(new THREE.Vector3())
console.log(`${file}  ${(statSync(file).size / 1e6).toFixed(2)} MB`)
console.log(
  `nodes ${root.listNodes().length}, mesh nodes ${rows.length}, meshes ${root.listMeshes().length}, materials ${root.listMaterials().length}, textures ${root.listTextures().length}, triangles ${totalTris.toLocaleString()}`,
)
console.log(`extensions: ${root.listExtensionsUsed().map((e) => e.extensionName).join(', ') || 'none'}`)
console.log(`bounds${frame ? ' (aircraft frame, m)' : ''}: min ${fmtV(all.min)}  max ${fmtV(all.max)}  size ${fmtV(size)}\n`)

if (args.includes('--materials')) {
  const users = new Map<string, number>()
  for (const r of rows) for (const m of r.mat.split('+')) users.set(m, (users.get(m) ?? 0) + 1)
  for (const mat of root.listMaterials()) {
    const c = mat.getBaseColorFactor()
    console.log(
      `  ${mat.getName() || '(unnamed)'}  rgba ${c.map((x) => x.toFixed(2)).join(',')}  metal ${fmt(mat.getMetallicFactor())} rough ${fmt(mat.getRoughnessFactor())}${mat.getBaseColorTexture() ? ' tex' : ''}${mat.getAlphaMode() !== 'OPAQUE' ? ' ' + mat.getAlphaMode() : ''}  used by ${users.get(mat.getName() || '(none)') ?? 0}`,
    )
  }
  console.log()
}

const grep = opt('--grep') ? new RegExp(opt('--grep')!, 'i') : null
const minTris = Number(opt('--min-tris') ?? 0)
const sort = opt('--sort') ?? 'tris'
const shown = rows
  .filter((r) => r.tris >= minTris && (!grep || grep.test(r.name) || grep.test(r.mat)))
  .sort((a, b) =>
    sort === 'x' ? a.box.getCenter(new THREE.Vector3()).x - b.box.getCenter(new THREE.Vector3()).x : sort === 'name' ? a.name.localeCompare(b.name) : b.tris - a.tris,
  )
console.log(' triangles  centre (x,y,z)          size (x,y,z)          material  name')
for (const r of shown) {
  const c = r.box.getCenter(new THREE.Vector3())
  const s = r.box.getSize(new THREE.Vector3())
  console.log(`${String(r.tris).padStart(10)}  ${fmtV(c).padEnd(22)} ${fmtV(s).padEnd(22)} ${r.mat.slice(0, 24).padEnd(24)}  ${r.name}`)
}
if (shown.length !== rows.length) console.log(`\n(${shown.length} of ${rows.length} mesh nodes shown)`)
