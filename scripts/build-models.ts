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
 * A320's original download is not in the manifest), a pinned, credited A320 skin from project history supports repeatable builds.
 * A preview-only build can use the already shipped model.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { wingSpanFits } from './lib/registerWingSpan.ts'

interface Recipe {
  /** Steps that write the source first (converters, the procedural builder). */
  prepare?: string[][]
  /** Walk-around details built in code on the model's skin (scripts/build-details.ts), merged with --add. */
  details?: boolean
  source: string
  flags: string[]
  /** Details are placed on the simplified skin instead of the source, so thin lines sit exactly on the delivered surface. */
  skinPass?: boolean
}

const recipes: Record<string, Recipe> = {
  // "Airbus A320-200" by fDlruosne: 738k triangles, simplified to 228k.
  // Its white paint is fully matt in the source: a clear-coated finish instead (as for the others below).
  // The CFM56 nacelles are registered in scripts/lib/a320Nacelles.ts (inlet 11.19 m, AC320 p.45); the pylon's part inside
  // the nacelle goes with them (the drop box follows the nacelle).
  a320: { source: 'assets-src/airbus-a320-200/a320-source.glb', flags: ['--a320-installations', '--exclude', '^(Cylinder\\.(017|018|037|038)|Sphere(\\.00[12])?)$', '--ratio', '0.3', '--gloss', '^Material\\.(033|051)$', '--paint', '^Material\\.042$=#d8dce1', '--strip', 'a320', '--smooth', 'a320', '--drop', '^cfm-[12]-pylon$@11.19,13.24,1,2.84,-7,7', '--preview-error', '0.001', '--quantize', '16', '--finish', 'a320'], details: true, skinPass: true },
  // Same author. Three stray cylinders lie 36 m off the left wingtip; the objects named "BL|737-8 Front
  // View_curve_*" look like blueprint leftovers but are the LEAP-1B nacelles (cowls, inlets, nozzles, plugs).
  // Cylinder.056/.057 are a pitot probe (base and tube) on each side of the nose, 9 cm above Boeing's station: they go,
  // and build-details.ts builds the documented set (D6-38A004 2.7.4: two primary pitots, the alternate, AOA, TAT).
  // The right forward door is a mirror of the left entry door: its outline and viewport inlays (Object_52, Object_54) go,
  // and scripts/lib/walkB737.ts closes their slots and draws the service door at Boeing's 4.67 m (B737_RIGHT_DOOR_BOX).
  // Object_46 is the windshield. Object_44 is its narrow perimeter trim.
  b737: { source: 'assets-src/b737/source.glb', flags: ['--exclude', '^(Cylinder\\.07[456]_13[234]|Cylinder\\.056_105|Cylinder\\.057_106)$', '--frame', 'src/data/aircraft/b737/aircraft.json', '--drop', '^Object_5[24]$@4.45,5.6,2.8,4.9,-2.5,-0.5', '--ratio', '0.78', '--max-mesh-tris', '24000', '--gloss', '^Material\\.051$', '--paint', '^Material\\.006$=glass'], details: true },
  // A flat-shaded "triangle soup" with flipped faces: re-welded, both faces drawn; the studio floor goes.
  // Its windows (cabin and flight deck) are a see-through white: tinted glass instead.
  // Its nose leg is 0.41 m short of the ground (the main wheels stand on it): the wheels, axle, piston,
  // torque links and steering collar move down to the ground and the upper cylinder follows part of the way.
  b787: {
    source: 'assets-src/b787/source.glb',
    flags: [
      '--exclude', '^(Plane_0|1PitotTube(\\.001)?_8[56]|1AOASensor_66|1AntiCollisionBeaconTop.*_49|1AntiCollisionBeaconBottom\\.001_51|Engine(Outside|Inside|Core)L_[0-9]+|EngineTurboFan(\\.001)?_[0-9]+|1Pylon_39)$', '--reweld', '35', '--close-cracks', '^1Hull_77$@0.014@^1Window_89$', '--orient', '--merge-pieces', '^1(Hull_77|PassengerDoor_84|Escape&.Hatch_69|Wingbox_90)$',
      '--ratio', '0.32', '--max-mesh-tris', '12000', '--double-sided', '--paint', '^Window$=glass',
      '--frame', 'src/data/aircraft/b787/aircraft.json',
      '--move', '^(1FrontWheel_52|1FrontLandingGear_57|1FrontLandingGear#[1-5]_[0-9]+|1FrontLandingGear\\.00[1345]_12[4-8])$@0,-0.41,0',
      '--move', '^1FrontLandingGear\\.002_125$@0,-0.25,0',
      // The source's main trucks stand 0.39 m aft of Boeing's 22.78 m wheelbase (787 ACAP Rev Q p.21: nose gear 5.41 m):
      // wheels, truck, brakes, leg, braces, springs and the leg-mounted doors (named 1MainWing.001-.003 and
      // 1Wingbox.002 in the source) move forward as one assembly. The closed inboard doors (1Wingbox.001) stay.
      '--move', '^(1RearLandingGear(FO_53|RO_54|RI_55|FI_56)|1MainWing\\.00(1_80|2_81|3_82)|1Wingbox\\.002_119|1FrontLandingGear\\.0(09_132|10_133)|Circle_146|Circle\\.001_148|Cylinder\\.0(02_97|03_103|04_106|05_107|06_108|07_104|08_109|09_110|10_117|11_120|12_138|13_139|14_142|15_143|16_144|17_145|18_147|19_149)|Cube\\.0(02_111|03_112|04_113|05_114|07_115|08_116|09_121|10_134|11_122|12_123|13_135|14_136|15_140|16_137|17_141|18_190|19_191))$@-0.39,0,0',
      // The hull and engine cowls carry the silhouette; the eight door leaves hide flush behind their outlines.
      '--cap', '^1Hull_77$@30000', '--cap', '^1PassengerDoor_84$@24000', '--cap', '^1(Escape|CargoDoor)@9000',
      // Round wheels and window frames are seen from close by; the two brake springs are drawn small.
      '--cap', '^Object_(56|61|66|71|76)$@4864', '--cap', '^Object_(57|62|67|72|77)$@2692', '--cap', '^1CockpitWindowFrame_68$@2860', '--cap', '^1Window_89$@9000', '--cap', '^Circle(\\.001)?_14[68]$@3000',
      // The nose and crown of the source are coarse (0.7 m edges).
      '--refine', '^1Hull_77$@1.6,9.4,2,9,0.2,2,12', '--preview-error', '0.0006', '--quantize', '16',
      '--cap', '^1(FlapRail|Rail)@2400',
      '--finish', 'b787',
    ],
    details: true,
    skinPass: true,
  },
  // 2.16M triangles, 1.5M of them in twelve wheels: a cap per mesh does most of the work. The source's
  // wing sits 0.31 m to the right of the fuselage centreline: it is moved back (the frame centres the rest).
  b777: {
    source: 'assets-src/b777/source.glb',
    // The main gear's actuator (Cylinder.052/.054 with the aft axle), torque links (Cube.021/.024, pins Cylinder.056/.060),
    // one brake hose each (NurbsPath.014/.022) and its ladder (Cylinder.065/.079 with the forward axle, pins Cylinder.064/.078)
    // are re-placed in scripts/lib/detailB777.ts (buildB777Gear), and so are the engine struts and nacelle chines (Cube.006/.008,
    // Cube.002/.004), with the nacelle slimmed to 3.96 m and lowered to Boeing's clearance (NACELLE, buildB777Struts).
    flags: ['--exclude', '^(Cylinder\\.0(09|2[4-9]|5[246]|6[045]|7[89])|Cube\\.0(0[1-468]|1[4-9]|2[14])|NurbsPath\\.0(0[2-5]|14|22))$', '--ratio', '0.3', '--max-mesh-tris', '9000', '--gloss', '^Material\\.(001|058|008)$', '--frame', 'src/data/aircraft/b777/aircraft.json', '--move', '^wing$@0,0,0.31',
      // The source's main gear stands 0.79 m forward of Boeing's 31.22 m wheelbase (AC777 Rev G p.18, p.137): moved aft as one assembly.
      '--move', '^(Cube\\.0(21|24|28|32|34|36|37|39)|Cylinder\\.0(4[6-9]|[56][0-9]|7[0-35-9]|8[013-5])|NurbsPath\\.0(0[6-9]|1[0-9]|2[0-5]))$@0.79,0,0',
      // Track 10.97 m (p.18): each truck sideways (left, right); forward and aft axles 1.45 m and 1.48 m from the middle
      // axle (p.137): wheels and hub wires (the axles are built with the actuator). Same numbers as GEAR in detailB777.ts.
      '--move', '^(Cube\\.0(24|28|32|37|39)|Cylinder\\.0(09|4[6-9]|5[0345678]|6[14589]|7[12]|84)|NurbsPath\\.0(0[6-9]|1[0-4]|17))$@0,0,0.0209',
      '--move', '^(Cube\\.0(21|34|36)|Cylinder\\.0(5[129]|6[02367]|7[035-9]|8[0135])|NurbsPath\\.0(1[5689]|2[0-5]))$@0,0,-0.0806',
      '--move', '^(Cylinder\\.0(46|49|67|75)|NurbsPath\\.0(06|09|15|19))$@0.135,0,0',
      '--move', '^(Cylinder\\.0(48|61|73|77)|NurbsPath\\.0(08|11|18|21))$@-0.123,0,0',
      // Tyres 1.40 m apart on each axle (p.137, 55 in typ.; the source spaces them 1.30 m): each wheel with its hub wire
      // 0.051 m out from its truck's centreline (left outer and right inner +z, left inner and right outer -z).
      '--move', '^(Cylinder\\.0(4[678]|67|70|73)|NurbsPath\\.0(0[678]|1[568]))$@0,0,0.051',
      '--move', '^(Cylinder\\.0(49|50|61|7[567])|NurbsPath\\.0(09|1[01]|19|2[01]))$@0,0,-0.051',
      // Right passenger-door windows: the source has them forward of the door centre; built aft in detailB777.ts (doors pp.34-36). Only the window paint's node is cut.
      '--drop', '^Cylinder\\.001_Material\\.002_0$@6.3553,6.5059,6.0944,6.4467,-3.2,-2.5', '--drop', '^Cylinder\\.001_Material\\.002_0$@16.6770,16.8241,6.0944,6.4467,-3.2,-2.5',
      '--drop', '^Cylinder\\.001_Material\\.002_0$@32.5439,32.6910,6.0944,6.4467,-3.2,-2.5', '--drop', '^Cylinder\\.001_Material\\.002_0$@46.0105,46.1611,6.0944,6.4467,-3.2,-2.5',
      '--drop', '^Cylinder\\.001_Material\\.002_0$@59.2196,59.3702,6.0944,6.4467,-3.2,-2.5',
      // Thin joint lines (radome, crown, fairing) break up when they or the skin under them are simplified.
      '--keep', '^(Cylinder\\.(094|001|004|010|011|074)|wing)$', '--quantize', '16',
      '--finish', 'b777'],
    details: true,
  },
  // SketchUp export with 2,277 name-less nodes: merged by material, re-welded. The windshield and cabin
  // window panes are repainted as glass.
  // The flap-track fairing tails of the right wing carry a stray red (the left wing's are white): repainted
  // white.
  a330: {
    source: 'assets-src/a330/source.glb',
    flags: ['--join', '--reweld', '35', '--max-mesh-tris', '60000', '--preview-error', '0.0006', '--quantize', '16', '--frame', 'src/data/aircraft/a330/aircraft.json', '--paint', '^material_(39|33)$=glass', '--paint', '^0020_Red$=#ffffff', '--gloss', '^(material|Cor_da_Asa)$', '--strip', 'a330', '--smooth', 'a330', '--finish', 'a330'],
    details: true,
    skinPass: true,
  },
  // FlightGear AC3D, converted first (scripts/convert-model.ts).
  aw139: { prepare: [['scripts/convert-model.ts', 'aw139']], source: 'assets-src/aw139/source.glb', flags: ['--texture-size', '2048', '--gloss', '^fuselage$'], details: true },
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

function recoverA320Skin() {
  // Read the credited pre-detail build from project history. Fixed input keeps
  // quantization and raycast attachment positions repeatable across rebuilds.
  const cache = join(root, '.work', 'a320-skin.glb')
  const object = '6fa621db7d2e6870d81adcf2bb99d1813a1e02c1:public/aircraft/a320/model.glb'
  const base = existsSync(cache) ? readFileSync(cache) : execFileSync('git', ['show', object], { cwd: root, maxBuffer: 4000000 })
  if (createHash('sha256').update(base).digest('hex') !== 'aebabd5edbc276a8cc00a9dc1fdce532ac28095301f7ce606d4034e52c66ea49') {
    throw new Error('Unexpected A320 base skin. Restore .work/a320-skin.glb from ' + object)
  }
  mkdirSync(join(root, '.work'), { recursive: true })
  if (!existsSync(cache)) writeFileSync(cache, base)
  return cache
}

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
  const useFinishedSkin = existsSync(join(root, out)) && (previewOnly ||
    (wingSpanFits[id] && !existsSync(join(root, r.source))))
  if (!previewOnly) for (const step of r.prepare ?? []) node(step[0], ...step.slice(1))
  // Details are built against the shipped model's skin, then merged into the new build.
  const frameFlags = r.flags.includes('--frame') ? [] : ['--frame', `src/data/aircraft/${id}/aircraft.json`]
  const baseSkin = id === 'a320' && !previewOnly && !existsSync(join(root, r.source)) ? recoverA320Skin() : undefined
  const installationSkin = baseSkin ?? (['a320', 'a330', 'b777', 'b787'].includes(id) && existsSync(join(root, r.source)) ? join(root, r.source) : undefined)
  let detailSkin = installationSkin
  if (r.skinPass && r.details && !useFinishedSkin && installationSkin) {
    mkdirSync(join(root, '.work'), { recursive: true })
    // The A320's pinned base skin is cached under its own name.
    detailSkin = join(root, '.work', baseSkin ? `${id}-rounded.glb` : `${id}-skin.glb`)
    const drop = ['--finish', '--preview-error', ...(baseSkin ? ['--ratio'] : [])]
    const plain = r.flags.filter((f, i, all) => !drop.includes(f) && !drop.includes(all[i - 1]))
    node('scripts/optimize-model.ts', installationSkin, detailSkin, ...plain, ...frameFlags)
  }
  const skinArg = detailSkin ? ['--skin=' + detailSkin] : []
  const details = r.details && !useFinishedSkin ? (node('scripts/build-details.ts', id, ...skinArg), [...frameFlags, '--add', `assets-src/${id}/details.glb`]) : []
  if (useFinishedSkin) {
    console.log('Generating fleet preview from the delivered, registered full model')
    node('scripts/optimize-model.ts', out, join(tmpdir(), `${id}-unused.glb`), '--preview', preview, '--preview-only')
  } else if (baseSkin) {
    const retainedFlags = r.flags.filter((arg, index) => arg !== '--ratio' && r.flags[index - 1] !== '--ratio')
    node('scripts/optimize-model.ts', baseSkin, out, ...retainedFlags, ...details, '--preview', preview)
  } else if (existsSync(join(root, r.source))) {
    const registration = wingSpanFits[id] ? ['--register-span', id] : []
    node('scripts/optimize-model.ts', r.source, out, ...r.flags, ...details, ...registration, '--preview', preview, ...(previewOnly ? ['--preview-only'] : []))
  } else if (existsSync(join(root, out))) {
    // The shipped model stands in for its source: no simplification again, only the paint and the details.
    console.log(`${r.source} is missing: rebuilding from the shipped model (npm run fetch-models to get the sources)`)
    const keep = r.flags.filter((f, i, all) => !['--ratio', '--max-mesh-tris', '--reweld'].includes(f) && !['--ratio', '--max-mesh-tris'].includes(all[i - 1]))
    if (previewOnly) node('scripts/optimize-model.ts', out, join(tmpdir(), `${id}-unused.glb`), '--preview', preview, '--preview-only')
    else node('scripts/optimize-model.ts', out, out, ...keep, ...details, '--preview', preview)
  } else {
    console.error(`${r.source} is missing: run npm run fetch-models -- ${id}`)
    process.exitCode = 1
    continue
  }
  const metadataPath = join(root, 'src/data/aircraft', id, 'aircraft.json')
  const metadata = readFileSync(metadataPath, 'utf8')
  if (JSON.parse(metadata).modelRevision) {
    const revision = createHash('sha256').update(readFileSync(out)).update(readFileSync(preview)).digest('hex').slice(0, 12)
    writeFileSync(metadataPath, metadata.replace(/("modelRevision": ")[a-f0-9]+"/, (_, prefix) => prefix + revision + '"'))
  }
}
