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
 * What is added, by type (Airbus FCOM ATA 33 and Boeing FCOM 33 layouts; counts and stations are
 * representative, not taken from a drawing):
 * - static dischargers on the wingtips and winglets, ailerons, elevators, tailplane tips, rudder and fin tip
 *   (an A320neo carries 33: five per wingtip, four per aileron, four per elevator, one per tailplane tip,
 *   three on the rudder and one on the fin tip);
 * - red (left) and green (right) position lights and white strobes at the wingtips, white aft position
 *   lights at the wingtip trailing edges, a white strobe on the tail cone, the lower red beacon where the
 *   source only has the upper one, logo lights on the tailplane, wing scan lights on the fuselage and the
 *   landing lights (fixed in the wing-root leading edge on the Boeings, retractable under the wing root on the Airbuses);
 * - air data probes where the source has none: pitot probes, angle-of-attack vanes and TAT probes, and on the 737
 *   the two elevator feel pitot probes on the fin.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { frameMatrix, readDoc, worldMatrix } from './lib/gltf.ts'
import { writeGlb } from './lib/threeToGltf.ts'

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
  landing?: 'root-le' | 'under-root'
  /** Air data probes to build: pitots and vanes as [x, height above the fuselage axis, side (1 = left, -1 = right)]. */
  pitots?: [number, number, number][]
  vanes?: [number, number, number][]
  tat?: [number, number, number][]
  /** 737: elevator feel pitot probes on both sides of the fin, as [x, y]. */
  feelPitots?: [number, number]
}

const configs: Record<string, Config> = {
  // Wingtip fence: one discharger at the top and one at the bottom of its trailing edge.
  // The source has only the flush static-port plates on its nose: pitots 1 and 3 (left) and 2 (right),
  // three AoA vanes and two TAT probes are built, as on every Airbus.
  a320: {
    tipDevice: [0.36, -0.34],
    tipWicks: 3,
    aileron: [4, 0.73, 0.94],
    elevator: 4,
    rudder: 3,
    lowerBeacon: 18.6,
    landing: 'under-root',
    pitots: [[2.75, 0.18, 1], [2.75, 0.18, -1], [3.1, -0.12, 1]],
    vanes: [[3.4, -0.38, 1], [3.4, -0.38, -1], [3.75, -0.55, 1]],
    tat: [[2.3, -0.62, 1], [2.3, -0.62, -1]],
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
    pitots: [[1.95, 0.32, 1], [1.95, 0.32, -1], [2.25, -0.08, 1]],
    vanes: [[2.45, -0.38, 1], [2.45, -0.38, -1]],
    tat: [[3.05, -0.82, 1]],
    feelPitots: [33.2, 6.35],
  },
  // Raked wingtip: no device; four dischargers on the raked trailing edge.
  // The source has the pitot probes (two L-shaped probes a side, low on the nose): the AoA vanes and the TAT probe are added.
  b777: {
    tipWicks: 4,
    aileron: [4, 0.7, 0.86],
    elevator: 4,
    rudder: 4,
    lowerBeacon: 41.5,
    landing: 'root-le',
    vanes: [[4.15, -0.95, 1], [4.15, -0.95, -1]],
    tat: [[4.7, -1.75, 1]],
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
    landing: 'under-root',
    pitots: [[2.55, 0.35, 1], [2.55, 0.35, -1], [3.05, 0.02, 1]],
    vanes: [[3.45, -0.42, 1], [3.45, -0.42, -1], [3.85, -0.62, 1]],
    tat: [[4.35, -0.95, 1], [4.35, -0.95, -1]],
  },
}

// ---------------------------------------------------------------- the skin, for ray casting

async function loadSkin(id: string) {
  const aircraft = JSON.parse(readFileSync(join(root, 'src/data/aircraft', id, 'aircraft.json'), 'utf8'))
  const frame = frameMatrix(aircraft.frame)
  const doc = await readDoc(join(root, 'public/aircraft', id, 'model.glb'))
  const positions: number[] = []
  const owner: string[] = []
  const el = [0, 0, 0]
  const v = new THREE.Vector3()
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    // Details merged by an earlier run are not skin.
    let skip = false
    for (let p: typeof node | null = node; p && !skip; p = p.getParentNode()) skip = p.getName() === 'walkaround-details'
    if (skip) continue
    const m = worldMatrix(node).premultiply(frame)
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
  return { aircraft, cast }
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
  const g = new THREE.SphereGeometry(r, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2)
  g.scale(sx, h / r, 1)
  return g
}

/** Static discharger: a small metal base on the edge and a thin dark rod with a brush tip, pointing aft. */
function discharger(at: THREE.Vector3, dir = new THREE.Vector3(1, 0, 0), len = 0.15) {
  const d = dir.clone().normalize()
  const base = at.clone().addScaledVector(d, -0.03)
  add('static-dischargers', cylinderBetween(base, at.clone().addScaledVector(d, 0.02), 0.009, 8, 0.006), mat.wickBase)
  const end = at.clone().addScaledVector(d, len)
  add('static-dischargers', cylinderBetween(at.clone().addScaledVector(d, 0.02), end, 0.0045, 6), mat.wick)
  add('static-dischargers', cylinderBetween(end, end.clone().addScaledVector(d, 0.018), 0.0075, 6, 0.004), mat.wick)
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
    const st = station(S.wing, Math.min(z, S.wing.tipLE[2]), 'z')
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

  // ---- Static dischargers.
  let wicks = 0
  for (const side of sides) {
    // Main wing trailing edge near the tip, then along the ailerons.
    for (let i = 0; i < cfg.tipWicks; i++) {
      const z = endZ - 0.12 - i * 0.32
      const p = wingTE(z)
      if (p) (discharger(new THREE.Vector3(p.x, p.y, side * p.z)), wicks++)
    }
    const [n, f0, f1] = cfg.aileron
    const span = endZ - S.wing.rootLE[2]
    for (let i = 0; i < n; i++) {
      const z = S.wing.rootLE[2] + span * (f0 + ((f1 - f0) * i) / Math.max(1, n - 1))
      const p = wingTE(z)
      if (p) (discharger(new THREE.Vector3(p.x, p.y, side * p.z)), wicks++)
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
  note(`${wicks} static dischargers`)

  // ---- Lights.
  for (const side of cfg.lights === false ? [] : sides) {
    // Position light (red left, green right) and strobe in the wingtip's leading edge, facing forward and out.
    const le = wingLE(endZ - 0.22)
    if (le) {
      const p = new THREE.Vector3(le.x, le.y, side * le.z)
      const n = new THREE.Vector3(-0.85, 0, side * 0.5).normalize()
      add('exterior-lights', onSkin(dome(0.075, 0.07, 1.4), p, n, 0.03), side === 1 ? mat.red : mat.green)
      const s = wingLE(endZ - 0.06)
      if (s) add('exterior-lights', onSkin(dome(0.045, 0.04), new THREE.Vector3(s.x, s.y + 0.03, side * s.z), new THREE.Vector3(-0.4, 0.15, side * 0.9).normalize(), 0.02), mat.white)
    } else note('no wingtip leading edge')
    // White aft position light at the wingtip trailing edge.
    const te = wingTE(endZ - 0.15)
    if (te) add('exterior-lights', onSkin(dome(0.05, 0.05), new THREE.Vector3(te.x - 0.02, te.y, side * te.z), new THREE.Vector3(1, 0, 0), 0.015), mat.white)

    // Logo light on the tailplane's upper surface, aimed at the fin.
    {
      const z = S.hstab.rootLE[2] + (S.hstab.tipLE[2] - S.hstab.rootLE[2]) * 0.42
      const st = station(S.hstab, z, 'z')
      const hit = skin.cast(new THREE.Vector3(st.le + st.chord * 0.3, S.hstab.tipLE[1] + 2, side * z), DOWN, 4)
      if (hit) add('exterior-lights', onSkin(dome(0.05, 0.04, 1.3), hit.point, hit.normal.clone().add(new THREE.Vector3(0, 0, -side * 0.6)).normalize(), 0.01), mat.white)
    }
    // Wing (and engine) scan light on the fuselage side, ahead of the wing root.
    {
      const x = S.wing.rootLE[0] - 1.4
      const hit = skin.cast(new THREE.Vector3(x, fus.yc + 0.15, side * 12), new THREE.Vector3(0, 0, -side), 14)
      if (hit) add('exterior-lights', onSkin(dome(0.06, 0.035), hit.point, hit.normal, 0.01), mat.white)
    }
    // Landing lights.
    if (cfg.landing === 'root-le') {
      // Fixed lights behind clear covers in the wing-root leading edge, inboard of the engine (landing and runway turnoff).
      for (const [k, dz] of [0.9, 1.6].entries()) {
        const z = S.wing.rootLE[2] + dz
        const p = wingLE(z)
        if (!p) continue
        const g = dome(0.13 - k * 0.025, 0.06, 1.5)
        add('exterior-lights', onSkin(g, new THREE.Vector3(p.x + 0.02, p.y - 0.02, side * z), new THREE.Vector3(-1, -0.1, 0).normalize(), 0.035), mat.lens)
      }
    } else {
      // Retractable lights stowed flush in the lower skin under the wing root.
      const z = S.wing.rootLE[2] + 1.4
      const st = station(S.wing, z, 'z')
      const hit = skin.cast(new THREE.Vector3(st.le + st.chord * 0.32, 0.05, side * z), UP, 8)
      if (hit) add('exterior-lights', onSkin(dome(0.14, 0.03, 1.3), hit.point, hit.normal, 0.012), mat.lens)
    }
  }
  // Lower red beacon on the belly, where the source has only the upper one.
  if (cfg.lights !== false && cfg.lowerBeacon) {
    const hit = skin.cast(new THREE.Vector3(cfg.lowerBeacon, 0.02, 0), UP, 8)
    if (hit) add('exterior-lights', onSkin(dome(0.11, 0.075, 1.35), hit.point, hit.normal, 0.012), mat.red)
    else note('no belly under the lower beacon')
  }
  // White strobe (and aft position light) under the tail cone.
  if (cfg.lights !== false) {
    let tail: THREE.Vector3 | null = null
    for (let x = S.fin.rootLE[0] + S.fin.rootChord + 0.3; x < S.fin.rootLE[0] + S.fin.rootChord + 12; x += 0.05) {
      const hit = skin.cast(new THREE.Vector3(x, 0.02, 0), UP, 20)
      if (!hit) break
      tail = hit.point
    }
    if (tail) {
      const hit = skin.cast(new THREE.Vector3(tail.x - 0.9, 0.02, 0), UP, 20)
      if (hit) add('exterior-lights', onSkin(dome(0.06, 0.05), hit.point, hit.normal.clone().add(new THREE.Vector3(0.6, 0, 0)).normalize(), 0.01), mat.white)
    }
  }

  // ---- Air data probes.
  const sideHit = (x: number, y: number, side: number) => skin.cast(new THREE.Vector3(x, y, side * 8), new THREE.Vector3(0, 0, -side), 10)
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
  if (!existsSync(join(root, 'public/aircraft', id, 'model.glb'))) {
    console.error(`no model for ${id}`)
    process.exitCode = 1
    continue
  }
  const skin = await loadSkin(id)
  if (args.includes('--survey')) {
    console.log(`=== ${id}\n${survey(skin).join('\n')}`)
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
  const out = join(root, 'assets-src', id, 'details.glb')
  mkdirSync(join(root, 'assets-src', id), { recursive: true })
  await writeGlb(group, out, { generator: 'scripts/build-details.ts' })
  console.log(`${id}: ${report.join('; ')} → assets-src/${id}/details.glb`)
}
