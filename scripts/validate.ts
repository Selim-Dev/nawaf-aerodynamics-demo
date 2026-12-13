/**
 * Checks every aircraft's data files before a build (npm run validate).
 *
 *  - each JSON file matches its schema (src/data/schema.ts)
 *  - every part id referenced in mapping/systems exists in parts.json
 *  - part ids are unique; every part has text in both languages
 *  - mesh names in mapping.json exist in the model (GLB or placeholder)
 *  - media files, posters, preview models and route endpoints resolve
 *  - panels sit on a surface the aircraft has; spinning parts exist
 *
 * Aircraft marked "draft": true are skipped (they never ship); pass --drafts
 * to check them too while they are being written.
 *
 * Exit code 1 on any error, so `npm run build` stops before shipping bad data.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { AircraftFile, FiguresFile, MappingFile, PartsFile, SystemsFile } from '../src/data/schema.ts'
import { PLACEHOLDER_MESH_NAMES } from '../src/scene/placeholderNames.ts'

const root = resolve(import.meta.dirname, '..')
const includeDrafts = process.argv.includes('--drafts')
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'))
const dataDir = join(root, 'src/data/aircraft')
let errors = 0
let warnings = 0
const err = (where: string, msg: string) => {
  errors++
  console.error(`  ✗ ${where}: ${msg}`)
}
const warn = (where: string, msg: string) => {
  warnings++
  console.warn(`  ! ${where}: ${msg}`)
}

function load<T>(file: string, schema: { safeParse: (x: unknown) => { success: boolean; data?: T; error?: { issues: { path: PropertyKey[]; message: string }[] } } }) {
  if (!existsSync(file)) {
    err(file, 'missing')
    return undefined
  }
  let json: unknown
  try {
    json = JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    err(file, `not valid JSON: ${(e as Error).message}`)
    return undefined
  }
  const r = schema.safeParse(json)
  if (!r.success) {
    for (const i of r.error!.issues) err(file.replace(root, '.'), `${i.path.join('.') || '(root)'}: ${i.message}`)
    return undefined
  }
  return r.data
}

/** Node and mesh names from a .glb file's JSON chunk. */
function glbNames(file: string, materials: Set<string>): Set<string> {
  const buf = readFileSync(file)
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('not a GLB file')
  const jsonLen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
  const names = new Set<string>()
  for (const n of gltf.nodes ?? []) if (n.name) names.add(n.name)
  for (const m of gltf.meshes ?? []) if (m.name) names.add(m.name)
  for (const m of gltf.materials ?? []) if (m.name) materials.add(m.name)
  return names
}

for (const dir of readdirSync(dataDir, { withFileTypes: true }).filter((d) => d.isDirectory() && (!only.length || only.includes(d.name)))) {
  const base = join(dataDir, dir.name)
  const draft = (() => {
    try {
      return JSON.parse(readFileSync(join(base, 'aircraft.json'), 'utf8')).draft === true
    } catch {
      return false
    }
  })()
  if (draft && !includeDrafts) {
    console.log(`\n${dir.name}  (draft: skipped, it is not part of the build)`)
    continue
  }
  console.log(`\n${dir.name}${draft ? '  (draft)' : ''}`)
  const aircraft = load(join(base, 'aircraft.json'), AircraftFile)
  const parts = load(join(base, 'parts.json'), PartsFile)
  const mapping = load(join(base, 'mapping.json'), MappingFile)
  const systems = load(join(base, 'systems.json'), SystemsFile)
  const figureFile = join(base, 'figures.json')
  const figures = existsSync(figureFile) ? load(figureFile, FiguresFile) : {}
  if (!aircraft || !parts || !mapping || !systems) continue

  const ids = new Set<string>()
  for (const p of parts.parts) {
    if (ids.has(p.id)) err('parts.json', `duplicate part id "${p.id}"`)
    ids.add(p.id)
    if (p.details.en.length !== p.details.ar.length)
      warn('parts.json', `"${p.id}" has ${p.details.en.length} English and ${p.details.ar.length} Arabic paragraphs`)
    for (const m of p.media ?? [])
      if (m.type !== 'youtube' && !/^https?:/.test(m.src) && !existsSync(join(root, 'public', m.src)))
        err('parts.json', `"${p.id}" media file public/${m.src} not found`)
  }
  const systemIds = new Set(systems.systems.map((s) => s.id))
  for (const media of Object.values(figures ?? {})) {
    for (const file of [media.src, media.preview, media.source?.pageFile]) {
      if (file && !/^https?:/.test(file) && !existsSync(join(root, 'public', file))) err('figures.json', `missing figure asset ${file}`)
    }
  }
  for (const part of parts.parts) {
    const targets = [...(part.related ?? [])]
    // The reader uses the source URL to select thumbnail, zoom and Back state.
    const inlineSources = (part.media ?? []).map((media) => media.src)
    const mediaSources = new Set(inlineSources)
    if (mediaSources.size !== inlineSources.length) err('parts.json', `"${part.id}" repeats an inline media source`)
    for (const ref of part.figures ?? []) {
      if (!figures?.[ref.id]) err('parts.json', `"${part.id}" references missing figure "${ref.id}"`)
      const figure = figures?.[ref.id]
      if (figure) {
        if (mediaSources.has(figure.src)) err('parts.json', `"${part.id}" repeats the gallery source for "${ref.id}"`)
        mediaSources.add(figure.src)
      }
      const named = ref.calloutSet && figure?.calloutSets?.[ref.calloutSet]
      if (ref.calloutSet && (!named || ref.callouts)) err('parts.json', `"${part.id}" needs one defined callout set for "${ref.id}"`)
      const callouts = ref.callouts ?? (named || figure?.callouts) ?? []
      targets.push(...callouts)
      for (const callout of callouts) {
        const destination = parts.parts.find((p) => p.id === callout.partId)
        if (callout.exterior && (callout.system || destination?.kind !== 'exterior'))
          err('parts.json', `"${ref.id}" requests an exterior view of "${callout.partId}" with an incompatible part or system`)
        if (callout.destinationFigure && !destination?.figures?.some((f) => f.id === callout.destinationFigure))
          err('parts.json', `"${ref.id}" requests figure "${callout.destinationFigure}" outside the gallery of "${callout.partId}"`)
      }
      if (ref.locateHere && ref.locateAt) err('parts.json', `"${part.id}" specifies two destinations for "${ref.id}"`)
      const location = ref.locateAt ?? figure?.modelLocation
      if (location && 'partId' in location) targets.push(location)
    }
    for (const target of targets) {
      if (!ids.has(target.partId)) err('parts.json', `"${part.id}" links to missing part "${target.partId}"`)
      if (target.system) {
        const layer = systems.systems.find((s) => s.id === target.system)
        if (!layer || ![...layer.components, ...layer.routes].some((c) => c.partId === target.partId) && !layer.topics?.includes(target.partId))
          err('parts.json', `"${target.partId}" is absent from destination layer "${target.system}"`)
      }
    }
  }
  for (const p of parts.parts) {
    if (!systemIds.has(p.system)) err('parts.json', `"${p.id}" uses unknown system "${p.system}"`)
    for (const landmark of p.inspectionLandmarks ?? []) {
      if (!mapping.entries.some((entry) => entry.partId === landmark))
        err('parts.json', `"${p.id}" names unmapped inspection landmark "${landmark}"`)
    }
    if (p.members && !systems.systems.some((s) => s.topics?.includes(p.id))) {
      err('parts.json', `assembly "${p.id}" needs a system topic for its selectable members`)
    }
  }

  const known = (where: string, id: string) => {
    if (!ids.has(id)) err(where, `part "${id}" is not in parts.json`)
  }
  known('mapping.json fallback', mapping.fallback)
  if (aircraft.dimensionsPart) known('aircraft.json dimensionsPart', aircraft.dimensionsPart)

  let modelNames: Set<string> | null = null
  const materialNames = new Set<string>()
  if (aircraft.model === 'placeholder') modelNames = new Set(PLACEHOLDER_MESH_NAMES)
  else {
    const glb = join(root, 'public', aircraft.model)
    if (!existsSync(glb)) err('aircraft.json', `model public/${aircraft.model} not found`)
    else if (glb.endsWith('.glb')) modelNames = glbNames(glb, materialNames)
    else warn('aircraft.json', 'mesh names are only checked for .glb models')
  }

  for (const [key, file] of [['poster', aircraft.poster], ['preview', aircraft.preview]] as const)
    if (file && !existsSync(join(root, 'public', file))) (draft ? warn : err)('aircraft.json', `${key} public/${file} not found`)
  for (const spin of aircraft.animations ?? []) known('aircraft.json animations', spin.partId)

  const mapped = new Set<string>()
  for (const e of mapping.entries) {
    known('mapping.json', e.partId)
    mapped.add(e.partId)
    if (e.openForInspection) {
      const pose = e.openForInspection
      for (const name of pose.movingMeshes ?? []) {
        if (!e.meshes?.includes(name)) err('mapping.json', `"${e.partId}" opens an unregistered mesh "${name}"`)
      }
      const layer = systems.systems.find((s) => s.id === pose.system)
      for (const id of pose.selections) {
        if (!layer?.components.some((c) => c.partId === id) && !layer?.routes.some((r) => r.partId === id))
          err('mapping.json', `"${e.partId}" opens for "${id}", which is absent from "${pose.system}"`)
      }
    }
    if (e.exteriorFitting) {
      const opening = e.volumes?.[0]
      const topic = parts.parts.find((p) => p.id === e.exteriorFitting)
      const solids = systems.systems.find((s) => s.id === topic?.system)?.components.filter((c) => c.partId === topic?.id || topic?.members?.includes(c.partId))
      if (e.volumes?.length !== 1 || opening?.shape !== 'box' || !opening.meshes?.length || opening.mirror || e.meshes?.length)
        err('mapping.json', e.partId + ' requires a single oriented box cut from named skin meshes')
      if (!solids?.some((c) => c.color && !c.image) || solids.some((c) => !c.position || c.mirror || c.side === 'starboard' || c.style ||
          (c.image ? !['plate', 'disc'].includes(c.shape) : !c.color || ['panel', 'seats'].includes(c.shape))))
        err('mapping.json', e.partId + ' requires positioned, individually finished solids with optional photographed faces')
    }
    for (const n of e.meshes ?? []) if (modelNames && !modelNames.has(n)) err('mapping.json', `"${e.partId}" names mesh "${n}", which is not in the model`)
    for (const v of e.volumes ?? []) {
      if (v.outline) {
        const outline = v.outline
        const convex = outline.every(([x, y], i) => {
          const [nx, ny] = outline[(i + 1) % outline.length]
          if (nx === x && ny === y) return false
          return outline.every(([px, py], j) => j === i || j === (i + 1) % outline.length || (nx - x) * (py - y) - (ny - y) * (px - x) > 0)
        })
        if (v.shape !== 'box' || !convex || e.exteriorFitting)
          err('mapping.json', e.partId + ' needs a convex counterclockwise outline on a skin selection box')
      }
      if (v.materials && !v.meshes?.length) err('mapping.json', `"${e.partId}" needs a mesh for its material selection`)
      for (const m of v.materials ?? []) if (materialNames.size && !materialNames.has(m)) err('mapping.json', `"${e.partId}" refers to unknown material "${m}"`)
      for (const n of v.meshes ?? []) if (modelNames && !modelNames.has(n)) err('mapping.json', `a volume of "${e.partId}" names object "${n}", which is not in the model`)
    }
    for (const member of e.members ?? [])
      if (member === e.partId || !mapping.entries.some((entry) => entry.partId === member && (entry.meshes?.length || entry.volumes?.length)))
        err('mapping.json', 'Invalid exterior member ' + member + ' of ' + e.partId)
    if (!e.meshes?.length && !e.volumes?.length && !e.members?.length && e.partId !== mapping.fallback)
      warn('mapping.json', `"${e.partId}" has no meshes and no volumes, so nothing will be assigned to it`)
  }

  const inSystems = new Set<string>()
  for (const s of systems.systems) {
    for (const topic of s.topics ?? []) {
      known(`systems.json ${s.id} topic`, topic)
      inSystems.add(topic)
      for (const member of parts.parts.find((p) => p.id === topic)?.members ?? []) {
        if (member === topic || (!s.components.some((c) => c.partId === member) && !s.routes.some((r) => r.partId === member))) {
          err(`systems.json ${s.id}`, `assembly "${topic}" has no drawn member "${member}"`)
        }
      }
    }
    const comps = new Set<string>()
    for (const c of s.components) {
      known(`systems.json ${s.id}`, c.partId)
      if (c.reservoirSection && c.model !== 'hydraulic-reservoir-a320')
        err(`systems.json ${s.id}`, `invalid reservoir section on "${c.partId}"`)
      for (const file of [c.image, c.inspectionImage]) {
        if (file && !existsSync(join(root, 'public', file))) err(`systems.json ${s.id}`, `missing component illustration ${file}`)
      }
      if (c.shape === 'panel' && c.surface && !aircraft.surfaces[c.surface])
        err(`systems.json ${s.id}`, `"${c.partId}" is a panel on the ${c.surface}, which this aircraft does not have`)
      comps.add(c.partId)
      inSystems.add(c.partId)
      if (c.circuit && !s.circuits?.some((k) => k.id === c.circuit)) err(`systems.json ${s.id}`, `"${c.partId}" uses unknown circuit "${c.circuit}"`)
    }
    const drawn = new Set(comps)
    for (const route of s.routes) if (route.partId) drawn.add(route.partId)
    for (const part of parts.parts) {
      if (part.system !== s.id || !part.inspectionNeighbors) continue
      for (const id of part.inspectionNeighbors) {
        if (id === part.id || !comps.has(id))
          err(`systems.json ${s.id}`, `invalid inspection neighbour "${id}" for "${part.id}"`)
      }
    }
    // Independent inspections may remove the same cover (e.g. an LD3 obscuring
    // the floor rails or displaced by a crew rest). An exposed part must belong
    // to just one pose, or another pose could hide the selected target.
    const poseCovers = new Set<string>()
    const poseTargets = new Set<string>()
    for (const pose of s.inspectionPoses ?? []) {
      const covers = typeof pose.cover === 'string' ? [pose.cover] : pose.cover
      for (const id of pose.context ?? []) {
        if (!comps.has(id) || covers.includes(id))
          err(`systems.json ${s.id}`, `invalid inspection context "${id}" for "${pose.cover}"`)
      }
      const localCovers = new Set<string>()
      for (const id of covers) {
        if (!drawn.has(id)) err(`systems.json ${s.id}`, `inspection pose has no part "${id}"`)
        if (localCovers.has(id) || poseTargets.has(id)) err(`systems.json ${s.id}`, `duplicate inspection pose member "${id}"`)
        localCovers.add(id)
        poseCovers.add(id)
      }
      for (const id of pose.exposed) {
        if (!drawn.has(id)) err(`systems.json ${s.id}`, `inspection pose has no part "${id}"`)
        if (poseTargets.has(id) || poseCovers.has(id)) err(`systems.json ${s.id}`, `duplicate inspection pose member "${id}"`)
        poseTargets.add(id)
      }
    }
    for (const c of s.components) {
      for (const reference of [c.contextPart, c.alternativeTo]) {
        if (reference && (reference === c.partId || !comps.has(reference))) {
          err(`systems.json ${s.id}`, `"${c.partId}" refers to invalid display component "${reference}"`)
        }
      }
      if (c.pickOpening && (!c.size || (c.shape !== 'bezel' && !(c.shape === 'cylinder' && c.axialProfile)))) {
        err(`systems.json ${s.id}`, `"${c.partId}" needs a sized bezel or profiled cylinder for its pickable opening`)
      }
    }
    for (const r of s.routes) {
      if (r.contextPart && (!drawn.has(r.contextPart) || r.contextPart === r.partId))
        err(`systems.json ${s.id}`, `route "${r.id}" has invalid context part "${r.contextPart}"`)
      if (r.partId) {
        known(`systems.json ${s.id}`, r.partId)
        inSystems.add(r.partId)
      }
      for (const end of [r.from, r.to])
        if (typeof end === 'string' && !comps.has(end)) err(`systems.json ${s.id}`, `route "${r.id}" ends at "${end}", which is not a component of this system`)
      if (r.circuit && !s.circuits?.some((k) => k.id === r.circuit)) err(`systems.json ${s.id}`, `route "${r.id}" uses unknown circuit "${r.circuit}"`)
    }
  }

  for (const p of parts.parts) {
    if (p.kind === 'exterior' && !mapped.has(p.id) && p.id !== mapping.fallback) warn('parts.json', `exterior part "${p.id}" is not in mapping.json`)
    if (p.kind === 'component' && !inSystems.has(p.id)) warn('parts.json', `component "${p.id}" is not drawn by any system`)
  }
  console.log(`  ${parts.parts.length} parts, ${mapping.entries.length} mapping entries, ${systems.systems.length} systems`)
}

console.log(`\n${errors} error(s), ${warnings} warning(s)`)
process.exit(errors ? 1 : 0)
