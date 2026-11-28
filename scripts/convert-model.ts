/**
 * Turns a downloaded source that is not a ready glTF into assets-src/<id>/source.glb,
 * which then goes through optimize-model like every other model.
 *
 *   npm run convert-model -- aw139     # FlightGear AC3D: airframe + rotor heads + blades
 *
 * The recipes below are the record of every choice made (what is left out, how
 * the parts are assembled, how the paint is neutralised).
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { PNG } from 'pngjs'
import * as THREE from 'three'
import { fgOffset, readAc } from './lib/ac3d.ts'
import { writeGlb } from './lib/threeToGltf.ts'

const root = resolve(import.meta.dirname, '..')
const src = (id: string, ...p: string[]) => join(root, 'assets-src', id, ...p)
const sources = JSON.parse(readFileSync(join(root, 'scripts/model-sources.json'), 'utf8')).models as Record<string, Record<string, string>>
const credit = (id: string) => ({ title: sources[id].title, author: sources[id].author, license: sources[id].license, source: sources[id].original })

/**
 * Neutral white paint from a grey livery: neutral greys between the window dark
 * (22) and the paint grey (~101) are stretched up to white, keeping their order
 * so anti-aliased edges stay smooth; colours and light greys are left alone.
 */
function whiteFromGrey(data: Buffer) {
  const png = PNG.sync.read(data)
  const d = png.data
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]
    if (Math.max(r, g, b) - Math.min(r, g, b) > 10) continue
    const v = (r + g + b) / 3
    let out = v
    if (v >= 22 && v < 80) out = 22 + ((v - 22) / 58) * (228 - 22)
    else if (v >= 80 && v <= 115) out = 228 + ((v - 80) / 35) * 14
    else continue
    d[i] = Math.round(out)
    d[i + 1] = Math.round(out + 1)
    d[i + 2] = Math.round(out + 4)
  }
  return PNG.sync.write(png)
}

/** Saturated blue (the rotor-head panels of a reused FG texture sheet) becomes gunmetal, like a real AW139 head. */
function gunmetalFromBlue(data: Buffer) {
  const png = PNG.sync.read(data)
  const d = png.data
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2]
    if (b > r + 60 && b > g + 30) {
      const shade = (b - 180) * 0.12
      d[i] = 74 + shade
      d[i + 1] = 79 + shade
      d[i + 2] = 87 + shade
    }
  }
  return PNG.sync.write(png)
}

async function aw139() {
  const M = src('aw139', 'Models')
  const greyLivery = readFileSync(join(M, 'Liveries/Grey.png'))
  const paint = (file: string, data: Buffer) => (file === 'defaultaw139ext.png' ? whiteFromGrey(greyLivery) : data)
  const group = new THREE.Group()

  // Airframe in the default civil fit: short nose, no mission kit (floats, hoist,
  // FLIR, wire cutters, IR suppressors, armament, rafts, particle separators).
  group.add(
    readAc(join(M, 'AW139.ac'), {
      exclude:
        /^(FLIR|wire_cutter.*|longnose|radome|winch|crochet|Hook|Floats|Emergency_Floats|EAPS|Plate(Front|L|R)|antenna[123]|HIRSS|Raft_.*|Countermeasures|Supports)$/,
      texture: paint,
    }),
  )

  // Main rotor head (mainrotor.xml at FG 0, 0, 1.70) and five blades at 72° steps (blade1..5.xml).
  const main = new THREE.Group()
  main.applyMatrix4(fgOffset({ z: 1.7 }))
  const hub = (file: string, data: Buffer) => (file === 'aw139ext.png' ? gunmetalFromBlue(data) : data)
  main.add(readAc(join(M, 'main-rotor/main-rotor.ac'), { prefix: 'main-rotor-', texture: hub }))
  for (const [k, heading] of [0, 288, 216, 144, 72].entries()) {
    // A blade is four segments (blade, blade2..4) that FG droops in steps for coning; propblur/propdisc are
    // the motion-blur stand-ins it swaps in by rpm, left out here.
    const blade = readAc(join(M, 'main-rotor/blade-assemb.ac'), { keep: /^(blade[234]?|blade-rod|blade-base)$/, prefix: `main-rotor-blade${k + 1}-`, texture: hub })
    blade.applyMatrix4(fgOffset({ heading }))
    main.add(blade)
  }
  group.add(main)

  // Tail rotor (tailrotor.xml at FG 8.821, 0.417, 1.877, rolled 14°) with four blades at 90° steps.
  const tail = new THREE.Group()
  tail.applyMatrix4(fgOffset({ x: 8.821, y: 0.417, z: 1.877, roll: 14 }))
  tail.add(readAc(join(M, 'tailrotor/tailrotor.ac'), { prefix: 'tail-rotor-' }))
  for (const [k, pitch] of [0, 90, 180, 270].entries()) {
    const blade = readAc(join(M, 'tailrotor/blade.ac'), { keep: /^blade$/, prefix: `tail-rotor-blade${k + 1}-` })
    blade.applyMatrix4(fgOffset({ y: 0.015, pitch }))
    tail.add(blade)
  }
  group.add(tail)

  // The FlightGear airframe has no air data probes: the two pitot probes on the upper nose are added here,
  // an L-shaped strut and a forward-pointing heated head on each side. Points are in the aircraft frame
  // (aircraft.json: this model sits 4.18 m aft and 2.11 m up from the frame origin).
  const metal = new THREE.MeshStandardMaterial({ name: 'probe', color: '#d8dce1', roughness: 0.22, metalness: 1 })
  const toModel = new THREE.Vector3(-4.18, -2.11, 0)
  const rod = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
    const g = new THREE.CylinderGeometry(r, r, a.distanceTo(b), 12)
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()))
    const mid = a.clone().add(b).multiplyScalar(0.5).add(toModel)
    g.translate(mid.x, mid.y, mid.z)
    return g
  }
  for (const side of [1, -1]) {
    const base = new THREE.Vector3(0.6, 1.45, side * 0.55)
    const elbow = base.clone().add(new THREE.Vector3(0.01, 0.03, side * 0.05))
    for (const g of [rod(base, elbow, 0.011), rod(elbow, elbow.clone().add(new THREE.Vector3(-0.13, 0, 0)), 0.009)]) {
      const m = new THREE.Mesh(g, metal)
      m.name = 'air-data-probes'
      group.add(m)
    }
  }

  await writeGlb(group, src('aw139', 'source.glb'), credit('aw139'))
}

const id = process.argv[2]
if (id === 'aw139') await aw139()
else {
  console.error('usage: npm run convert-model -- aw139')
  process.exit(1)
}
console.log(`wrote assets-src/${id}/source.glb`)
