/**
 * A330-941 walk-around items that the source model lacks. build-details.ts calls buildA330Walk; meshes are named for
 * mapping.json. Frame: metres, nose X=0, +X aft, +Y up, +Z left. One line per item: what, mesh (part), source, measure.
 *
 * - Fuel-vent NACA flame arrestor in access panel 550DB (650DB right) and wing overpressure protector 550EB (650EB),
 *   under both outer wings: 'fuel-vent-naca' and 'fuel-vent-protector' (wings; one mesh per finish for both wings). Stations: Airbus
 *   "A330 Aircraft Characteristics" (Dec 01/25, assets-src/docs/a330/AC_A330_20251201.pdf) p.422, 5-4-6 rows for the
 *   A330-300 and A330-900: NACA flame arrestor 39.12 m aft of the nose and 26.53 m from the centreline, overpressure
 *   protector 39.48 m and 27.17 m. Shapes: p.427, FIGURE-5-4-6-991-002-A01 (rounded-square panel carrying a NACA
 *   inlet, oval panel with a central disc; "LH side shown, RH side symmetrical"). Sizes scaled on that drawing by the
 *   0.73 m between the two published centres: NACA panel about 0.53 m square, inlet about 0.26 m long and 0.075 m
 *   wide at its mouth, protector panel about 0.31 x 0.40 m with a 0.07 m disc. The drawing is isometric: sizes are
 *   approximate (about +/-30 %). The panels' fasteners are not drawn. They are cast on the delivered wing and passed
 *   through the inverse of the delivery recipe's span and planform registration (see toSource below).
 */
import * as THREE from 'three'
import { Collector, V, seam, material, type Add, type Cast } from './detailAirbusKit.ts'
import { fitWingStation, wingSpanFits } from './registerWingSpan.ts'
import { a330WingLift, a330WingShift, wingPlan } from './a330WingPlan.ts'
import { MeshBVH } from 'three-mesh-bvh'
import { existsSync, readFileSync } from 'node:fs'
import { frameMatrix, readDoc, worldMatrix } from './gltf.ts'
import { castOn, fill, nacaPlan, ramp, scoopDark, seamGrey, type XY } from './walkB787.ts'

type Skin = { cast: Cast; originalWing: boolean }

const NACA = { x: 39.12, z: 26.53 }
const PROTECTOR = { x: 39.48, z: 27.17 }
const disc = () => material('walk-protector-disc', '#6d747a', 0.5, 0.35)

/**
 * The delivery recipe registers the source wing in span (registerWingSpan.ts), then moves it fore and aft onto the
 * Airbus planform and changes its depth (a330WingPlan.ts), vertex by vertex. The skin's large flat facets cannot
 * follow that curved map exactly, so these panels are cast on the delivered skin (the shipped model) and each vertex
 * is passed through the inverse map: the recipe then returns it exactly onto those facets.
 */
function toSource(p: THREE.Vector3) {
  const z = Math.sign(p.z) * fitWingStation(Math.abs(p.z), wingSpanFits.a330, true)
  let y = p.y
  for (let i = 0; i < 8; i++) y = p.y - a330WingLift(p.x, y, p.z)
  const reach = Math.max(0, Math.min(1, (y - 2.98) / 0.38))
  let x = p.x
  for (let i = 0; i < 12; i++) x = p.x - a330WingShift({ x, z: p.z }) * reach
  return V(x, y, z)
}
function toSourceGeometry(g: THREE.BufferGeometry) {
  const pos = g.getAttribute('position') as THREE.BufferAttribute, v = V(0, 0, 0)
  for (let i = 0; i < pos.count; i++) { const q = toSource(v.fromBufferAttribute(pos, i)); pos.setXYZ(i, q.x, q.y, q.z) }
  g.computeVertexNormals()
  return g
}

/** Rays against the shipped model's skin (its walk-around details left out), in the aircraft frame. */
async function deliveredSkin(): Promise<Cast | null> {
  const root = new URL('../../', import.meta.url).pathname
  const model = root + 'public/aircraft/a330/model.glb'
  if (!existsSync(model)) return null
  const frame = frameMatrix(JSON.parse(readFileSync(root + 'src/data/aircraft/a330/aircraft.json', 'utf8')).frame)
  const doc = await readDoc(model)
  const positions: number[] = [], owner: string[] = [], el = [0, 0, 0], v = V(0, 0, 0)
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    let detail = false
    for (let p: typeof node | null = node; p && !detail; p = p.getParentNode()) detail = p.getName() === 'walkaround-details'
    if (detail) continue
    const m = worldMatrix(node).premultiply(frame)
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const pos = prim.getAttribute('POSITION')!, idx = prim.getIndices()?.getArray()
      const n = idx ? idx.length : pos.getCount()
      for (let i = 0; i < n; i++) {
        pos.getElement(idx ? idx[i] : i, el)
        v.set(el[0], el[1], el[2]).applyMatrix4(m)
        positions.push(v.x, v.y, v.z)
        if (i % 3 === 0) owner.push(node.getName())
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  const bvh = new MeshBVH(geometry), ray = new THREE.Ray()
  return (origin, dir, far = 200) => {
    ray.set(origin, dir.clone().normalize())
    const hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, far)
    if (!hit) return null
    const n = hit.face!.normal.clone()
    if (n.dot(ray.direction) > 0) n.negate()
    return { point: hit.point.clone(), normal: n, node: owner[Math.floor(hit.face!.a / 3)] }
  }
}

/** Rounded square of side s with corner radius r, as (u, v) points. */
function roundSquare(s: number, r: number, n = 4): XY[] {
  const h = s / 2 - r, out: XY[] = []
  for (const [cu, cv, a0] of [[h, h, 0], [-h, h, 90], [-h, -h, 180], [h, -h, 270]] as const)
    for (let i = 0; i <= n; i++) { const a = ((a0 + (90 * i) / n) * Math.PI) / 180; out.push([cu + r * Math.cos(a), cv + r * Math.sin(a)]) }
  return out
}
const oval = (a: number, b: number, n = 28): XY[] => Array.from({ length: n }, (_, i) => [a * Math.cos((i / n) * Math.PI * 2), b * Math.sin((i / n) * Math.PI * 2)])

function wingVents(out: Collector, cast: Cast, finish: (g: THREE.BufferGeometry) => THREE.BufferGeometry) {
  const up = V(0, 1, 0), down = V(0, -1, 0)
  const below = (p: THREE.Vector3) => p.y > 4.5
  const put = (name: string, g: THREE.BufferGeometry | null, m: THREE.Material) => { if (g) out.add(name, finish(g), m) }
  // Row direction from the NACA panel to the protector (both wings mirror it).
  const row = new THREE.Vector2(PROTECTOR.x - NACA.x, PROTECTOR.z - NACA.z).normalize()
  for (const side of [1, -1] as const) {
    const site = (x: number, span: number) => V(x, 3.4, side * span)
    // NACA panel: square sides along x and the span, the inlet along the airflow.
    {
      const at = (u: number, v: number) => site(NACA.x + u, NACA.z + v)
      put('fuel-vent-naca', seam(cast, roundSquare(0.53, 0.12).map(([u, v]) => at(u, v)), () => up, { closed: true, width: 0.008, step: 0.03, lift: 0.0025, far: 6, keep: below }), seamGrey())
      const plan = fill(cast, at, nacaPlan(0.26, 0.075, 0.02), up, 0.002, down)
      // The mouth lies on the ramp (both are mapped back after this).
      const mouth = fill(plan ? castOn(plan, cast) : cast, at, nacaPlan(0.26, 0.075, 0.02, 0.66, 5), up, 0.001, down)
      put('fuel-vent-naca', plan, ramp())
      put('fuel-vent-naca', mouth, scoopDark())
    }
    // Overpressure protector: oval along the row, a disc at its centre.
    {
      const at = (u: number, v: number) => site(PROTECTOR.x + u * row.x - v * row.y, PROTECTOR.z + u * row.y + v * row.x)
      put('fuel-vent-protector', seam(cast, oval(0.2, 0.155).map(([u, v]) => at(u, v)), () => up, { closed: true, width: 0.008, step: 0.03, lift: 0.0025, far: 6, keep: below }), seamGrey())
      put('fuel-vent-protector', fill(cast, at, oval(0.035, 0.035, 16), up, 0.003, down), disc())
      put('fuel-vent-protector', seam(cast, oval(0.035, 0.035, 16).map(([u, v]) => at(u, v)), () => up, { closed: true, width: 0.006, step: 0.01, lift: 0.0035, far: 6, keep: below }), seamGrey())
    }
  }
}

export async function buildA330Walk(skin: Skin, add: Add) {
  const out = new Collector()
  // On the source skin (the delivery recipe), cast on the delivered wing and map back; on the delivered model, directly.
  const delivered = skin.originalWing ? await deliveredSkin() : null
  if (skin.originalWing && !delivered) console.warn('walkA330: no public/aircraft/a330/model.glb to cast on: the wing fuel vents are left out of this build')
  else wingVents(out, delivered ?? skin.cast, delivered ? toSourceGeometry : (g) => g)
  out.flush(add)
}
