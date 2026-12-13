/**
 * Walk-around details the downloaded airliner models lack, built in code on their real skin
 * (dev tool). Each item is placed by casting rays at the shipped model in the aircraft frame,
 * so a light sits on the wingtip's leading edge and a static discharger on the real trailing edge.
 *
 *   node scripts/build-details.ts a320 b737      # writes assets-src/<id>/details.glb
 *   node scripts/build-details.ts b777 --survey  # lists bumps on the crown and belly (antennas, beacons)
 *
 * build-models merges details.glb into model.glb (optimize-model --add): the meshes are named by
 * part id (exterior-lights, static-dischargers, air-data-probes), so mapping.json maps them by name.
 *
 * The aircraft data and figure captions identify the specific installation plates. Details
 * without measured installation dimensions retain their representative placement:
 * - static dischargers on the wingtips and winglets, ailerons, elevators, tailplane tips, rudder and fin tip
 *   (an A320neo carries 33: five per wingtip, four per aileron, four per elevator, one per tailplane tip,
 *   three on the rudder and one on the fin tip);
 * - red (left) and green (right) position lights and white strobes at the wingtips, white aft position
 *   lights at the wingtip trailing edges, a white strobe on the tail cone, the lower red beacon where the
 *   source only has the upper one, logo lights on the tailplane, wing scan lights on the fuselage and the
 *   landing lights. The A320 uses a retractable installation. The A330-900 marks the wing-root
 *   lamp face from the planning sheet. The 787 uses two landing optics and one turnoff optic per root.
 * - air data probes where the source has none: pitot probes, angle-of-attack vanes and TAT probes, and on the 737
 *   the two elevator feel pitot probes on the fin.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { frameMatrix, readDoc, worldMatrix } from './lib/gltf.ts'
import { writeGlb } from './lib/threeToGltf.ts'
import { buildA320AirData, restoreA320StaticSurround } from './lib/a320AirData.ts'
import { fitWingStation, wingSpanFits } from './lib/registerWingSpan.ts'
import { build787WingLights } from './lib/b787WingLights.ts'
import { strippedNode } from './lib/detailStrip.ts'
import { Collector, edgeLens } from './lib/detailAirbusKit.ts'
import { a330TipWindow } from './lib/detailA330Wing.ts'
import { buildA330Exterior } from './lib/detailA330.ts'
import { buildA320Exterior, buildA320Windows } from './lib/detailA320.ts'
import { buildB787Engines, buildB787Skin } from './lib/detailB787.ts'
import { buildB777Engines, buildB777Skin } from './lib/detailB777.ts'
import { buildA320Walkaround } from './lib/walkA320.ts'
import { buildB777Walkaround } from './lib/walkB777.ts'
import { buildB787Walk } from './lib/walkB787.ts'
import { buildA330Walk } from './lib/walkA330.ts'
import { buildB737ServiceDoor, buildB737Walkaround } from './lib/walkB737.ts'
import { buildG650Walkaround } from './lib/walkG650.ts'
import { buildAW139Walkaround } from './lib/walkAW139.ts'
import { buildG500Walkaround } from './lib/walkG500.ts'

const root = resolve(import.meta.dirname, '..')
type V3 = [number, number, number]

interface Surface {
  rootLE: V3
  rootChord: number
  tipLE: V3
  tipChord: number
}

interface Config {
  /** Wingtip device: heights (m) of its trailing-edge dischargers above (+) or below (-) the wingtip. */
  tipDevice?: number[]
  /** Dischargers on the main wing trailing edge near the tip (count), and along the ailerons (count, span share from-to). */
  tipWicks: number
  aileron: [number, number, number]
  elevator: number
  rudder: number
  /** Span of the wing-winglet junction, where the tip lights and the tip dischargers sit (default: the outermost tip). */
  junction?: number
  /** Lights to build (false when the source or the procedural builder already has them). */
  lights?: false
  /** Which lights the source lacks. */
  lowerBeacon?: number
  landing?: 'root-le' | 'under-root' | 'rebuilt'
  /** Air data probes to build: pitots and vanes as [x, height above the fuselage axis, side (1 = left, -1 = right)]. */
  pitots?: [number, number, number][]
  vanes?: [number, number, number][]
  tat?: [number, number, number][]
  /** 737: elevator feel pitot probes on both sides of the fin, as [x, y]. */
  feelPitots?: [number, number]
  /** Joints the source shows only as a change of mesh: drawn as a thin dark line on the skin. */
  doorSeams?: { part: string; side: 1 | -1; box: [number, number, number, number]; radius: number }[]
  /** Radome joint: station on the axis height `y` (m aft of the nose) and its lean in degrees. */
  radomeSeam?: { x: number; y: number; lean: number }
}

const configs: Record<string, Config> = {
  // Wingtip fence: one discharger at the top and one at the bottom of its trailing edge.
  // The separate air-data installations use the two A320 profiles from AC320 §2-11.
  a320: {
    tipDevice: [0.36, -0.34],
    tipWicks: 3,
    aileron: [4, 0.73, 0.94],
    elevator: 4,
    rudder: 3,
    landing: 'under-root',
  },
  // Split-scimitar (AT) winglet: two on the upper blade, one on the ventral strake.
  b737: {
    tipDevice: [1.25, 2.05, -0.62],
    junction: 16.62,
    tipWicks: 2,
    aileron: [3, 0.74, 0.93],
    elevator: 3,
    rudder: 3,
    lowerBeacon: 18.2,
    landing: 'root-le',
    // Boeing 737 MAX airport planning document D6-38A004 Rev K, 2.7.4 "Sensor and Probe Locations - Forward Cabin
    // Doors: All Models" (p.2-28, PDF p.45; the same in Rev B p.2-24): primary pitots left and right, the alternate
    // pitot (right) and the AOA sensors 1.57 m aft of the nose, the TAT probe (left) 3.51 m; +0.38, +0.08, -0.15 and
    // -0.46 m from the door sill reference line, here the model's forward entry door sill (y 2.94; axis yc 3.38).
    pitots: [[1.57, -0.06, 1], [1.57, -0.06, -1], [1.57, -0.36, -1]],
    vanes: [[1.57, -0.59, 1], [1.57, -0.59, -1]],
    tat: [[3.51, -0.9, 1]],
    feelPitots: [33.2, 6.35],
  },
  // 777-300ER photos of RP-C7774 and the opposite wing show five wicks at the tip and eight on the aileron.
  // The probes, window frames and root lights are in lib/detailB777.ts.
  b777: {
    tipWicks: 5,
    aileron: [8, 0.69, 0.89],
    elevator: 4,
    rudder: 4,
    lowerBeacon: 41.5,
    landing: 'root-le',
  },
  // These have their lights (the 787's source, the Gulfstream builder): static dischargers only.
  b787: { tipWicks: 4, aileron: [4, 0.7, 0.88], elevator: 4, rudder: 4, lights: false },
  g650: { tipDevice: [0.65, 1.15], tipWicks: 2, aileron: [3, 0.72, 0.93], elevator: 3, rudder: 3, lights: false },
  g500: { tipDevice: [0.6, 1.05], tipWicks: 2, aileron: [3, 0.72, 0.93], elevator: 3, rudder: 3, lights: false },
  // Sharklet: two on its trailing edge.
  a330: {
    tipDevice: [0.9, 1.8],
    junction: 28.75,
    tipWicks: 3,
    aileron: [5, 0.68, 0.95],
    elevator: 4,
    rudder: 3,
    landing: 'rebuilt',
    lowerBeacon: 23.6,
  },
}

/** Source nodes that the delivery recipe replaces with parts built in code. */
const replaced: Record<string, RegExp> = {
  a320: /^Sphere(?:\.00[12])?$/,
  b787: /^(Engine(Outside|Inside|Core)L_|EngineTurboFan|1Pylon_39$|1PitotTube|1AOASensor)/,
  b777: /^(Cylinder\.02[4-9]$|Cube\.0(0[13]|1[4-9])$|NurbsPath\.00[2-5]$)/,
}

// ---------------------------------------------------------------- the skin, for ray casting

async function loadSkin(id: string, path: string) {
  const aircraft = JSON.parse(readFileSync(join(root, 'src/data/aircraft', id, 'aircraft.json'), 'utf8'))
  // The build recipe raycasts against the original skin, before registering its
  // merged outer wing. The authoring data already represents delivered stations.
  const originalWing = !!wingSpanFits[id] && [join(root, 'assets-src', id, 'source.glb'), join(root, '.work', `${id}-skin.glb`)].includes(resolve(path))
  if (originalWing)
    aircraft.surfaces.wing.tipLE[2] = fitWingStation(aircraft.surfaces.wing.tipLE[2], wingSpanFits[id], true)
  const frame = frameMatrix(aircraft.frame)
  const doc = await readDoc(path)
  if (id === 'a320') restoreA320StaticSurround(doc, frame)
  const positions: number[] = []
  const owner: string[] = []
  const el = [0, 0, 0]
  const v = new THREE.Vector3()
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    if (id === 'a320' && /^Cylinder\.(017|018|037|038)$/.test(node.getName())) continue
    // Objects that a rebuilt shape replaces are not skin either.
    if (originalWing && strippedNode(id, node, frame)) continue
    // Details merged by an earlier run are not skin.
    let skip = false
    for (let p: typeof node | null = node; p && !skip; p = p.getParentNode()) skip = p.getName() === 'walkaround-details' || !!replaced[id]?.test(p.getName())
    if (skip) continue
    const m = worldMatrix(node).premultiply(frame)
    // The 777 delivery recipe centres the original wing in the aircraft frame.
    // Fit tip and root optics to that same skin before merging the details.
    if (id === 'b777' && resolve(path) === join(root, 'assets-src', id, 'source.glb')) {
      for (let parent: typeof node | null = node; parent; parent = parent.getParentNode()) {
        if (parent.getName() !== 'wing') continue
        m.elements[14] += 0.31
        break
      }
    }
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const pos = prim.getAttribute('POSITION')!
      const idx = prim.getIndices()?.getArray()
      const count = idx ? idx.length : pos.getCount()
      for (let i = 0; i < count; i++) {
        pos.getElement(idx ? idx[i] : i, el)
        v.set(el[0], el[1], el[2]).applyMatrix4(m)
        positions.push(v.x, v.y, v.z)
        if (i % 3 === 0) owner.push(node.getName())
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const bvh = new MeshBVH(geometry)
  const ray = new THREE.Ray()
  /** First hit along a ray: point, outward normal (facing the ray) and the node it belongs to. */
  const cast = (origin: THREE.Vector3, dir: THREE.Vector3, far = 200) => {
    ray.set(origin, dir.clone().normalize())
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, far)
    if (!hit) return null
    const n = hit.face!.normal.clone()
    if (n.dot(ray.direction) > 0) n.negate()
    return { point: hit.point.clone(), normal: n, node: owner[Math.floor(hit.face!.a / 3)] }
  }
  return { aircraft, cast, originalWing }
}

type Skin = Awaited<ReturnType<typeof loadSkin>>
const DOWN = new THREE.Vector3(0, -1, 0)
const UP = new THREE.Vector3(0, 1, 0)

/** Leading-edge x and chord of a tapered surface at span station s (z for wings, y for the fin). */
function station(s: Surface, at: number, axis: 'z' | 'y') {
  const k = axis === 'z' ? 2 : 1
  const t = (at - s.rootLE[k]) / (s.tipLE[k] - s.rootLE[k])
  return { le: s.rootLE[0] + t * (s.tipLE[0] - s.rootLE[0]), chord: s.rootChord + t * (s.tipChord - s.rootChord), t }
}

/**
 * Walks aft through a surface with rays (vertical for a wing, horizontal for a fin or winglet) and
 * returns its trailing edge: the last hit before the rays miss or jump to another part.
 */
function trailingEdge(skin: Skin, rayAt: (x: number) => [THREE.Vector3, THREE.Vector3], x0: number, x1: number, keep: (p: THREE.Vector3) => boolean) {
  let last: { point: THREE.Vector3; normal: THREE.Vector3; node: string } | null = null
  let entered = false
  for (let x = x0; x <= x1; x += 0.01) {
    const [o, d] = rayAt(x)
    const hit = skin.cast(o, d)
    const ok = hit && keep(hit.point)
    if (!ok) {
      if (entered) break
      continue
    }
    if (last && hit.point.distanceTo(last.point) > 0.06) break
    entered = true
    last = hit
  }
  return last
}

// ---------------------------------------------------------------- shapes

const mat = {
  wick: new THREE.MeshStandardMaterial({ name: 'static-discharger', color: '#25282d', roughness: 0.55, metalness: 0.3 }),
  wickBase: new THREE.MeshStandardMaterial({ name: 'discharger-base', color: '#9aa1a9', roughness: 0.35, metalness: 0.8 }),
  red: new THREE.MeshStandardMaterial({ name: 'light-red', color: '#ff2a2a', emissive: '#ff1a1a', emissiveIntensity: 0.9, roughness: 0.25 }),
  green: new THREE.MeshStandardMaterial({ name: 'light-green', color: '#2aff6a', emissive: '#18ff5a', emissiveIntensity: 0.9, roughness: 0.25 }),
  white: new THREE.MeshStandardMaterial({ name: 'light-white', color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.7, roughness: 0.25 }),
  lens: new THREE.MeshPhysicalMaterial({ name: 'landing-lens', color: '#e9f1ff', emissive: '#c9dcff', emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.2, clearcoat: 1 }),
  beaconBase: new THREE.MeshStandardMaterial({ name: 'beacon-flange', color: '#a6a49d', roughness: 0.36, metalness: 0.55 }),
  adfCover: new THREE.MeshStandardMaterial({ name: 'adf-cover', color: '#e4e5e4', roughness: 0.46 }),
  wiperArm: new THREE.MeshStandardMaterial({ name: 'wiper-arm', color: '#394047', roughness: 0.55, metalness: 0.45 }),
  seam: new THREE.MeshStandardMaterial({ name: 'seam', color: '#565d64', roughness: 0.75, metalness: 0.1 }),
  chrome: new THREE.MeshStandardMaterial({ name: 'chrome', color: '#e6e9ed', roughness: 0.12, metalness: 1 }),
}

const group = new THREE.Group()
group.name = 'walkaround-details'
function add(name: string, g: THREE.BufferGeometry, m: THREE.Material) {
  const mesh = new THREE.Mesh(g, m)
  mesh.name = name
  group.add(mesh)
}

function cylinderBetween(a: THREE.Vector3, b: THREE.Vector3, r: number, seg = 10, r2 = r) {
  const g = new THREE.CylinderGeometry(r2, r, a.distanceTo(b), seg)
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()))
  const mid = a.clone().add(b).multiplyScalar(0.5)
  g.translate(mid.x, mid.y, mid.z)
  return g
}

/** A shape built around the origin with +Y as its outward normal, stood on a skin point. */
function onSkin(g: THREE.BufferGeometry, at: THREE.Vector3, normal: THREE.Vector3, sink = 0) {
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, normal.clone().normalize()))
  const p = at.clone().addScaledVector(normal, -sink)
  g.translate(p.x, p.y, p.z)
  return g
}

/** A flattened dome (light lens) of radius r and height h. */
const dome = (r: number, h: number, sx = 1) => {
  const g = new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2)
  g.scale(sx, h / r, 1)
  return g
}

/** Thin glazed cover and metal seat on the skin, with the lamp underneath. */
function addInsetLamp(name: string, hit: NonNullable<ReturnType<Skin['cast']>>, radius: number) {
  const seat = new THREE.CylinderGeometry(radius, radius, 0.008, 32)
  const cover = dome(radius * 0.84, 0.006).translate(0, 0.004, 0)
  add(name, onSkin(seat, hit.point, hit.normal), mat.beaconBase)
  add(name, onSkin(cover, hit.point, hit.normal), mat.lens)
}

function buildA320BeaconAndAdf(skin: Skin) {
  // Scale the two centreline markers in AC320 p.115 (items 9 and 10) along the fuselage.
  // The PIA AFM MCDL-33-04 drawing identifies the oval 7LV and 6LV covers.
  const beacons = [
    { name: 'light-beacon-upper', x: 15.85, y: 9, direction: DOWN },
    { name: 'light-beacon-lower', x: 14.7, y: 0.02, direction: UP },
  ]
  for (const { name, x, y, direction } of beacons) {
    const hit = skin.cast(new THREE.Vector3(x, y, 0), direction, 8)
    if (!hit) throw new Error(`No A320 skin at the ${name} station`)
    const flange = new THREE.CylinderGeometry(0.106, 0.112, 0.012, 36).scale(1.35, 1, 1).translate(0, 0.003, 0)
    const lens = dome(0.097, 0.062, 1.37).translate(0, 0.007, 0)
    add(name, onSkin(flange, hit.point, hit.normal), mat.beaconBase)
    add(name, onSkin(lens, hit.point, hit.normal), mat.red)
  }

  // SA34 p.103 shows two shallow fairings. The optional forward station is a teaching estimate.
  for (const [name, x] of [['ant-adf-1', 17.7], ['ant-adf-2', 15.4]] as const) {
    const hit = skin.cast(new THREE.Vector3(x, 9, 0), DOWN, 5)
    if (!hit) throw new Error(`No A320 skin at the ${name} station`)
    add(name, onSkin(dome(0.145, 0.034, 1.52), hit.point, hit.normal, 0.002), mat.adfCover)
  }
}

// ---------------------------------------------------------------- builder

function build(id: string, skin: Skin, cfg: Config) {
  const S = skin.aircraft.surfaces as { wing: Surface; hstab: Surface; fin: Surface }
  const fus = skin.aircraft.fuselage as { yc: number; r: number; ky: number }
  const sides = [1, -1] as const
  const report: string[] = []
  const note = (s: string) => report.push(s)

  // The wingtip: the outermost station where a vertical ray still finds the wing.
  const tipZ = (() => {
    let z = S.wing.tipLE[2] - 1.5
    for (; z < S.wing.tipLE[2] + 3; z += 0.02) {
      const st = station(S.wing, z, 'z')
      let any = false
      for (let x = st.le - 0.3; x < st.le + st.chord + 0.5 && !any; x += 0.05) {
        const h = skin.cast(new THREE.Vector3(x, S.wing.tipLE[1] + 1.2, z), DOWN, 2.4)
        any = !!h
      }
      if (!any) break
    }
    return z - 0.02
  })()
  const endZ = cfg.junction ?? tipZ
  note(`wingtip at z ${tipZ.toFixed(2)}, lights at ${endZ.toFixed(2)}`)

  /** Wing trailing edge at span z (both sides mirrored by the caller). */
  const wingTE = (z: number) => {
    const st = station(S.wing, id === 'b777' ? z : Math.min(z, S.wing.tipLE[2]), 'z')
    const yRef = S.wing.rootLE[1] + st.t * (S.wing.tipLE[1] - S.wing.rootLE[1])
    const te = trailingEdge(skin, (x) => [new THREE.Vector3(x, yRef + 2.5, z), DOWN], st.le + st.chord * 0.45, st.le + st.chord + 1.5, (p) => Math.abs(p.y - yRef) < 1.2)
    if (!te) return null
    const below = skin.cast(new THREE.Vector3(te.point.x - 0.005, yRef - 2.5, z), UP, 5)
    const y = below && te.point.y - below.point.y < 0.2 ? (te.point.y + below.point.y) / 2 : te.point.y - 0.01
    return new THREE.Vector3(te.point.x, y, z)
  }
  /** Wing leading edge at span z: first downward hit walking aft, and the mid-height there. */
  const wingLE = (z: number) => {
    const st = station(S.wing, Math.min(z, S.wing.tipLE[2]), 'z')
    const yRef = S.wing.rootLE[1] + st.t * (S.wing.tipLE[1] - S.wing.rootLE[1])
    for (let x = st.le - 0.8; x < st.le + st.chord + 4; x += 0.01) {
      const top = skin.cast(new THREE.Vector3(x, yRef + 2.5, z), DOWN, 5)
      if (!top || Math.abs(top.point.y - yRef) > 1.2) continue
      const bot = skin.cast(new THREE.Vector3(x + 0.04, yRef - 2.5, z), UP, 5)
      const y = bot ? (top.point.y + bot.point.y) / 2 : top.point.y
      return new THREE.Vector3(x, y, z)
    }
    return null
  }

  // On the 777 the raked tip is thin enough for a conventional dome to poke
  // through both sides. Follow the real skin around the edge. The FCOM gives
  // the lighting stations; these faces are locators, not measured fittings.
  const wingLightFace = (z: number, side: number, leading: boolean, radius: number, depth: number) => {
    const verts: number[] = [], indices: number[] = []
    for (let i = 0; i <= 16; i++) {
      const t = -1 + i / 8, span = z + radius * t
      const st = station(S.wing, Math.min(span, S.wing.tipLE[2]), 'z')
      const refY = S.wing.rootLE[1] + st.t * (S.wing.tipLE[1] - S.wing.rootLE[1])
      const inward = leading ? 1 : -1
      const surface = (x: number, top: boolean) => skin.cast(
        new THREE.Vector3(x, refY + (top ? 2.5 : -2.5), side * span), top ? DOWN : UP, 5)
      let outside = leading ? st.le - 1.5 : st.le + st.chord + 2.5
      let inside = outside
      while (!surface(inside, true) && Math.abs(inside - outside) < st.chord + 5) inside += inward * 0.05
      if (!surface(inside, true)) return null
      outside = inside - inward * 0.05
      for (let j = 0; j < 9; j++) {
        const mid = (outside + inside) / 2
        if (surface(mid, true)) inside = mid
        else outside = mid
      }
      const width = depth * Math.sqrt(Math.max(0, 1 - t * t))
      for (const s of [-1, -0.5, -0.1, 0.1, 0.5, 1]) {
        const hit = surface(inside + inward * (0.001 + Math.abs(s) * width), s > 0)
        if (!hit) return null
        const pt = hit.point.clone().addScaledVector(hit.normal, 0.0025)
        verts.push(pt.x, pt.y, pt.z)
      }
      if (i === 0) continue
      for (let j = 0; j < 5; j++) {
        const a = (i - 1) * 6 + j
        if ((side > 0) !== leading) indices.push(a, a + 1, a + 6, a + 6, a + 1, a + 7)
        else indices.push(a, a + 6, a + 1, a + 6, a + 7, a + 1)
      }
    }
    const face = new THREE.BufferGeometry()
    face.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
    face.setIndex(indices)
    face.computeVertexNormals()
    return face
  }

  // ---- Static dischargers.
  const wickMeshes = new Collector()
  /** Static discharger: a small metal base on the edge and a thin dark rod with a brush tip, pointing aft. */
  function discharger(at: THREE.Vector3, dir = new THREE.Vector3(1, 0, 0), len = 0.15, name = 'static-dischargers') {
    const d = dir.clone().normalize()
    const base = at.clone().addScaledVector(d, -0.03)
    wickMeshes.add(name, cylinderBetween(base, at.clone().addScaledVector(d, 0.02), 0.009, 8, 0.006), mat.wickBase)
    const end = at.clone().addScaledVector(d, len)
    wickMeshes.add(name, cylinderBetween(at.clone().addScaledVector(d, 0.02), end, 0.0045, 6), mat.wick)
    wickMeshes.add(name, cylinderBetween(end, end.clone().addScaledVector(d, 0.018), 0.0075, 6, 0.004), mat.wick)
  }
  let wicks = 0
  for (const side of sides) {
    const wingWick = (z: number, surface: 'tip' | 'aileron') => {
      const p = wingTE(z)
      if (!p) {
        if (id === 'b777') throw new Error(`777 ${surface} discharger misses the wing at span ${z.toFixed(2)} m`)
        return
      }
      const group = id === 'b777' ? `static-${surface}-${side === 1 ? 'left' : 'right'}` : 'static-dischargers'
      discharger(new THREE.Vector3(p.x, p.y, side * p.z), undefined, undefined, group)
      wicks++
    }

    for (let i = 0; i < cfg.tipWicks; i++) {
      const z = endZ - 0.12 - i * 0.32
      wingWick(z, 'tip')
    }
    const [n, f0, f1] = cfg.aileron
    const span = endZ - S.wing.rootLE[2]
    for (let i = 0; i < n; i++) {
      const z = S.wing.rootLE[2] + span * (f0 + ((f1 - f0) * i) / Math.max(1, n - 1))
      wingWick(z, 'aileron')
    }
    // Wingtip device trailing edge: horizontal rays from outboard at each height.
    const tipY = S.wing.tipLE[1]
    for (const h of cfg.tipDevice ?? []) {
      const y = tipY + h
      const te = trailingEdge(
        skin,
        (x) => [new THREE.Vector3(x, y, side * (tipZ + 6)), new THREE.Vector3(0, 0, -side)],
        S.wing.tipLE[0] - 1,
        S.wing.tipLE[0] + S.wing.tipChord + 4,
        (p) => Math.abs(p.z) > tipZ - 2.5,
      )
      if (te) {
        discharger(te.point.clone().add(new THREE.Vector3(0, 0, -side * 0.005)))
        wicks++
      } else note(`no winglet edge at height ${h}`)
    }
    // Tailplane: one at the tip, the rest along the outer elevator.
    const hTip = (() => {
      let z = S.hstab.tipLE[2] - 1
      for (; z < S.hstab.tipLE[2] + 2; z += 0.02) if (!skin.cast(new THREE.Vector3(S.hstab.tipLE[0] + S.hstab.tipChord * 0.4, S.hstab.tipLE[1] + 1.5, z), DOWN, 3)) break
      return z - 0.02
    })()
    const hstabTE = (z: number) => {
      const st = station(S.hstab, Math.min(z, S.hstab.tipLE[2]), 'z')
      const yRef = S.hstab.rootLE[1] + st.t * (S.hstab.tipLE[1] - S.hstab.rootLE[1])
      const te = trailingEdge(skin, (x) => [new THREE.Vector3(x, yRef + 1.5, z), DOWN], st.le + st.chord * 0.4, st.le + st.chord + 1.2, (p) => Math.abs(p.y - yRef) < 0.8)
      return te?.point ?? null
    }
    {
      const p = hstabTE(hTip - 0.08)
      if (p) (discharger(new THREE.Vector3(p.x, p.y - 0.01, side * p.z)), wicks++)
      for (let i = 0; i < cfg.elevator; i++) {
        const z = S.hstab.rootLE[2] + (hTip - S.hstab.rootLE[2]) * (0.5 + (0.4 * i) / Math.max(1, cfg.elevator - 1))
        const q = hstabTE(z)
        if (q) (discharger(new THREE.Vector3(q.x, q.y - 0.01, side * q.z)), wicks++)
      }
    }
  }
  // Rudder trailing edge and the fin tip.
  const finTE = (y: number) => {
    const st = station(S.fin, Math.min(y, S.fin.tipLE[1]), 'y')
    return trailingEdge(skin, (x) => [new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1)], st.le + st.chord * 0.4, st.le + st.chord + 1.2, (p) => Math.abs(p.z) < 0.6)
  }
  for (let i = 0; i < cfg.rudder; i++) {
    const y = S.fin.rootLE[1] + (S.fin.tipLE[1] - S.fin.rootLE[1]) * (0.3 + (0.6 * i) / Math.max(1, cfg.rudder - 1))
    const te = finTE(y)
    if (te) (discharger(new THREE.Vector3(te.point.x, y, 0)), wicks++)
  }
  {
    const te = finTE(S.fin.tipLE[1] - 0.15)
    if (te) (discharger(new THREE.Vector3(te.point.x - 0.05, S.fin.tipLE[1] - 0.12, 0), new THREE.Vector3(1, 0.35, 0)), wicks++)
  }
  wickMeshes.flush(add)
  note(`${wicks} static dischargers`)

  // The A320 drawings distinguish each lamp (SA33 pp.22–35, AC320 §2-10-0).
  const airbusLamps = id === 'a320' || id === 'a330'
  const separateLamps = airbusLamps || id === 'b777'
  const lamp = (name: string, side?: number) =>
    separateLamps ? 'light-' + name + (side ? (side > 0 ? '-left' : '-right') : '') : 'exterior-lights'
  // ---- Lights.
  for (const side of cfg.lights === false ? [] : sides) {
    // Position light (red left, green right) and strobe in the wingtip's leading edge, facing forward and out.
    const le = wingLE(endZ - 0.22)
    if (airbusLamps) {
      // Covers that follow the tip's leading edge (AC320 and AC330 2-10-0 place them; their outline is representative).
      const at = station(S.wing, Math.min(endZ, S.wing.tipLE[2]), 'z')
      const refY = S.wing.rootLE[1] + at.t * (S.wing.tipLE[1] - S.wing.rootLE[1])
      const tip = (x: number, span: number, top: boolean) => skin.cast(new THREE.Vector3(x, refY + (top ? 1.6 : -1.6), side * span), top ? DOWN : UP, 3)
      if (id === 'a330') {
        a330TipWindow(tip, at.le - 1.2, at.le + at.chord + 2, endZ - 0.16, side, add)
      } else {
        // AC320 p.112 and Collins p.8 place both functions under the conventional tip cover.
        // The fit on the existing leading edge is representative.
        const centre = endZ - 0.407
        const cover = (half: number, depth: number, lift: number, range: [number, number]) =>
          edgeLens(tip, at.le - 1.2, at.le + at.chord + 2, centre, half, depth, lift, {
            range, pixelX: (fraction) => fraction,
            edges: (fraction) => {
              const height = Math.sqrt(Math.max(0, 1 - (2 * fraction - 1) ** 2))
              return [(1 - height) / 2, (1 + height) / 2]
            },
          })
        const rim = cover(0.252, 0.098, 0.003, [0, 1])
        const nav = cover(0.24, 0.084, 0.007, [0, 0.58])
        const strobe = cover(0.24, 0.084, 0.007, [0.58, 1])
        if (!rim || !nav || !strobe) throw new Error('No A320 wingtip skin under the shared lamp cover')
        add('a320-wingtip-light-rim', rim, mat.beaconBase)
        add(lamp('nav', side), nav, side > 0 ? mat.red : mat.green)
        add(lamp('strobe', side), strobe, mat.white)
      }
    } else if (id === 'b777') {
      const nav = wingLightFace(endZ - 0.24, side, true, 0.065, 0.12)
      const strobe = wingLightFace(endZ - 0.09, side, true, 0.038, 0.075)
      const aft = wingLightFace(endZ - 0.15, side, false, 0.045, 0.08)
      if (nav) add(lamp('nav', side), nav, side > 0 ? mat.red : mat.green)
      if (strobe) add(lamp('strobe', side), strobe, mat.white)
      if (aft) add(lamp('nav-aft', side), aft, mat.white)
    } else if (le) {
      const p = new THREE.Vector3(le.x, le.y, side * le.z)
      const n = new THREE.Vector3(-0.85, 0, side * 0.5).normalize()
      add(lamp('nav', side), onSkin(dome(0.075, 0.07, 1.4), p, n, 0.03), side === 1 ? mat.red : mat.green)
      const s = wingLE(endZ - 0.06)
      if (s) add(lamp('strobe', side), onSkin(dome(0.045, 0.04), new THREE.Vector3(s.x, s.y + 0.03, side * s.z), new THREE.Vector3(-0.4, 0.15, side * 0.9).normalize(), 0.02), mat.white)
    } else note('no wingtip leading edge')
    // White aft position light at the wingtip trailing edge.
    const te = separateLamps ? null : wingTE(endZ - 0.15)
    if (te) add(lamp('nav-aft', side), onSkin(dome(0.05, 0.05), new THREE.Vector3(te.x - 0.02, te.y, side * te.z), new THREE.Vector3(1, 0, 0), 0.015), mat.white)

    // Logo light on the tailplane's upper surface, aimed at the fin.
    {
      const z = S.hstab.rootLE[2] + (S.hstab.tipLE[2] - S.hstab.rootLE[2]) * 0.42
      const st = station(S.hstab, z, 'z')
      const hit = skin.cast(new THREE.Vector3(st.le + st.chord * 0.3, S.hstab.tipLE[1] + 2, side * z), DOWN, 4)
      if (hit && id === 'a320') addInsetLamp(lamp('logo', side), hit, 0.065)
      else if (hit) add(lamp('logo', side), onSkin(dome(0.05, 0.04, 1.3), hit.point, hit.normal.clone().add(new THREE.Vector3(0, 0, -side * 0.6)).normalize(), 0.01), mat.white)
    }
    // A330 scan windows are built from the -900 installation in buildA330Exterior.
    if (id !== 'a330') {
      const x = S.wing.rootLE[0] - 1.4
      const hit = skin.cast(new THREE.Vector3(x, fus.yc + 0.15, side * 12), new THREE.Vector3(0, 0, -side), 14)
      if (hit && id === 'a320') addInsetLamp(lamp('scan', side), hit, 0.072)
      else if (hit) add(lamp('scan', side), onSkin(dome(0.06, 0.035), hit.point, hit.normal, 0.01), mat.white)
    }
    // Landing lights.
    if (cfg.landing === 'root-le') {
      // Fixed lights behind clear covers in the wing-root leading edge, inboard of the engine (landing and runway turnoff).
      for (const [k, dz] of [0.9, 1.6].entries()) {
        const z = S.wing.rootLE[2] + dz
        if (id === 'b777') continue // round covers: lib/detailB777.ts
        const p = wingLE(z)
        if (!p) continue
        const g = dome(0.13 - k * 0.025, 0.06, 1.5)
        add(lamp(k === 0 ? 'landing' : 'turnoff', side), onSkin(g, new THREE.Vector3(p.x + 0.02, p.y - 0.02, side * z), new THREE.Vector3(-1, -0.1, 0).normalize(), 0.035), mat.lens)
      }
    } else if (cfg.landing === 'under-root') {
      // Retractable lights stowed flush in the lower skin under the wing root.
      const z = S.wing.rootLE[2] + 1.4
      const st = station(S.wing, z, 'z')
      const hit = skin.cast(new THREE.Vector3(st.le + st.chord * 0.32, 0.05, side * z), UP, 8)
      if (hit) add(lamp('landing', side), onSkin(dome(0.14, 0.03, 1.3), hit.point, hit.normal, 0.012), mat.lens)
    }
  }
  if (id === 'a330') {
    // Nose-gear lamps stand on the rebuilt leg (scripts/lib/detailA330.ts).
    const crown = skin.cast(new THREE.Vector3(26.3, 15, 0), DOWN, 10)
    if (crown) add(lamp('beacon-upper'), onSkin(dome(0.11, 0.075, 1.35), crown.point, crown.normal, 0.01), mat.red)
  }
  if (id === 'a320') buildA320BeaconAndAdf(skin)
  // Lower red beacon on the belly, where the source has only the upper one.
  if (cfg.lights !== false && cfg.lowerBeacon) {
    const hit = skin.cast(new THREE.Vector3(cfg.lowerBeacon, 0.02, 0), UP, 8)
    if (hit) add(lamp('beacon-lower'), onSkin(dome(0.11, 0.075, 1.35), hit.point, hit.normal, 0.012), mat.red)
    else note('no belly under the lower beacon')
  }
  // White strobe and aft position light at the tail cone.
  if (cfg.lights !== false) {
    let tail: THREE.Vector3 | null = null
    for (let x = S.fin.rootLE[0] + S.fin.rootChord + 0.3; x < S.fin.rootLE[0] + S.fin.rootChord + 12; x += 0.05) {
      const hit = skin.cast(new THREE.Vector3(x, 0.02, 0), UP, 20)
      if (!hit) break
      tail = hit.point
    }
    if (tail && id === 'a320') {
      // AC320 p.112 places the two white functions at the tip of the cone.
      // The common seat and its optical layout approximate the Collins p.10 assembly.
      const aft = new THREE.Vector3(1, 0, 0)
      // Keep the seat clear of the retained APU exhaust aperture.
      const hit = skin.cast(new THREE.Vector3(tail.x + 1, 4.80, 0), aft.clone().negate(), 2)
      if (!hit) throw new Error('No aft-facing A320 tail cone at the light seat')
      const mount = new THREE.CapsuleGeometry(0.057, 0.14, 6, 20).rotateX(Math.PI / 2).scale(1, 0.27, 1)
      add('a320-tail-light-mount', onSkin(mount, hit.point, aft, 0.002), mat.beaconBase)
      for (const side of sides) {
        const optic = dome(0.026, 0.012).translate(0, 0.015, side * 0.079)
        add(lamp('nav-tail'), onSkin(optic, hit.point, aft), mat.white)
      }
      const strobe = new THREE.BoxGeometry(0.036, 0.015, 0.092).translate(0, 0.019, 0)
      add(lamp('strobe-tail'), onSkin(strobe, hit.point, aft), mat.lens)
    } else if (tail && id === 'b777') {
      // FCOM 1.40.3 identifies both white tailcone functions. Keep a pair
      // of external location markers until the fitted ATA 33 sheet is available.
      const aft = skin.cast(new THREE.Vector3(tail.x - 0.23, 0.02, 0), UP, 20)
      if (aft) add(lamp('nav-tail'), onSkin(dome(0.055, 0.045), aft.point, aft.normal.clone().add(new THREE.Vector3(0.6, 0, 0)).normalize(), 0.01), mat.white)
    } else if (tail && id === 'a330') {
      // Symbolic lens on the upper skin of the tail cone. The planning view
      // establishes the relative installation, not a measured mounting station.
      const upper = skin.cast(new THREE.Vector3(tail.x - 0.23, tail.y + 0.8, 0), DOWN, 2)
      // AC330 -900 sheet 1 puts item 10 above item 3.
      if (upper) add(lamp('strobe-tail'), onSkin(dome(0.055, 0.045), upper.point, upper.normal, 0.012), mat.white)
    }
    if (tail && id !== 'a320') {
      const hit = skin.cast(new THREE.Vector3(tail.x - (id === 'a330' ? 0.23 : 0.9), 0.02, 0), UP, 20)
      if (hit) add(lamp(id === 'a330' ? 'nav-tail' : 'strobe-tail'), onSkin(dome(0.06, 0.05), hit.point, hit.normal.clone().add(new THREE.Vector3(0.6, 0, 0)).normalize(), 0.01), mat.white)
    }
  }

  // D5D p.175 shows the parked blades alongside the centre pillar, the
  // offset arm pivots below the glass and the separate washer nozzles.
  if (id === 'b787') {
    build787WingLights(skin, add)
    const aft = new THREE.Vector3(1, 0, 0)
    // D2B p.215 shows one crown and one belly beacon in the same fuselage
    // region. The retained lower optical assembly is at X 20.9 m.
    const roof = skin.cast(new THREE.Vector3(20.9, 14, 0), DOWN, 10)
    if (roof) add('beacon-crown', onSkin(dome(0.135, 0.046, 1.25), roof.point, roof.normal, 0.006), mat.red)
    for (const side of sides) {
      const hand = side > 0 ? 'left' : 'right'
      // The original clear root cover is shared by three optical faces.
      // The internal brackets and lens spacing are schematic (D2B p.223).
      for (const [optic, height, span, radius] of [
        ['landing-upper', 4.003, 3.419, 0.052],
        ['landing-lower', 3.88, 3.419, 0.052],
        ['turnoff', 3.944, 3.272, 0.069],
      ] as const) {
        const hit = skin.cast(new THREE.Vector3(18, height, side * span), aft, 5)
        if (!hit) throw new Error('Missing 787 wing-root cover for ' + optic + '-' + hand)
        add('root-' + optic + '-' + hand, onSkin(dome(radius, 0.02), hit.point, hit.normal, 0.001), mat.lens)
      }
      const scan = skin.cast(new THREE.Vector3(17.95, 5.34, side * 6), new THREE.Vector3(0, 0, -side), 6)
      if (scan) add('wing-inspection-' + hand, onSkin(dome(0.072, 0.025), scan.point, scan.normal, 0.002), mat.lens)
      const rear = wingTE(28.04)
      if (rear) add('tip-rear-position-' + hand, onSkin(dome(0.043, 0.03), new THREE.Vector3(rear.x, rear.y, side * rear.z), new THREE.Vector3(1, 0, 0), 0.005), mat.white)
      const mount = (y: number, z: number, offset: number) => {
        const hit = skin.cast(new THREE.Vector3(-1, y, side * z), aft, 7)
        if (!hit) throw new Error('787 windshield surface unavailable at ' + [y, side * z])
        return hit.point.addScaledVector(hit.normal, offset)
      }
      const base = mount(5.56, 0.44, 0.02)
      const heel = mount(5.70, 0.18, 0.034)
      const joint = mount(5.98, 0.17, 0.042)
      const tip = mount(6.31, 0.15, 0.025)
      const bladeBottom = mount(5.73, 0.16, 0.027)
      add('wiper-' + hand + '-pivot', onSkin(dome(0.03, 0.016), base, new THREE.Vector3(-1, 1, 0).normalize()), mat.wiperArm)
      add('wiper-' + hand + '-arm', cylinderBetween(base, heel, 0.012, 10), mat.wiperArm)
      add('wiper-' + hand + '-link', cylinderBetween(heel, joint, 0.012, 10), mat.wiperArm)
      add('wiper-' + hand + '-blade', cylinderBetween(bladeBottom, tip, 0.014, 8), mat.wick)
      const nozzle = skin.cast(new THREE.Vector3(-1, 5.56, side * 0.61), aft, 7)
      if (!nozzle) throw new Error('Missing 787 washer nozzle attachment surface')
      add('washer-' + hand + '-nozzle', onSkin(dome(0.024, 0.014), nozzle.point, nozzle.normal, 0.004), mat.chrome)
    }
  }
  // ---- Air data probes.
  const sideHit = (x: number, y: number, side: number) => skin.cast(new THREE.Vector3(x, y, side * 8), new THREE.Vector3(0, 0, -side), 10)
  if (id === 'a320') buildA320AirData(skin.cast, add)
  if (id === 'a330') buildA330Exterior(skin.cast, add, { lens: mat.lens, bracket: mat.wickBase })
  if (id === 'a320') buildA320Exterior(skin.cast, add)
  for (const [x, dy, side] of cfg.pitots ?? []) {
    // Pitot probe: an L-shaped strut and a forward-pointing heated tube.
    const hit = sideHit(x, fus.yc + dy, side)
    if (!hit) continue
    const base = hit.point.clone().addScaledVector(hit.normal, -0.005)
    add('air-data-probes', onSkin(new THREE.CylinderGeometry(0.035, 0.04, 0.012, 16), hit.point, hit.normal, 0.004), mat.chrome)
    const elbow = hit.point.clone().addScaledVector(hit.normal, 0.11).add(new THREE.Vector3(-0.025, 0, 0))
    add('air-data-probes', cylinderBetween(base, elbow, 0.012, 10, 0.009), mat.chrome)
    add('air-data-probes', cylinderBetween(elbow, elbow.clone().add(new THREE.Vector3(-0.2, 0, 0)), 0.008, 10, 0.0095), mat.chrome)
  }
  for (const [x, dy, side] of cfg.vanes ?? []) {
    // Angle-of-attack vane: a round base plate and a small swept fin.
    const hit = sideHit(x, fus.yc + dy, side)
    if (!hit) continue
    add('air-data-probes', onSkin(new THREE.CylinderGeometry(0.06, 0.06, 0.01, 20), hit.point, hit.normal, 0.003), mat.chrome)
    const shape = new THREE.Shape()
    shape.moveTo(-0.045, 0)
    shape.lineTo(0.055, 0)
    shape.lineTo(0.065, 0.085)
    shape.lineTo(0.02, 0.085)
    shape.closePath()
    const fin = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false })
    fin.translate(0, 0, -0.004)
    // The extrusion's +X runs aft along the skin: turn it so the vane points into the airflow.
    fin.rotateY(Math.PI)
    add('air-data-probes', onSkin(fin, hit.point, hit.normal, -0.004), mat.chrome)
  }
  for (const [x, dy, side] of cfg.tat ?? []) {
    // Total air temperature probe: a short swept strut with an inlet housing.
    const hit = sideHit(x, fus.yc + dy, side)
    if (!hit) continue
    add('air-data-probes', onSkin(new THREE.CylinderGeometry(0.05, 0.055, 0.012, 16), hit.point, hit.normal, 0.004), mat.chrome)
    const tip = hit.point.clone().addScaledVector(hit.normal, 0.09).add(new THREE.Vector3(0.03, 0, 0))
    add('air-data-probes', cylinderBetween(hit.point, tip, 0.02, 10, 0.014), mat.chrome)
    add('air-data-probes', cylinderBetween(tip.clone().add(new THREE.Vector3(-0.03, 0, 0)), tip.clone().add(new THREE.Vector3(0.05, 0, 0)), 0.017, 12), mat.chrome)
  }
  if (cfg.feelPitots) {
    const [x, y] = cfg.feelPitots
    for (const side of sides) {
      const hit = sideHit(x, y, side)
      if (!hit) {
        note('no fin skin for the feel pitot')
        continue
      }
      const tip = hit.point.clone().addScaledVector(hit.normal, 0.07)
      add('air-data-probes', cylinderBetween(hit.point.clone().addScaledVector(hit.normal, -0.005), tip, 0.01, 8), mat.chrome)
      add('air-data-probes', cylinderBetween(tip, tip.clone().add(new THREE.Vector3(-0.14, 0, 0)), 0.007, 8, 0.008), mat.chrome)
    }
  }
  // Door outlines and the radome joint: a ribbon laid on the skin by casting rays at it.
  const ribbon = (name: string, rows: [THREE.Vector3, THREE.Vector3][], closed: boolean) => {
    const positions: number[] = [], normals: number[] = [], index: number[] = []
    const at: { point: THREE.Vector3; normal: THREE.Vector3 }[] = []
    for (const [inner, outer] of rows) at.push({ point: inner, normal: new THREE.Vector3() }, { point: outer, normal: new THREE.Vector3() })
    for (const p of at) positions.push(...p.point.toArray())
    const n = rows.length
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = i * 2, b = ((i + 1) % n) * 2
      index.push(a, b, a + 1, a + 1, b, b + 1, a, a + 1, b, a + 1, b + 1, b)
    }
    for (let i = 0; i < positions.length / 3; i++) normals.push(0, positions[i * 3 + 1] - fus.yc, positions[i * 3 + 2])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
    g.setIndex(index)
    const nrm = g.getAttribute('normal') as THREE.BufferAttribute
    const v = new THREE.Vector3()
    for (let i = 0; i < nrm.count; i++) { v.fromBufferAttribute(nrm, i).normalize(); nrm.setXYZ(i, v.x, v.y, v.z) }
    add(name, g, mat.seam)
  }
  for (const { part, side, box: [x0, x1, y0, y1], radius } of cfg.doorSeams ?? []) {
    const path: [number, number, number, number][] = [] // x, y and the outward direction in the side view
    const step = 0.05
    const line = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / step))
      for (let i = 0; i < n; i++) path.push([ax + (bx - ax) * i / n, ay + (by - ay) * i / n, nx, ny])
    }
    const arc = (cx: number, cy: number, from: number) => {
      for (let i = 0; i < 8; i++) { const a = from + (i / 8) * Math.PI / 2; path.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a), Math.cos(a), Math.sin(a)]) }
    }
    line(x1, y0 + radius, x1, y1 - radius, 1, 0); arc(x1 - radius, y1 - radius, 0)
    line(x1 - radius, y1, x0 + radius, y1, 0, 1); arc(x0 + radius, y1 - radius, Math.PI / 2)
    line(x0, y1 - radius, x0, y0 + radius, -1, 0); arc(x0 + radius, y0 + radius, Math.PI)
    line(x0 + radius, y0, x1 - radius, y0, 0, -1); arc(x1 - radius, y0 + radius, Math.PI * 1.5)
    const rows: [THREE.Vector3, THREE.Vector3][] = []
    for (const [x, y, nx, ny] of path) {
      const pair = [-0.011, 0.011].map((w) => {
        const hit = skin.cast(new THREE.Vector3(x + nx * w, y + ny * w, side * 12), new THREE.Vector3(0, 0, -side), 14)
        return hit && Math.abs(hit.point.z) > 1 ? hit.point.addScaledVector(hit.normal, 0.005) : null
      })
      if (pair[0] && pair[1]) rows.push([pair[0], pair[1]])
    }
    if (rows.length < path.length * 0.9) note(`${part} seam incomplete at x ${x0}`)
    ribbon('seam-' + part, rows, true)
  }
  if (cfg.radomeSeam) {
    const { x, y, lean } = cfg.radomeSeam
    const slope = Math.tan(lean * Math.PI / 180)
    const rows: [THREE.Vector3, THREE.Vector3][] = []
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2
      const dir = new THREE.Vector3(-Math.cos(a) * slope, Math.cos(a), Math.sin(a)).normalize()
      const pair = [-0.009, 0.009].map((w) => {
        const hit = skin.cast(new THREE.Vector3(x + w, y, 0).addScaledVector(dir, 3.2), dir.clone().negate(), 3.2)
        // Cast from just outside the nose: one source stands on a studio floor.
        return hit ? hit.point.addScaledVector(hit.normal, 0.004) : null
      })
      if (pair[0] && pair[1]) rows.push([pair[0], pair[1]])
    }
    ribbon('seam-radome', rows, true)
  }
  return report
}

/** What the crown and belly centreline rays hit, grouped by node: antennas, beacons and fairings show up by name. */
function survey(skin: Skin) {
  const fin = skin.aircraft.surfaces.fin as Surface
  const len = fin.rootLE[0] + fin.rootChord + 6
  const rows: string[] = []
  for (const [label, from, dir] of [
    ['crown', 30, DOWN],
    ['belly', -0.5, UP],
  ] as const) {
    let run: { node: string; x0: number; x1: number; y: number } | null = null
    const flush = () => run && rows.push(`${label} ${run.node.padEnd(30)} x ${run.x0.toFixed(2)}-${run.x1.toFixed(2)}  y ${run.y.toFixed(2)}`)
    for (let x = 0.5; x < len; x += 0.05) {
      const hit = skin.cast(new THREE.Vector3(x, from, 0), dir, 40)
      if (!hit) continue
      const y = hit.point.y
      if (run && run.node === hit.node) {
        run.x1 = x
        run.y = label === 'crown' ? Math.max(run.y, y) : Math.min(run.y, y)
      } else {
        flush()
        run = { node: hit.node, x0: x, x1: x, y }
      }
    }
    flush()
  }
  return rows
}

const args = process.argv.slice(2)
const ids = args.filter((a) => !a.startsWith('--'))
for (const id of ids) {
  const path = args.find((a) => a.startsWith('--skin='))?.slice(7) ?? join(root, 'public/aircraft', id, 'model.glb')
  if (!existsSync(path)) {
    console.error(`no model for ${id}`)
    process.exitCode = 1
    continue
  }
  const skin = await loadSkin(id, path)
  if (args.includes('--survey')) {
    console.log(`=== ${id}\n${survey(skin).join('\n')}`)
    continue
  }
  if (id === 'aw139') {
    // A helicopter: no wing, tailplane or fin for build(), only its walk-around items (lib/walkAW139.ts).
    group.clear()
    buildAW139Walkaround(skin.cast, add)
    mkdirSync(join(root, 'assets-src', id), { recursive: true })
    await writeGlb(group, join(root, 'assets-src', id, 'details.glb'), { generator: 'scripts/build-details.ts' })
    continue
  }
  const cfg = configs[id]
  if (!cfg) {
    console.error(`no details recipe for ${id} (known: ${Object.keys(configs).join(', ')})`)
    process.exitCode = 1
    continue
  }
  group.clear()
  const report = build(id, skin, cfg)
  if (id === 'a320') await buildA320Windows(path, skin.aircraft.frame, skin.cast, add)
  if (id === 'a320') buildA320Walkaround(skin.cast, add)
  const sourceModel = join(root, 'assets-src', id, 'source.glb')
  if (id === 'b787') {
    await buildB787Engines(sourceModel, add)
    await buildB787Skin(path, skin.cast, add)
  }
  if (id === 'b777') {
    await buildB777Engines(sourceModel, add)
    await buildB777Skin(sourceModel, skin.cast, add)
    buildB777Walkaround(skin.cast, add)
  }
  if (id === 'b787') buildB787Walk(skin, add)
  if (id === 'a330') await buildA330Walk(skin, add)
  if (id === 'b737') {
    buildB737Walkaround(skin.cast, add)
    await buildB737ServiceDoor(sourceModel, frameMatrix(skin.aircraft.frame), add)
  }
  if (id === 'g650') buildG650Walkaround(skin.cast, add, skin.aircraft.surfaces.hstab)
  if (id === 'g500') buildG500Walkaround(skin.cast, add)
  const out = join(root, 'assets-src', id, 'details.glb')
  mkdirSync(join(root, 'assets-src', id), { recursive: true })
  await writeGlb(group, out, { generator: 'scripts/build-details.ts' })
  console.log(`${id}: ${report.join('; ')} → assets-src/${id}/details.glb`)
}
