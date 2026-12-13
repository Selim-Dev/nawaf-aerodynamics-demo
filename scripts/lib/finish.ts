/**
 * Surface finishes: which areas of a model are painted, bare metal, rubber and so on.
 *
 * The source models are plain white almost everywhere. Each rule below picks triangles by
 * node name, material name and a box in aircraft-frame metres (nose at X=0, +X aft, +Y up,
 * +Z left; boxes use |Z|, so one rule covers both sides) and gives them a finish. Node names
 * never change, so mapping.json keeps working. Finishes are general and belong to no airline:
 * white fuselage, grey wing, bare-metal leading edges and inlet lips, dark exhaust, black tyres.
 *
 * A rule can ask for a clean edge with `cut`: triangles that cross the box planes of those
 * axes are split there, so a boundary is a straight line instead of following the mesh.
 */
import type { Document, Material, Node, Primitive } from '@gltf-transform/core'
import { KHRMaterialsClearcoat } from '@gltf-transform/extensions'
import * as THREE from 'three'
import { worldMatrix } from './gltf.ts'

interface Paint { color: string; metal: number; rough: number; coat?: number }
export const PAINTS = {
  white: { color: '#f3f4f3', metal: 0, rough: 0.34, coat: 0.6 },
  wing: { color: '#858d95', metal: 0.04, rough: 0.46, coat: 0.15 },
  wingPanel: { color: '#70787f', metal: 0.06, rough: 0.55 },
  control: { color: '#8b939b', metal: 0.04, rough: 0.44, coat: 0.15 },
  bareMetal: { color: '#c3c7ca', metal: 0.92, rough: 0.3 },
  lip: { color: '#d2d5d7', metal: 0.95, rough: 0.2 },
  liner: { color: '#70767b', metal: 0.15, rough: 0.62 },
  nozzle: { color: '#8c7b68', metal: 0.9, rough: 0.36 },
  plug: { color: '#6b6158', metal: 0.88, rough: 0.42 },
  darkDuct: { color: '#26292c', metal: 0.3, rough: 0.7 },
  fan: { color: '#6d737a', metal: 0.9, rough: 0.32 },
  fanDark: { color: '#24272b', metal: 0.55, rough: 0.36 },
  spinner: { color: '#3a3e42', metal: 0.25, rough: 0.4 },
  spiral: { color: '#eceeed', metal: 0, rough: 0.45 },
  tyre: { color: '#17181a', metal: 0, rough: 0.9 },
  hub: { color: '#b4b9bd', metal: 0.75, rough: 0.36 },
  gear: { color: '#c6cbce', metal: 0.12, rough: 0.42, coat: 0.2 },
  chromeRod: { color: '#e2e5e7', metal: 1, rough: 0.12 },
  bay: { color: '#8e9a86', metal: 0.05, rough: 0.6 },
  radome: { color: '#eceded', metal: 0, rough: 0.46, coat: 0.2 },
  seam: { color: '#5d646b', metal: 0.1, rough: 0.7 },
  wingBox: { color: '#8f969b', metal: 0.25, rough: 0.5, coat: 0.05 },
  mask: { color: '#15171a', metal: 0.05, rough: 0.34, coat: 0.5 },
  wiper: { color: '#2c3034', metal: 0.3, rough: 0.5 },
  window: { color: '#07090c', metal: 0.85, rough: 0.07 },
  door: { color: '#eceeee', metal: 0, rough: 0.36, coat: 0.5 },
} satisfies Record<string, Paint>
export type PaintName = keyof typeof PAINTS

export interface FinishRule {
  /** Node name (or an ancestor's). */
  node?: string
  material?: string
  /** x0, x1, y0, y1, |z|0, |z|1 */
  box?: [number, number, number, number, number, number]
  /** Convex outline in plan view (x, |z|); triangles are always split on its edges. */
  plan?: [number, number][]
  /** Distance from a fore-aft line at height y and |z|, between r0 and r1 (engine ducts). */
  axial?: { y: number; z: number; r0?: number; r1?: number }
  /** Distance from a left-right line at x, y, between r0 and r1 (wheels). */
  wheel?: { x: number; y: number; r0?: number; r1?: number }
  /** Faces looking this way only: x/y/z component of the outward normal. */
  facing?: { axis: 'x' | 'y' | 'z'; min?: number; max?: number }
  /** Split triangles on the box planes of these axes. */
  cut?: string
  /** A paint, or `=name` for a material the model already has. */
  to: PaintName | `=${string}`
}

export function applyFinish(doc: Document, frame: THREE.Matrix4, rules: FinishRule[]) {
  const root = doc.getRoot()
  const made = new Map<string, Material>()
  /** SketchUp sources pair a front and a back skin on the same spot, so a finish keeps its surface's sidedness. */
  const materialFor = (name: FinishRule['to'], like: Material | null) => {
    if (name.startsWith('=')) {
      const own = root.listMaterials().find((x) => x.getName() === name.slice(1))
      if (!own) throw new Error(`finish: no material ${name}`)
      return own
    }
    const both = !like || like.getDoubleSided()
    const key = name + (both ? '' : '-front')
    const hit = made.get(key)
    if (hit) return hit
    const p: Paint = PAINTS[name as PaintName]
    const c = new THREE.Color(p.color)
    const m = root.listMaterials().find((x) => x.getName() === `finish-${key}`) ?? doc.createMaterial(`finish-${key}`)
    m.setBaseColorFactor([c.r, c.g, c.b, 1]).setMetallicFactor(p.metal).setRoughnessFactor(p.rough).setDoubleSided(both)
    if (p.coat) m.setExtension('KHR_materials_clearcoat', doc.createExtension(KHRMaterialsClearcoat).createClearcoat().setClearcoatFactor(p.coat).setClearcoatRoughnessFactor(0.14))
    made.set(key, m)
    return m
  }
  for (const [ri, rule] of rules.entries()) {
    const nodeRe = rule.node ? new RegExp(rule.node) : null
    const matRe = rule.material ? new RegExp(rule.material) : null
    const done = new Set<Primitive>()
    let painted = 0
    for (const node of root.listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      if (nodeRe) {
        let hit = false
        for (let n: Node | null = node; n && !hit; n = n.getParentNode()) hit = nodeRe.test(n.getName())
        if (!hit) continue
      }
      const m = worldMatrix(node).premultiply(frame)
      // A mirrored frame flips the winding, so the geometric normal needs the matching sign.
      const flip = m.determinant() < 0 ? -1 : 1
      for (const prim of [...mesh.listPrimitives()]) {
        if (done.has(prim) || prim.getMode() !== 4 || !prim.getIndices()) continue
        if (matRe && !matRe.test(prim.getMaterial()?.getName() ?? '(none)')) continue
        done.add(prim)
        const planes = [...(rule.box && rule.cut ? boxPlanes(rule.box, rule.cut) : []), ...(rule.plan ? planPlanes(rule.plan) : [])]
        if (planes.length) splitOnPlanes(doc, prim, m, planes)
        const pos = prim.getAttribute('POSITION')!
        const idx = prim.getIndices()!.getArray()!
        const inside: number[] = [], outside: number[] = []
        const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
        const c = new THREE.Vector3(), n = new THREE.Vector3(), e = new THREE.Vector3(), el: number[] = []
        for (let i = 0; i < idx.length; i += 3) {
          for (let k = 0; k < 3; k++) p[k].fromArray(pos.getElement(idx[i + k], el)).applyMatrix4(m)
          c.copy(p[0]).add(p[1]).add(p[2]).multiplyScalar(1 / 3)
          const az = Math.abs(c.z)
          let ok = true
          if (rule.box) {
            const [x0, x1, y0, y1, z0, z1] = rule.box
            ok = c.x >= x0 && c.x <= x1 && c.y >= y0 && c.y <= y1 && az >= z0 && az <= z1
          }
          if (ok && rule.plan) ok = inPlan(rule.plan, c.x, az)
          if (ok && rule.axial) {
            const r = Math.hypot(c.y - rule.axial.y, az - rule.axial.z)
            ok = r >= (rule.axial.r0 ?? 0) && r <= (rule.axial.r1 ?? Infinity)
          }
          if (ok && rule.wheel) {
            const r = Math.hypot(c.x - rule.wheel.x, c.y - rule.wheel.y)
            ok = r >= (rule.wheel.r0 ?? 0) && r <= (rule.wheel.r1 ?? Infinity)
          }
          if (ok && rule.facing) {
            n.copy(p[1]).sub(p[0]).cross(e.copy(p[2]).sub(p[0])).normalize().multiplyScalar(flip)
            const v = n[rule.facing.axis]
            ok = v >= (rule.facing.min ?? -2) && v <= (rule.facing.max ?? 2)
          }
          ;(ok ? inside : outside).push(idx[i], idx[i + 1], idx[i + 2])
        }
        if (!inside.length) continue
        painted += inside.length / 3
        if (!outside.length) { prim.setMaterial(materialFor(rule.to, prim.getMaterial())); continue }
        const buffer = root.listBuffers()[0]
        const make = (list: number[]) => doc.createAccessor().setType('SCALAR').setArray(pos.getCount() > 65535 ? Uint32Array.from(list) : Uint16Array.from(list)).setBuffer(buffer)
        const g = doc.createPrimitive().setIndices(make(inside)).setMaterial(materialFor(rule.to, prim.getMaterial())).setExtras({ ...prim.getExtras() })
        for (const sem of prim.listSemantics()) g.setAttribute(sem, prim.getAttribute(sem))
        mesh.addPrimitive(g)
        done.add(g)
        prim.setIndices(make(outside))
      }
    }
    console.log(`finish     ${String(Math.round(painted)).padStart(6)} triangles ${rule.to} (rule ${ri + 1}${rule.node ? ' ' + rule.node.slice(0, 40) : ''}${rule.material ? ' ' + rule.material.slice(0, 40) : ''})`)
    if (!painted) console.warn(`           rule ${ri + 1} matched nothing`)
  }
}

/** Split every triangle that crosses one of the box planes, adding interpolated vertices. */
type Plane = (v: THREE.Vector3) => number
function boxPlanes(box: number[], axes: string) {
  const planes: Plane[] = []
  const at = (axis: 'x' | 'y' | 'z', value: number) => planes.push((v) => v[axis] - value)
  if (axes.includes('x')) { at('x', box[0]); at('x', box[1]) }
  if (axes.includes('y')) { at('y', box[2]); at('y', box[3]) }
  if (axes.includes('z')) { at('z', box[4]); at('z', -box[4]); at('z', box[5]); at('z', -box[5]) }
  return planes
}
/** Signed distance from each edge of a plan outline. */
const edgeDistances = (plan: [number, number][], x: number, z: number) => plan.map(([x0, z0], i) => {
  const [x1, z1] = plan[(i + 1) % plan.length]
  return ((x1 - x0) * (z - z0) - (z1 - z0) * (x - x0)) / Math.hypot(x1 - x0, z1 - z0)
})
const planPlanes = (plan: [number, number][]): Plane[] => plan.flatMap((_, i) => [1, -1].map((side) => (v: THREE.Vector3) => edgeDistances(plan, v.x, side * v.z)[i]))
const inPlan = (plan: [number, number][], x: number, z: number) => {
  const d = edgeDistances(plan, x, z)
  return d.every((q) => q >= 0) || d.every((q) => q <= 0)
}
export function splitOnPlanes(doc: Document, prim: Primitive, m: THREE.Matrix4, planes: Plane[]) {
  const sems = prim.listSemantics()
  const data = sems.map((s) => {
    const a = prim.getAttribute(s)!
    return { s, size: a.getElementSize(), type: a.getType(), values: Array.from(a.getArray()!, Number), array: a.getArray()!, normalized: a.getNormalized() }
  })
  const at = data.find((d) => d.s === 'POSITION')!
  let idx = Array.from(prim.getIndices()!.getArray()!, Number)
  let added = 0
  const v = new THREE.Vector3()
  for (const plane of planes) {
    const dist = (i: number) => {
      v.fromArray(at.values, i * 3).applyMatrix4(m)
      return plane(v)
    }
    const next: number[] = []
    const edges = new Map<string, number>()
    const mid = (a: number, b: number, da: number, db: number) => {
      const key = a < b ? `${a},${b}` : `${b},${a}`
      const hit = edges.get(key)
      if (hit !== undefined) return hit
      const t = da / (da - db)
      const n = at.values.length / 3
      for (const d of data) for (let k = 0; k < d.size; k++) {
        const va = d.values[a * d.size + k]
        d.values.push(va + (d.values[b * d.size + k] - va) * t)
      }
      edges.set(key, n)
      added++
      return n
    }
    for (let i = 0; i < idx.length; i += 3) {
      const t = [idx[i], idx[i + 1], idx[i + 2]]
      const d = t.map(dist)
      const s = d.map((x) => (Math.abs(x) < 1e-5 ? 0 : Math.sign(x)))
      if (!(s.includes(1) && s.includes(-1))) { next.push(...t); continue }
      // Rotate so the vertex alone on its side (or on the plane) comes first.
      const zero = s.indexOf(0)
      let k = zero >= 0 ? zero : s.findIndex((x, j) => x !== s[(j + 1) % 3] && x !== s[(j + 2) % 3])
      if (k < 0) k = 0
      const [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]]
      const [da, db, dc] = [d[k], d[(k + 1) % 3], d[(k + 2) % 3]]
      if (zero >= 0) {
        const q = mid(b, c, db, dc)
        next.push(a, b, q, a, q, c)
      } else {
        const q = mid(a, b, da, db), r = mid(a, c, da, dc)
        next.push(a, q, r, q, b, c, q, c, r)
      }
    }
    idx = next
  }
  if (!added) return
  const buffer = doc.getRoot().listBuffers()[0]
  for (const d of data) {
    const Type = d.array.constructor as unknown as { from(a: number[]): typeof d.array }
    prim.setAttribute(d.s, doc.createAccessor().setType(d.type).setNormalized(d.normalized).setArray(Type.from(d.values)).setBuffer(buffer))
  }
  const count = at.values.length / 3
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(count > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx)).setBuffer(buffer))
}

export const FINISHES: Record<string, FinishRule[]> = {
  a320: [
    // Gaps round the slats, flaps, spoilers and ailerons (the source's own outline meshes).
    { material: '^Material\\.052$', to: 'seam' },
    { node: '^Cylinder\\.(005|014|015)$', to: 'window' },
    { node: '^(Cube\\.009|Cube\\.030|Cylinder\\.021|Cylinder\\.007)$', to: 'wiper' },
    { node: '^Cylinder\\.122$', to: 'seam' },
    { node: '^Cylinder\\.076$|^Cylinder\\.119$|^Cube\\.005$|^Cube\\.01[3-6]$', to: 'wing' },
    { node: '^Cylinder\\.(101|103|105|107|110|112|114|116|118|120)$', to: 'control' },
    { node: '^Cylinder\\.(123|125|127|129|131)$', to: 'bareMetal' },
    { node: '^Cylinder\\.011$', to: 'wing' },
    { material: '^Material\\.034$', to: 'hub' },
    { material: '^Material\\.016$', box: [4, 6, -1, 1.4, 0, 6], to: 'tyre' },
  ],
  a330: [
    // The bare metal of slats 1 and 2 ends at the joint lines beside the pylon (scripts/lib/detailA330Wing.ts).
    { material: '^Color_003$', box: [20, 43, 4.3, 8, 3, 31], plan: [[26.3, 9.026], [27.35, 8.32], [27.6, 9.4], [26.6, 9.4]], to: 'wing' },
    { material: '^Cor_da_Asa$', box: [20, 43, 4.3, 8, 3, 31], plan: [[26.9, 10.061], [27.67, 9.867], [28.09, 10.52], [27.2, 10.52]], to: 'bareMetal' },
    { material: '^Cor_da_Asa$', to: 'wing' },
    { material: '^DarkGray_1$', box: [20, 43, 2.5, 8, 3, 31], to: 'wingPanel' },
    { material: '^0131_Silver$', box: [20, 43, 2.5, 8, 3, 31], to: 'wingBox' },
    // Slats, outboard of the fuselage and ahead of the spar; the same paint is also on the pylons.
    { material: '^Color_003$', box: [20, 43, 4.3, 8, 3, 31], to: 'bareMetal' },
    { material: '^0020_Red_2$', box: [6, 7.5, 1.2, 3, -1, 1], to: 'white' },
    // The black surround of the flight-deck windows (A330-941 D-ANRI, 3B-NBV).
    { material: '^(Derrick_Pager|0136_Charcoal)$', box: [1.3, 3.6, 5.66, 6.45, 0, 1.8], to: 'mask' },
    // Inner copy of the fuselage skin: pale, so hairline gaps between facets do not read as dark scratches.
    { material: '^material_8$', box: [1.2, 62.8, 1.7, 8.3, 0, 3.3], to: 'white' },
    // Inside of the wing-root lamp bay.
    { material: '^material(_0)?$', box: [22.6, 22.92, 3.97, 4.25, 3.7, 4.02], to: 'darkDuct' },
    { material: '^0131_Silver_1$', box: [54, 64, 5, 9, 1.3, 10], to: 'wing' },
  ],
  b787: [
    { node: '^1MainWing(_79|\\.005_152)$', material: '^Body$', to: 'wing' },
    { node: '^1MainWing\\.0(06|07|08|04|09|10|11|12|13|14|15|16)_1', material: '^Body$', to: 'control' },
    { node: '^1FlapRail|^1Rail', material: '^Body$', to: 'control' },
    { node: '^1HorizontalStabilizer', material: '^Body$', to: 'wing' },
    { material: '^Rubber$', to: 'tyre' },
  ],
  b777: [
    { node: '^Cylinder(\\.002)?$', material: '^Material\\.002$', to: 'window' },
    { material: '^Material\\.(083|065)$', to: 'seam' },
    { node: '^Cylinder\\.(094|001)_Material\\.004_0$', to: 'seam' },
    { node: '^wing', material: '^Material\\.058$', to: 'wing' },
    // Bare-metal leading edges of the wing, outboard of the joint at the fixed root (photographs of 777-300ERs).
    { node: '^wing', material: '^finish-wing', box: [26, 49, 2.5, 8.5, 4.38, 33], facing: { axis: 'x', max: -0.56 }, cut: 'z', to: 'bareMetal' },
    // Flush square inlays of the source, forward of the wing: photographs of 777-300ERs show only round ports here
    // (the static ports are in lib/detailB777.ts). They are part of the skin, so they take its paint.
    { node: '^Cylinder\\.(094|001)_Material\\.02[06]_0$', box: [14, 18.5, 2.8, 4.2, 0, 3], to: '=Material.001' },
    // Retain the original belly skin under the two rebuilt outflow openings.
    { node: '^Cylinder\\.094_Material\\.02[06]_0$', box: [7.74, 8.33, 3.14, 3.51, 1.39, 1.95], to: '=Material.001' },
    { node: '^Cylinder\\.094_Material\\.02[06]_0$', box: [60.44, 61.00, 3.78, 4.19, 0.75, 1.55], to: '=Material.001' },
    { material: '^skin-patch$', to: '=Material.001' },
    { node: '^Cylinder\\.011', to: 'wing' },
    { material: '^Material\\.(057|033|059|029)$', box: [4, 40, -1, 1.6, 0, 7], to: 'tyre' },
    { material: '^Material\\.03[02]$', to: 'hub' },
  ],
}
