/**
 * Shrinks a source model for the web WITHOUT renaming meshes (mapping.json
 * refers to node names), and optionally writes a light preview for the landing page.
 *
 *   npm run optimize-model -- <in.glb|gltf> <out.glb> [options]
 *
 * Options
 *   --exclude <regex>      drop nodes whose own or ancestor name matches (stray blueprints, studio backdrops)
 *   --join                 flatten and merge meshes by material (for name-less SketchUp-style
 *                          sources with thousands of nodes; the mapping then uses volumes only)
 *   --ratio <0..1>         simplify every mesh to this share of its vertices
 *   --max-mesh-tris <n>    simplify any single mesh above n triangles down to about n (dense wheels, fans)
 *   --keep <regex>         leave meshes of matching nodes (or ancestors) at full detail
 *   --cap <regex>@<n>      another triangle limit for meshes of matching nodes. Repeatable.
 *   --error <e>            simplification error limit, fraction of mesh radius (default 0.001)
 *   --reweld [deg]         for flat-shaded "triangle soup" sources: weld by position only, simplify,
 *                          then rebuild smooth normals that stay sharp above the crease angle
 *                          (default 35°). Untextured meshes only (their UVs are dropped).
 *   --merge-pieces <regex>  join the same-material pieces below matching nodes before welding. Repeatable.
 *   --close-cracks <regex>@<gap>[@<regex>]  join border points of re-welded skins closer than the gap (model
 *                          units), away from the nodes of the second regex (window panes)
 *   --refine <regex>@x0,x1,y0,y1,edge,rounds[,smoothing]
 *                          round off re-welded curved skins inside a box (aircraft frame, metres): edges longer
 *                          than `edge` are split and lifted onto the curve. Repeatable.
 *   --orient               give re-welded surfaces one winding (sources with flipped faces)
 *   --double-sided [re]    render matching materials (all if no regex) from both sides,
 *                          for sources with flipped faces
 *   --texture-size <px>    largest texture edge (default 2048); textures are re-encoded as WebP
 *   --frame <aircraft.json>  the aircraft frame, for the boxes of --glass (metres, nose at the origin)
 *   --glass <node@material@x0,x1,y0,y1,z0,z1>
 *                          triangles of nodes matching the first regex (the node or an ancestor; empty =
 *                          any) and materials matching the second, whose centres fall in the box, get a
 *                          tinted glass material (a new primitive in the same mesh, names unchanged).
 *                          For sources whose windshield shares a paint with other parts. Repeatable.
 *   --paint <material-regex>=glass
 *                          turn whole materials into the same tinted glass (cabin window strips). Repeatable.
 *   --paint <material-regex>=#rrggbb
 *                          repaint whole materials in a flat colour (stray livery colours in a source). Repeatable.
 *   --move <node-regex>@dx,dy,dz
 *                          move the matching node (and everything under it) by metres in the aircraft
 *                          frame (needs --frame): for sources whose parts are not aligned with each
 *                          other, such as a wing modelled off the fuselage's centreline. Repeatable.
 *   --drop <regex>@x0,x1,y0,y1,z0,z1  remove triangles of matching nodes inside a box (needs --frame). Repeatable.
 *   --quantize <bits>      position precision of the output (default 14; long thin skins need 16)
 *   --add <details.glb>    merge meshes built in aircraft-frame metres (scripts/build-details.ts) under a
 *                          node that undoes the frame (needs --frame); a re-run replaces them
 *   --gloss <material-regex>
 *                          give matt paints a polished finish: roughness 0.36 and a clear coat (the
 *                          studio's reflections then run along the fuselage as on a real airliner).
 *   --strip <id>           drop the source objects that rebuilt shapes replace (scripts/lib/detailStrip.ts; needs --frame)
 *   --smooth <id>          round the aircraft's coarse skins and even out their shading (scripts/lib/detailSmooth.ts; needs --frame)
 *   --finish <id>          apply the aircraft's surface finishes (scripts/lib/finish.ts; needs --frame)
 *   --preview <out.glb>    also write a light copy for the landing page
 *   --preview-tris <n>     triangle budget of the preview (default 40000)
 *   --preview-error <f>    starting surface error of the preview, share of the model's diagonal
 *                          (default 0.0012); it grows until the budget is met
 *   --preview-texture-size <px>  largest preview texture edge (default 1024)
 *   --preview-only         write the preview, not the full model (for refreshing previews)
 *
 * Output: dedup, prune, weld, simplify, WebP textures, meshopt + quantisation.
 * The meshopt decoder ships with the app, so nothing loads from a CDN.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join as joinPath } from 'node:path'
import type { Document, Material, Node, Primitive } from '@gltf-transform/core'
import { EXTTextureWebP, KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import { cloneDocument, dedup, dequantize, flatten, join, mergeDocuments, meshopt, prune, simplifyPrimitive, unpartition, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import * as THREE from 'three'
import { mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { frameMatrix, getIO, meshBox, readDoc, worldMatrix } from './lib/gltf.ts'
import { registerA320CargoDoors } from './lib/a320CargoDoors.ts'
import { partitionA320Nacelles } from './lib/a320Nacelles.ts'
import { restoreA320StaticSurround } from './lib/a320AirData.ts'
import { registerWingSpan, wingSpanFits } from './lib/registerWingSpan.ts'
import { registerA330WingPlan } from './lib/a330WingPlan.ts'
import { applyFinish, FINISHES } from './lib/finish.ts'
import { STRIP, stripNodes, turnInsideOut } from './lib/detailStrip.ts'
import { RELAX, relaxNormals, SMOOTH, smoothFacets } from './lib/detailSmooth.ts'
import { closeCracks, dropInBox, mergePieces, orientFaces, refineCurved } from './lib/meshRepair.ts'

const argv = process.argv.slice(2)
const [input, output] = argv
const opt = (name: string) => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}
const has = (name: string) => argv.includes(name)
if (!input || !output || input.startsWith('--')) {
  console.error('usage: npm run optimize-model -- <in.glb> <out.glb> [--exclude re] [--join] [--ratio r] [--max-mesh-tris n] [--double-sided [re]] [--preview out.glb]')
  process.exit(1)
}

const io = await getIO()
const doc = await readDoc(input)
const root = doc.getRoot()
const triCount = (p: Primitive) => (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3
const totalTris = (d: Document) => d.getRoot().listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + triCount(p), 0), 0)
const report = (label: string, d: Document) =>
  console.log(`${label.padEnd(10)} ${Math.round(totalTris(d)).toLocaleString().padStart(10)} tris  ${d.getRoot().listNodes().filter((n) => n.getMesh()).length} mesh nodes  ${d.getRoot().listMaterials().length} materials`)

report('source', doc)
// Sources may arrive Draco-compressed; the app only ships the meshopt decoder, so never write Draco back out.
for (const ext of root.listExtensionsUsed()) if (ext.extensionName === 'KHR_draco_mesh_compression') ext.dispose()
// An already-optimised file has quantised positions: back to floats before welding and simplifying.
await doc.transform(dequantize())
// 0. Objects that a rebuilt shape replaces (scripts/lib/detailStrip.ts), while the source's own nodes still exist.
const stripId = opt('--strip')
if (stripId && STRIP[stripId]) {
  const path = opt('--frame')
  if (!path) throw new Error('--strip needs --frame <aircraft.json>')
  const stripFrame = frameMatrix(JSON.parse(readFileSync(path, 'utf8')).frame)
  console.log(`stripped   ${stripNodes(doc, stripId, stripFrame)} nodes replaced by rebuilt shapes`)
  const turned = turnInsideOut(doc, stripId, stripFrame)
  if (turned) console.log(`turned     ${turned} inside-out skins`)
  await doc.transform(prune())
}
if (has('--a320-installations')) {
  const path = opt('--frame')
  if (!path) throw new Error('A320 installation registration requires the aircraft frame')
  const frame = frameMatrix(JSON.parse(readFileSync(path, 'utf8')).frame)
  restoreA320StaticSurround(doc, frame)
  partitionA320Nacelles(doc, frame)
  registerA320CargoDoors(doc, frame)
  // Put the original antenna skins at the same stations as the lessons.
  // AC320 p.119 distinguishes the VHF stations. The ADF fairings are replaced in build-details.ts.
  const antennaParts = JSON.parse(readFileSync(joinPath(dirname(path), 'systems.json'), 'utf8')).systems
    .find((system: { id: string }) => system.id === 'antennas').components as { partId: string; position: number[] }[]
  const registrations: Record<string, string> = {
    'Cylinder.019': 'ant-vhf-1', 'Cylinder.020': 'ant-vhf-3', 'Cylinder.022': 'ant-vhf-2',
    'Cylinder.142': 'ant-elt',
  }
  for (const node of doc.getRoot().listNodes()) {
    const partId = registrations[node.getName()]
    if (!partId || !node.getMesh()) continue
    const fitting = antennaParts.find((component) => component.partId === partId)
    if (!fitting) throw new Error('Missing A320 antenna station for ' + partId)
    const current = meshBox(node, frame).getCenter(new THREE.Vector3())
    const parent = node.getParentNode()
    const toParent = (parent ? frame.clone().multiply(worldMatrix(parent)) : frame.clone()).invert()
    const destination = current.clone()
    destination.x = fitting.position[0]
    const delta = destination.applyMatrix4(toParent).sub(current.applyMatrix4(toParent))
    const position = new THREE.Vector3(...node.getTranslation()).add(delta)
    node.setTranslation(position.toArray())
  }
}

// 1. Drop unwanted nodes (and their children).
const exclude = opt('--exclude')
if (exclude) {
  const re = new RegExp(exclude, 'i')
  const matches = (n: Node) => {
    for (let p: Node | null = n; p; p = p.getParentNode()) if (re.test(p.getName())) return true
    return false
  }
  const doomed = root.listNodes().filter(matches)
  for (const n of doomed) n.dispose()
  await doc.transform(prune())
  console.log(`excluded   ${doomed.length} nodes matching /${exclude}/`)
}

// 1a. Re-align parts of the source that are out of place (in aircraft-frame metres).
{
  const moves = argv.flatMap((a, i) => (a === '--move' && argv[i + 1] ? [argv[i + 1]] : []))
  if (moves.length) {
    const framePath = opt('--frame')
    if (!framePath) throw new Error('--move needs --frame <aircraft.json>')
    const frameInverse = frameMatrix(JSON.parse(readFileSync(framePath, 'utf8')).frame).invert()
    for (const spec of moves) {
      const [re, delta] = spec.split('@')
      const rx = new RegExp(re)
      const d = new THREE.Vector3(...(delta.split(',').map(Number) as [number, number, number]))
      // A displacement, not a point: only the frame's rotation and (uniform) scale apply.
      const rotation = new THREE.Quaternion()
      const scale = new THREE.Vector3()
      frameInverse.decompose(new THREE.Vector3(), rotation, scale)
      const inModel = d.clone().applyQuaternion(rotation).multiplyScalar(scale.x)
      let moved = 0
      for (const node of root.listNodes()) {
        if (!rx.test(node.getName())) continue
        const parent = node.getParentNode()
        const parentWorld = parent ? worldMatrix(parent) : new THREE.Matrix4()
        const local = inModel.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(parentWorld.clone().invert()))
        const t = node.getTranslation()
        node.setTranslation([t[0] + local.x, t[1] + local.y, t[2] + local.z])
        moved++
      }
      console.log(`moved      ${moved} node(s) matching /${re}/ by ${d.toArray().join(', ')} m`)
    }
  }
}

// 1a-2. Remove details of the source that the evidence does not show (triangles inside a box).
for (const spec of argv.flatMap((a, i) => (a === '--drop' && argv[i + 1] ? [argv[i + 1]] : []))) {
  const [re, numbers] = spec.split('@'), [x0, x1, y0, y1, z0, z1] = numbers.split(',').map(Number)
  const frame = frameMatrix(JSON.parse(readFileSync(opt('--frame')!, 'utf8')).frame)
  const box = new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1))
  let gone = 0
  for (const node of root.listNodes()) if (new RegExp(re).test(node.getName()) && node.getMesh())
    for (const prim of node.getMesh()!.listPrimitives()) if (prim.getIndices()) gone += dropInBox(doc, prim, worldMatrix(node).premultiply(frame), box)
  console.log(`dropped    ${gone} triangles of /${re}/`)
}

// 1b. Lines and points (SketchUp edge lines, for example) are not drawn by the explorer: drop them.
{
  let dropped = 0
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives())
      if (prim.getMode() !== 4) {
        prim.dispose()
        dropped++
      }
  if (dropped) {
    await doc.transform(prune())
    console.log(`dropped    ${dropped} line/point primitives`)
  }
}

// 2. Merge by material when the source has thousands of name-less nodes.
if (has('--join')) await doc.transform(flatten(), join({ keepNamed: false }))

await doc.transform(dedup(), prune(), weld())

// 2a. Join the pieces of one surface (sources split at 65,536 vertices), so it is simplified and shaded as a whole.
for (const spec of argv.flatMap((a, i) => (a === '--merge-pieces' && argv[i + 1] ? [argv[i + 1]] : [])))
  console.log(`joined     ${mergePieces(doc, new RegExp(spec))} pieces under /${spec}/`)

// 2b. Re-weld flat-shaded sources by position only, so the simplifier can collapse their edges.
const reweld = has('--reweld')
const creaseArg = opt('--reweld')
const crease = (creaseArg && !creaseArg.startsWith('--') ? Number(creaseArg) : 35) * (Math.PI / 180)
const textured = (p: Primitive) => {
  const m = p.getMaterial()
  return !!m && !!(m.getBaseColorTexture() || m.getNormalTexture() || m.getMetallicRoughnessTexture() || m.getEmissiveTexture() || m.getOcclusionTexture())
}
function toThree(prim: Primitive) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(prim.getAttribute('POSITION')!.getArray()!), 3))
  const idx = prim.getIndices()?.getArray()
  if (idx) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1))
  return g
}
function fromThree(d: Document, prim: Primitive, g: THREE.BufferGeometry) {
  const buffer = d.getRoot().listBuffers()[0]
  for (const sem of prim.listSemantics()) prim.setAttribute(sem, null)
  for (const [sem, name] of [['POSITION', 'position'], ['NORMAL', 'normal']] as const) {
    const a = g.getAttribute(name)
    if (a) prim.setAttribute(sem, d.createAccessor().setType('VEC3').setArray(Float32Array.from(a.array as Float32Array)).setBuffer(buffer))
  }
  const index = g.getIndex()!
  const count = g.getAttribute('position').count
  const arr = count > 65535 ? Uint32Array.from(index.array) : Uint16Array.from(index.array)
  prim.setIndices(d.createAccessor().setType('SCALAR').setArray(arr).setBuffer(buffer))
}
if (reweld) {
  let n = 0, turned = 0
  const cracks = opt('--close-cracks')?.split('@')
  for (const mesh of root.listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4 || textured(prim)) continue
      let g = mergeVertices(toThree(prim), 1e-4)
      if (cracks && root.listNodes().some((node) => {
        if (node.getMesh() !== mesh) return false
        for (let q: Node | null = node; q; q = q.getParentNode()) if (new RegExp(cracks[0]).test(q.getName())) return true
        return false
      })) {
        // The panes' points, in this mesh's own space.
        const clear: THREE.Vector3[] = []
        const owner = root.listNodes().find((node) => node.getMesh() === mesh)!
        if (cracks[2]) for (const node of root.listNodes()) {
          let hit = false
          for (let q: Node | null = node; q && !hit; q = q.getParentNode()) hit = new RegExp(cracks[2]).test(q.getName())
          if (!hit || !node.getMesh()) continue
          const m = worldMatrix(owner).invert().multiply(worldMatrix(node)), el: number[] = []
          for (const pane of node.getMesh()!.listPrimitives()) {
            const at = pane.getAttribute('POSITION')!
            for (let i = 0; i < at.getCount(); i++) clear.push(new THREE.Vector3().fromArray(at.getElement(i, el)).applyMatrix4(m))
          }
        }
        const r = closeCracks(g, Number(cracks[1]), clear)
        g = r.geometry
        console.log(`cracks     ${r.joined} border points joined`)
      }
      if (has('--orient')) turned += orientFaces(g)
      fromThree(doc, prim, g)
      prim.setExtras({ ...prim.getExtras(), reweld: true })
      n++
    }
  await doc.transform(prune())
  console.log(`rewelded   ${n} primitives by position${turned ? `, ${turned} faces turned` : ''}`)
}
/** Smooth normals that stay sharp across edges steeper than the crease angle, for re-welded primitives. */
function creaseNormals(d: Document) {
  for (const mesh of d.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (!(prim.getExtras() as { reweld?: boolean }).reweld) continue
      const g = mergeVertices(toCreasedNormals(toThree(prim), crease), 1e-4)
      fromThree(d, prim, g)
    }
}

// 3. Simplify: an overall ratio and/or a cap per mesh.
const ratio = opt('--ratio') ? Number(opt('--ratio')) : 1
const cap = opt('--max-mesh-tris') ? Number(opt('--max-mesh-tris')) : Infinity
const error = Number(opt('--error') ?? 0.001)
const keepRe = opt('--keep') ? new RegExp(opt('--keep')!) : null
const caps = argv.flatMap((a, i) => {
  if (a !== '--cap' || !argv[i + 1]) return []
  const [re, n] = argv[i + 1].split('@')
  return [{ re: new RegExp(re), n: Number(n) }]
})
function simplifyAll(d: Document, r: number, c: number, e: number) {
  const named = (mesh: ReturnType<typeof root.listMeshes>[number], re: RegExp) => d.getRoot().listNodes().some((node) => {
    if (node.getMesh() !== mesh) return false
    for (let n: Node | null = node; n; n = n.getParentNode()) if (re.test(n.getName())) return true
    return false
  })
  for (const mesh of d.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4 || !prim.getIndices()) continue
      if (keepRe && named(mesh, keepRe)) continue
      const tris = triCount(prim)
      const own = caps.find((x) => named(mesh, x.re))
      const target = own ? own.n / tris : Math.min(r, c / tris)
      if (target < 0.98 && tris > 64) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: target, error: e })
    }
}
simplifyAll(doc, ratio, cap, error)
await doc.transform(prune())

// 3a. Round off coarse curved skins (--refine), after simplification.
for (const spec of argv.flatMap((a, i) => (a === '--refine' && argv[i + 1] ? [argv[i + 1]] : []))) {
  const framePath = opt('--frame')
  if (!framePath) throw new Error('--refine needs --frame <aircraft.json>')
  const [re, numbers] = spec.split('@')
  const [x0, x1, y0, y1, edge, rounds, smooth] = numbers.split(',').map(Number)
  const frame = frameMatrix(JSON.parse(readFileSync(framePath, 'utf8')).frame)
  const box = new THREE.Box3(new THREE.Vector3(x0, y0, -50), new THREE.Vector3(x1, y1, 50))
  let before = 0, after = 0
  for (const node of root.listNodes()) {
    let hit = false
    for (let n: Node | null = node; n && !hit; n = n.getParentNode()) hit = new RegExp(re).test(n.getName())
    if (!hit || !node.getMesh()) continue
    for (const prim of node.getMesh()!.listPrimitives()) {
      if (prim.getMode() !== 4 || textured(prim) || !prim.getIndices()) continue
      before += triCount(prim)
      fromThree(doc, prim, refineCurved(mergeVertices(toThree(prim), 1e-4), worldMatrix(node).premultiply(frame), box, edge, rounds, smooth || 0))
      after += triCount(prim)
    }
  }
  console.log(`refined    /${re}/ ${before} to ${after} triangles`)
}

// 3b. Tinted glass: whole materials (--paint) and windshield regions cut out of shared paints (--glass).
const all = (name: string) => argv.flatMap((a, i) => (a === name && argv[i + 1] ? [argv[i + 1]] : []))
{
  const paints = all('--paint')
  const glasses = all('--glass')
  let glass: Material | null = null
  // Dark, slightly blue, mirror-like: windows read as glass catching the studio, not as grey plastic.
  const glassMaterial = () =>
    (glass ??= doc.createMaterial('tinted-glass').setBaseColorFactor([0.03, 0.04, 0.055, 1]).setMetallicFactor(0.9).setRoughnessFactor(0.07))
  for (const spec of paints) {
    const [re, to] = spec.split('=')
    const rx = new RegExp(re)
    if (to?.startsWith('#')) {
      const c = new THREE.Color(to)
      for (const m of root.listMaterials())
        if (rx.test(m.getName())) {
          m.setBaseColorFactor([c.r, c.g, c.b, 1]).setBaseColorTexture(null)
          console.log(`paint      ${m.getName()} → ${to}`)
        }
      continue
    }
    for (const m of root.listMaterials())
      if (rx.test(m.getName())) {
        m.setBaseColorFactor([0.03, 0.04, 0.055, 1]).setMetallicFactor(0.9).setRoughnessFactor(0.07).setAlphaMode('OPAQUE').setBaseColorTexture(null)
        console.log(`paint      ${m.getName()} → tinted glass`)
      }
  }
  const gloss = all('--gloss')
  if (gloss.length) {
    const cc = doc.createExtension(KHRMaterialsClearcoat)
    for (const spec of gloss) {
      const rx = new RegExp(spec)
      for (const m of root.listMaterials())
        if (rx.test(m.getName())) {
          m.setRoughnessFactor(Math.min(m.getRoughnessFactor(), 0.36)).setMetallicFactor(Math.min(m.getMetallicFactor(), 0.05))
          m.setExtension('KHR_materials_clearcoat', cc.createClearcoat().setClearcoatFactor(0.6).setClearcoatRoughnessFactor(0.12))
          console.log(`gloss      ${m.getName()}`)
        }
    }
  }
  if (glasses.length) {
    const framePath = opt('--frame')
    if (!framePath) throw new Error('--glass needs --frame <aircraft.json>')
    const frame = frameMatrix(JSON.parse(readFileSync(framePath, 'utf8')).frame)
    for (const spec of glasses) {
      const [nodeRe, matRe, box] = spec.split('@')
      const [x0, x1, y0, y1, z0, z1] = box.split(',').map(Number)
      const nrx = nodeRe ? new RegExp(nodeRe) : null
      const mrx = matRe ? new RegExp(matRe) : null
      let moved = 0
      for (const node of root.listNodes()) {
        const mesh = node.getMesh()
        if (!mesh) continue
        if (nrx) {
          let hit = false
          for (let n: Node | null = node; n && !hit; n = n.getParentNode()) hit = nrx.test(n.getName())
          if (!hit) continue
        }
        const m = worldMatrix(node).premultiply(frame)
        for (const prim of [...mesh.listPrimitives()]) {
          if (prim.getMode() !== 4 || !prim.getIndices() || (mrx && !mrx.test(prim.getMaterial()?.getName() ?? ''))) continue
          const pos = prim.getAttribute('POSITION')!
          const idx = prim.getIndices()!.getArray()!
          const inside: number[] = []
          const outside: number[] = []
          const a = new THREE.Vector3()
          const el: number[] = []
          for (let i = 0; i < idx.length; i += 3) {
            a.set(0, 0, 0)
            for (let k = 0; k < 3; k++) a.add(new THREE.Vector3().fromArray(pos.getElement(idx[i + k], el)))
            a.multiplyScalar(1 / 3).applyMatrix4(m)
            const inBox = a.x >= x0 && a.x <= x1 && a.y >= y0 && a.y <= y1 && a.z >= z0 && a.z <= z1
            ;(inBox ? inside : outside).push(idx[i], idx[i + 1], idx[i + 2])
          }
          if (!inside.length) continue
          const buffer = root.listBuffers()[0]
          const make = (list: number[]) => doc.createAccessor().setType('SCALAR').setArray(pos.getCount() > 65535 ? Uint32Array.from(list) : Uint16Array.from(list)).setBuffer(buffer)
          const g = doc.createPrimitive().setIndices(make(inside)).setMaterial(glassMaterial()).setExtras({ ...prim.getExtras() })
          for (const sem of prim.listSemantics()) g.setAttribute(sem, prim.getAttribute(sem))
          mesh.addPrimitive(g)
          if (outside.length) prim.setIndices(make(outside))
          else prim.dispose()
          moved += inside.length / 3
        }
      }
      console.log(`glass      ${moved} triangles in ${spec}`)
    }
  }
}

// 3b2. Coarse round skins (scripts/lib/detailSmooth.ts).
const smoothId = opt('--smooth')
if (smoothId && SMOOTH[smoothId]) {
  const path = opt('--frame')
  if (!path) throw new Error('--smooth needs --frame <aircraft.json>')
  smoothFacets(doc, frameMatrix(JSON.parse(readFileSync(path, 'utf8')).frame), SMOOTH[smoothId])
  await doc.transform(prune())
}

// 3c. Details built in code (scripts/build-details.ts): a file in aircraft-frame metres, merged under one
// node that undoes the frame, so the app's frame puts them back exactly where they were built. A re-run
// replaces the details merged before (the A320 is rebuilt from its own shipped model).
{
  const addPath = opt('--add')
  if (addPath) {
    const framePath = opt('--frame')
    if (!framePath) throw new Error('--add needs --frame <aircraft.json>')
    const GROUP = 'walkaround-details'
    const drop = (n: Node) => {
      for (const c of n.listChildren()) drop(c)
      n.dispose()
    }
    for (const n of root.listNodes()) if (n.getName() === GROUP && !n.isDisposed()) drop(n)
    await doc.transform(prune())
    const extra = await readDoc(addPath)
    const map = mergeDocuments(doc, extra)
    const scene = root.getDefaultScene() ?? root.listScenes()[0]
    const holder = doc.createNode(GROUP).setMatrix(frameMatrix(JSON.parse(readFileSync(framePath, 'utf8')).frame).invert().toArray() as Parameters<Node['setMatrix']>[0])
    for (const s of extra.getRoot().listScenes()) {
      const merged = map.get(s) as typeof scene
      for (const child of merged.listChildren()) {
        merged.removeChild(child)
        holder.addChild(child)
      }
      merged.dispose()
    }
    scene.addChild(holder)
    await doc.transform(unpartition(), prune())
    console.log(`added      ${holder.listChildren().length} detail meshes from ${addPath}`)
  }
}

const spanFit = opt('--register-span')
if (spanFit) {
  const frameFile = opt('--frame')
  if (!frameFile || !wingSpanFits[spanFit]) throw new Error('Span registration requires an aircraft recipe and its frame')
  registerWingSpan(doc, frameMatrix(JSON.parse(readFileSync(frameFile, 'utf8')).frame), wingSpanFits[spanFit])
  await doc.transform(prune())
}

// 3d. Surface finishes, after the wing is in place so the boxes match the delivered model.
const finishId = opt('--finish')
if (finishId && FINISHES[finishId]) {
  const frameFile = opt('--frame')
  if (!frameFile) throw new Error('--finish needs --frame <aircraft.json>')
  applyFinish(doc, frameMatrix(JSON.parse(readFileSync(frameFile, 'utf8')).frame), FINISHES[finishId])
}
if (spanFit === 'a330') {
  registerA330WingPlan(doc, frameMatrix(JSON.parse(readFileSync(opt('--frame')!, 'utf8')).frame))
  await doc.transform(prune())
}

// 4. Materials that need both faces (sources with flipped normals).
if (has('--double-sided')) {
  const v = opt('--double-sided')
  const re = v && !v.startsWith('--') ? new RegExp(v, 'i') : null
  for (const m of root.listMaterials()) if (!re || re.test(m.getName())) m.setDoubleSided(true)
}

// 5. Textures: resize and re-encode as WebP with the cwebp CLI (no native image module needed).
const maxTex = Number(opt('--texture-size') ?? 2048)
const textures = root.listTextures()
if (textures.length) {
  const tmp = mkdtempSync(joinPath(tmpdir(), 'tex-'))
  try {
    for (const [i, tex] of textures.entries()) {
      const img = tex.getImage()
      if (!img || tex.getMimeType() === 'image/webp') continue
      const size = tex.getSize() ?? [0, 0]
      const src = joinPath(tmp, `t${i}.${tex.getMimeType() === 'image/jpeg' ? 'jpg' : 'png'}`)
      const out = joinPath(tmp, `t${i}.webp`)
      writeFileSync(src, img)
      const scale = Math.min(1, maxTex / Math.max(size[0], size[1], 1))
      const resize = scale < 1 ? ['-resize', String(Math.round(size[0] * scale)), String(Math.round(size[1] * scale))] : []
      execFileSync('cwebp', ['-quiet', '-q', '86', '-alpha_q', '90', '-m', '6', ...resize, src, '-o', out])
      tex.setImage(new Uint8Array(readFileSync(out))).setMimeType('image/webp').setURI(`t${i}.webp`)
    }
    doc.createExtension(EXTTextureWebP).setRequired(true)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

// 6. Optional light preview for the landing page: an error-driven LOD of the cleaned model.
// Every primitive is simplified until its surface would move by more than `tol`, an absolute
// distance (a share of the whole model's size), so thin fins, gear and small parts keep their
// shape while the big, dense skins lose the most triangles. `tol` grows until the budget is met.
const previewOut = opt('--preview')
if (previewOut) {
  const budget = Number(opt('--preview-tris') ?? 40000)
  const modelSize = new THREE.Box3()
  for (const node of root.listNodes()) if (node.getMesh()) modelSize.union(meshBox(node))
  const diag = modelSize.getSize(new THREE.Vector3()).length()
  let share = Number(opt('--preview-error') ?? 0.0012)
  let preview = cloneDocument(doc)
  // Walk-around details (lights, probes, dischargers) are too small to see on the fleet page.
  const dropDetails = (d: Document) => {
    const drop = (n: Node) => {
      for (const c of n.listChildren()) drop(c)
      n.dispose()
    }
    for (const n of d.getRoot().listNodes()) {
      const name = n.getName()
      if (n.isDisposed()) continue
      // Engines built in code are part of the aircraft's outline: only their small fittings go.
      if (name === 'walkaround-details') for (const c of n.listChildren()) {
        if (!/^(genx|ge90|fit|cfm)-/.test(c.getName()) || /-(joints|probe|drain|vent|spiral|vanes|guide-vanes|core-inlet|fan-edges|antennas|wipers|ice-detector)$/.test(c.getName())) drop(c)
      }
      if (/^cfm-[12]-latch-/.test(name)) drop(n)
    }
  }
  for (let pass = 0; pass < 10; pass++) {
    preview = cloneDocument(doc)
    dropDetails(preview)
    await preview.transform(prune())
    const done = new Set<Primitive>()
    for (const node of preview.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      const e = new THREE.Vector3()
      const scale = new THREE.Vector3()
      worldMatrix(node).decompose(e, new THREE.Quaternion(), scale)
      const s = Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z))
      for (const prim of mesh.listPrimitives()) {
        if (done.has(prim) || prim.getMode() !== 4 || !prim.getIndices() || triCount(prim) < 48) continue
        done.add(prim)
        const pos = prim.getAttribute('POSITION')!
        const lo = pos.getMin([]), hi = pos.getMax([])
        // meshoptimizer measures error against the primitive's largest local extent.
        const extent = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * s
        if (!(extent > 0)) continue
        const rel = Math.min(0.3, (share * diag) / extent)
        simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: 0, error: rel })
        // Parts smaller than the tolerance can collapse to nothing: they would not show anyway.
        if (!prim.getIndices() || prim.getIndices()!.getCount() < 3) prim.dispose()
      }
    }
    for (const mesh of preview.getRoot().listMeshes()) if (!mesh.listPrimitives().length) mesh.dispose()
    const tris = totalTris(preview)
    if (tris <= budget * 1.04 || pass === 9) {
      console.log(`preview    error ${(share * diag).toFixed(3)} model units (${(share * 100).toFixed(2)}% of the diagonal)`)
      break
    }
    share *= Math.min(1.6, Math.max(1.12, Math.sqrt(tris / budget)))
  }
  if (reweld) creaseNormals(preview)
  // A preview is seen small: textures at 1024 px at most.
  const maxPreviewTex = Number(opt('--preview-texture-size') ?? 1024)
  const ptex = preview.getRoot().listTextures()
  if (ptex.length) {
    const tmp = mkdtempSync(joinPath(tmpdir(), 'ptex-'))
    try {
      for (const [i, tex] of ptex.entries()) {
        const img = tex.getImage()
        const size = tex.getSize() ?? [0, 0]
        const scale = maxPreviewTex / Math.max(size[0], size[1], 1)
        if (!img || scale >= 1) continue
        const src = joinPath(tmp, `p${i}.webp`)
        const out = joinPath(tmp, `p${i}-s.webp`)
        writeFileSync(src, img)
        execFileSync('cwebp', ['-quiet', '-q', '82', '-alpha_q', '88', '-m', '6', '-resize', String(Math.round(size[0] * scale)), String(Math.round(size[1] * scale)), src, '-o', out])
        tex.setImage(new Uint8Array(readFileSync(out))).setMimeType('image/webp')
      }
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  }
  await preview.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
  await io.write(previewOut, preview)
  report('preview', preview)
  console.log(`  → ${previewOut}  ${(statSync(previewOut).size / 1e6).toFixed(2)} MB`)
}

if (has('--preview-only')) process.exit(0)

if (reweld) creaseNormals(doc)
if (smoothId && RELAX[smoothId]) relaxNormals(doc, frameMatrix(JSON.parse(readFileSync(opt('--frame')!, 'utf8')).frame), RELAX[smoothId])
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: Number(opt('--quantize') ?? 14) }))
await io.write(output, doc)
report('output', doc)
console.log(`  → ${output}  ${(statSync(output).size / 1e6).toFixed(2)} MB`)
