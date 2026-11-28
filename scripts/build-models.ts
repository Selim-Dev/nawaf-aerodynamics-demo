/**
 * Rebuilds the shipped models of the fleet from their sources (dev tool):
 * public/aircraft/<id>/model.glb and the light preview.glb used by the fleet
 * page, with the exact settings each model was made with.
 *
 *   npm run fetch-models          # once: the third-party sources into assets-src/
 *   npm run build-models          # every aircraft
 *   npm run build-models -- b787 g650
 *   npm run build-models -- --preview-only    # refresh only the previews
 *
 * Mesh names never change (mapping.json depends on them), so a rebuild with
 * the same settings gives the same parts. When a source is missing (the
 * A320's original download is not in the manifest), the preview is made from
 * the shipped model instead and the shipped model is left alone.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

interface Recipe {
  /** Steps that write the source first (converters, the procedural builder). */
  prepare?: string[][]
  /** Walk-around details built in code on the model's skin (scripts/build-details.ts), merged with --add. */
  details?: boolean
  source: string
  flags: string[]
}

const recipes: Record<string, Recipe> = {
  // "Airbus A320-200" by fDlruosne: 738k triangles, simplified to 228k.
  // Its white paint is fully matt in the source: a clear-coated finish instead (as for the others below).
  a320: { source: 'assets-src/airbus-a320-200/a320-source.glb', flags: ['--ratio', '0.3', '--gloss', '^Material\\.(033|051)$'], details: true },
  // Same author. Three stray cylinders lie 36 m off the left wingtip; the objects named "BL|737-8 Front
  // View_curve_*" look like blueprint leftovers but are the LEAP-1B nacelles (cowls, inlets, nozzles, plugs).
  b737: { source: 'assets-src/b737/source.glb', flags: ['--exclude', '^Cylinder\\.07[456]_13[234]$', '--ratio', '0.78', '--max-mesh-tris', '24000', '--gloss', '^Material\\.051$'], details: true },
  // A flat-shaded "triangle soup" with flipped faces: re-welded, both faces drawn; the studio floor goes.
  // Its windows (cabin and flight deck) are a see-through white: tinted glass instead.
  // Its nose leg is 0.41 m short of the ground (the main wheels stand on it): the wheels, axle, piston,
  // torque links and steering collar move down to the ground and the upper cylinder follows part of the way.
  b787: {
    source: 'assets-src/b787/source.glb',
    flags: [
      '--exclude', '^Plane_0$', '--reweld', '35', '--ratio', '0.32', '--max-mesh-tris', '12000', '--double-sided', '--paint', '^Window$=glass',
      '--frame', 'src/data/aircraft/b787/aircraft.json',
      '--move', '^(1FrontWheel_52|1FrontLandingGear_57|1FrontLandingGear#[1-5]_[0-9]+|1FrontLandingGear\\.00[1345]_12[4-8])$@0,-0.41,0',
      '--move', '^1FrontLandingGear\\.002_125$@0,-0.25,0',
    ],
    details: true,
  },
  // 2.16M triangles, 1.5M of them in twelve wheels: a cap per mesh does most of the work. The source's
  // wing sits 0.31 m to the right of the fuselage centreline: it is moved back (the frame centres the rest).
  b777: {
    source: 'assets-src/b777/source.glb',
    flags: ['--ratio', '0.3', '--max-mesh-tris', '9000', '--gloss', '^Material\\.(001|058|008)$', '--frame', 'src/data/aircraft/b777/aircraft.json', '--move', '^wing$@0,0,0.31'],
    details: true,
  },
  // SketchUp export with 2,277 name-less nodes: merged by material, re-welded. The windshield shares a
  // matt grey with the engines and gear, so it is cut out by region; the cabin window strips are repainted.
  // The flap-track fairing tails of the right wing carry a stray red (the left wing's are white): repainted
  // white.
  a330: {
    source: 'assets-src/a330/source.glb',
    flags: ['--join', '--reweld', '35', '--ratio', '0.7', '--max-mesh-tris', '30000', '--frame', 'src/data/aircraft/a330/aircraft.json', '--glass', '@^(material_8|Derrick_Pager)$@2.2,5.6,4.0,5.9,-2.3,2.3', '--paint', '^material_(39|33)$=glass', '--paint', '^0020_Red$=#ffffff', '--gloss', '^(material|Cor_da_Asa)$'],
    details: true,
  },
  // FlightGear AC3D, converted first (scripts/convert-model.ts).
  aw139: { prepare: [['scripts/convert-model.ts', 'aw139']], source: 'assets-src/aw139/source.glb', flags: ['--texture-size', '2048', '--gloss', '^fuselage$'] },
  // Built in code; the livery texture is kept at full size.
  g650: { prepare: [['scripts/build-gulfstream.ts', 'g650']], source: 'assets-src/g650/source.glb', flags: ['--texture-size', '4096'], details: true },
  g500: { prepare: [['scripts/build-gulfstream.ts', 'g500']], source: 'assets-src/g500/source.glb', flags: ['--texture-size', '4096'], details: true },
}

const root = resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const previewOnly = args.includes('--preview-only')
const wanted = args.filter((a) => !a.startsWith('--'))
const ids = wanted.length ? wanted : Object.keys(recipes)
const node = (script: string, ...rest: string[]) => execFileSync('node', [join(root, script), ...rest], { cwd: root, stdio: 'inherit' })

for (const id of ids) {
  const r = recipes[id]
  if (!r) {
    console.error(`unknown aircraft "${id}" (known: ${Object.keys(recipes).join(', ')})`)
    process.exitCode = 1
    continue
  }
  console.log(`\n=== ${id}`)
  const out = `public/aircraft/${id}/model.glb`
  const preview = `public/aircraft/${id}/preview.glb`
  if (!previewOnly) for (const step of r.prepare ?? []) node(step[0], ...step.slice(1))
  // Details are built against the shipped model's skin, then merged into the new build.
  const frameFlags = r.flags.includes('--frame') ? [] : ['--frame', `src/data/aircraft/${id}/aircraft.json`]
  const details = r.details && !previewOnly ? (node('scripts/build-details.ts', id), [...frameFlags, '--add', `assets-src/${id}/details.glb`]) : []
  if (existsSync(join(root, r.source))) {
    node('scripts/optimize-model.ts', r.source, out, ...r.flags, ...details, '--preview', preview, ...(previewOnly ? ['--preview-only'] : []))
  } else if (existsSync(join(root, out))) {
    // The shipped model stands in for its source: no simplification again, only the paint and the details.
    console.log(`${r.source} is missing: rebuilding from the shipped model (npm run fetch-models to get the sources)`)
    const keep = r.flags.filter((f, i, all) => !['--ratio', '--max-mesh-tris', '--reweld'].includes(f) && !['--ratio', '--max-mesh-tris'].includes(all[i - 1]))
    if (previewOnly) node('scripts/optimize-model.ts', out, join(tmpdir(), `${id}-unused.glb`), '--preview', preview, '--preview-only')
    else node('scripts/optimize-model.ts', out, out, ...keep, ...details, '--preview', preview)
  } else {
    console.error(`${r.source} is missing: run npm run fetch-models -- ${id}`)
    process.exitCode = 1
  }
}
