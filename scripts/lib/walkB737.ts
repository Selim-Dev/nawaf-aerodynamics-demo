/**
 * Boeing 737-8 (737 MAX 8, CFM LEAP-1B) walk-around items the source model lacks, laid on the shipped skin by rays
 * (scripts/build-details.ts `cast`). Frame: metres, nose X=0, +X aft, +Y up, +Z left. Engine 1 is the left engine.
 *
 * - engine-1, engine-2: fan-nozzle chevrons. The source ends both fan nozzles in a plain round lip; the LEAP-1B of the
 *   737 MAX has a saw-tooth (chevron) trailing edge. Photographs looked at only, never copied in:
 *   "CFM LEAP-1B engine side view.jpg" (Hugo LUC, CC BY-SA 4.0, Ryanair 737-8200, long-lens side view): eight tips from the
 *   pylon down; their heights fit an even spacing of 19° (rms 23 px on a 2350 px enlargement); root-to-tip depth 0.092 of
 *   the nacelle's largest diameter (130 px against 1412 px). "CFMI LEAP 1B engine from a Boeing 737-8 MAX.jpg" (CC0,
 *   Alghero) and "Rear of Engine Detail On EI-IJR.jpg" (Tim Sheerman-Chase, CC BY 2.0, Ryanair 737-8200): the same
 *   saw-tooth all round, starting right under the pylon. Built: 18 tabs 19° apart with the 18° left over at the top
 *   (the pylon), each 19° wide at the lip, 0.092 × the measured largest diameter long, continuing the cowl's own taper,
 *   on the model's lip measured at every degree. Tab thickness 8 mm and the rounded tips are generic.
 * - passenger-doors (forward service door, right; buildB737ServiceDoor): the source draws it as a mirror of the left entry
 *   door (centre 5.02 m, 0.86 × 1.83 m). Boeing D6-38A004 Rev K: 2.7.1 (p.2-26) "FWD SERVICE DOOR NO. 1, RIGHT" centre
 *   15-4 (4.67 m) aft of the nose, the left entry door 16-6 (5.03 m); 2.7.5 (p.2-30) 30 × 65 in (0.762 × 1.651 m); 2.3.2
 *   (p.2-14) one sill height for the left and right forward doors. The source's door outlines and viewports are inlays
 *   filling slots in the fuselage skin: build-models drops the right forward ones (`--drop`), and covers in the fuselage's
 *   paint close the slots from 1.5 mm under the skin, 6 mm wider than them (the simplified skin on its 14-bit grid no longer
 *   meets an inlay exactly). The service door is drawn on the skin at its own station with the left door's outline (13 mm
 *   strip, 0.08 m corners, its grey), sill and viewport (0.126 m, 1.15 m above the sill), centred.
 */
import * as THREE from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { Collector, V, loft, material, type Add, type Cast } from './detailAirbusKit.ts'
import { readDoc, worldMatrix } from './gltf.ts'

const DEG = Math.PI / 180
const COUNT = 18, PITCH = 19 * DEG, DEPTH_SHARE = 0.092, THICK = 0.008

/** Unit vector at angle `th` from the top of the nacelle, positive towards the outboard side. */
const radial = (th: number, side: 1 | -1) => V(0, Math.cos(th), side * Math.sin(th))

function fitCircle(pts: [number, number][]) {
  // Algebraic (Kasa) fit: y² + z² + a y + b z + c = 0.
  let syy = 0, szz = 0, syz = 0, sy = 0, sz = 0, sr = 0, syr = 0, szr = 0
  for (const [y, z] of pts) {
    const r = y * y + z * z
    syy += y * y; szz += z * z; syz += y * z; sy += y; sz += z; sr += r; syr += y * r; szr += z * r
  }
  const n = pts.length
  const M = new THREE.Matrix3().set(syy, syz, sy, syz, szz, sz, sy, sz, n)
  const rhs = V(-syr, -szr, -sr).applyMatrix3(M.invert())
  const yc = -rhs.x / 2, zc = -rhs.y / 2
  return { yc, zc, r: Math.sqrt(yc * yc + zc * zc - rhs.z) }
}

function nozzle(cast: Cast, side: 1 | -1, log: string[]) {
  // Engine centre: fit a circle to the cowl just ahead of the nozzle lip, from rays aimed at a first guess. Rays that
  // land on the pylon, the wing-body fairing or the gear (radius outside 0.75-1.15 m) are left out.
  let yc = 1.7, zc = side * 4.9
  const at = (x: number, th: number, reach = 1.4) => {
    const d = radial(th, side), c = V(x, yc, zc)
    const h = cast(c.clone().addScaledVector(d, reach), d.clone().negate(), reach)
    if (!h) return null
    const rel = h.point.clone().sub(c)
    rel.x = 0
    return { r: rel.length(), point: h.point }
  }
  for (let pass = 0; pass < 4; pass++) {
    const pts: [number, number][] = []
    for (let a = 20; a <= 340; a += 2) {
      const h = at(16.62, a * DEG)
      if (h && h.r > 0.75 && h.r < 1.15) pts.push([h.point.y, h.point.z])
    }
    const f = fitCircle(pts)
    yc = f.yc
    zc = f.zc
  }
  // Largest diameter: outboard and bottom rays along the cowl.
  let rMax = 0
  for (let x = 13.2; x < 16.6; x += 0.05) for (const a of [90, 135, 180]) {
    const h = at(x, a * DEG)
    if (h && h.r > 0.7 && h.r < 1.35) rMax = Math.max(rMax, h.r)
  }
  // The lip, degree by degree: the last station where a ray still lands on the cowl.
  const lip = new Map<number, { x: number; r: number; slope: number }>()
  for (let a = 24; a <= 336; a++) {
    const th = a * DEG
    let prev = at(16.45, th)
    if (!prev || prev.r < 0.75 || prev.r > 1.15) continue
    let x0 = 16.45, x1 = NaN
    for (let x = 16.45; x < 17.3; x += 0.004) {
      const h = at(x, th)
      if (!h || h.r < prev.r - 0.06 || h.r > prev.r + 0.06) {
        x1 = x
        break
      }
      prev = h
      x0 = x
    }
    if (Number.isNaN(x1)) continue
    const rLast = prev.r
    for (let i = 0; i < 10; i++) {
      const m = (x0 + x1) / 2, h = at(m, th)
      if (h && Math.abs(h.r - rLast) < 0.06) x0 = m
      else x1 = m
    }
    // The cowl's line ahead of its rounded lip, carried on to the lip station: the tabs continue the skin.
    const rA = at(x0 - 0.25, th)?.r, rB = at(x0 - 0.06, th)?.r
    if (!rA || !rB) continue
    const slope = (rB - rA) / 0.19
    lip.set(a, { x: x0, r: rB + slope * 0.06, slope })
  }
  const vals = [...lip.values()]
  const slope = vals.reduce((s, v) => s + v.slope, 0) / vals.length
  log.push(`${side > 0 ? 'left' : 'right'} nozzle: centre y ${yc.toFixed(3)} z ${zc.toFixed(3)}, largest diameter ${(2 * rMax).toFixed(3)}, ` +
    `lip x ${Math.min(...vals.map((v) => v.x)).toFixed(3)}-${Math.max(...vals.map((v) => v.x)).toFixed(3)} r ${Math.min(...vals.map((v) => v.r)).toFixed(3)}-${Math.max(...vals.map((v) => v.r)).toFixed(3)}, taper ${slope.toFixed(3)}, ${lip.size} degrees measured`)
  const near = (a: number) => {
    const k = Math.round(a)
    for (let d = 0; d < 60; d++) for (const s of [k + d, k - d]) { const v = lip.get(s); if (v) return v }
    throw new Error('737 nozzle lip not found near ' + a)
  }
  // Linear between measured degrees.
  const lipAt = (deg: number) => {
    const a = Math.floor(deg), b = a + 1, t = deg - a, A = near(a), B = near(b)
    return { x: A.x + (B.x - A.x) * t, r: A.r + (B.r - A.r) * t }
  }
  return { yc, zc, rMax, slope, lipAt }
}

export function buildB737Walkaround(cast: Cast, add: Add) {
  const out = new Collector()
  const log: string[] = []
  const paint = material('nacelle-chevron', '#ffffff', 0.6, 0)
  let tris = 0
  for (const side of [1, -1] as const) {
    const n = nozzle(cast, side, log)
    const depth = DEPTH_SHARE * 2 * n.rMax
    const name = side > 0 ? 'engine-1' : 'engine-2'
    const NU = 8, NV = 6
    for (let k = 0; k < COUNT; k++) {
      const centre = 180 + (k - (COUNT - 1) / 2) * (PITCH / DEG)
      const half = PITCH / DEG / 2
      const rows: THREE.Vector3[][] = []
      for (let i = 0; i <= NU; i++) {
        const u = i / NU
        // Straight sides, then a round end over the last fifth.
        const f = u <= 0.8 ? 1 - u : 0.2 * Math.sqrt(Math.max(0, 1 - ((u - 0.8) / 0.2) ** 2))
        const ring: THREE.Vector3[] = []
        const pt = (v: number, lift: number) => {
          const deg = centre + v * half * Math.max(f, 0.0005)
          const l = n.lipAt(deg)
          const r = l.r + n.slope * u * depth + lift
          return V(l.x + u * depth, n.yc, n.zc).addScaledVector(radial(deg * DEG, side), r)
        }
        for (let j = 0; j <= NV; j++) ring.push(pt(-1 + (2 * j) / NV, -0.0005))
        for (let j = NV; j >= 0; j--) ring.push(pt(-1 + (2 * j) / NV, -THICK))
        rows.push(ring)
      }
      const g = loft(rows, { closed: true, capStart: true })
      tris += g.index!.count / 3
      out.add(name, g, paint)
    }
  }
  out.flush(add)
  console.log(`b737 walk-around: ${tris} triangles; ${log.join('; ')}`)
}

/** Box (aircraft frame) of the source's right forward door outline and viewport; build-models drops the same triangles. */
export const B737_RIGHT_DOOR_BOX = { x: [4.45, 5.6], y: [2.8, 4.9], z: [-2.5, -0.5] }
const SERVICE_DOOR = { x: 4.67, width: 0.762, height: 1.651 }
/** The source's forward door outline (right: the mirror of the left entry door): outer edge, strip width, corner radius. */
const OLD = { x0: 4.5893, x1: 5.452, y0: 2.9317, y1: 4.7569 }
const OUTLINE = { strip: 0.013, corner: 0.08 }
/** The source's door viewport: a disc 0.126 m across, 1.15 m above the sill. */
const VIEWPORT = { x: 5.0163, y: 4.0782, r: 0.063 }
/** The redrawn door stands 3 mm off the skin (above the 14-bit position grid of the 40 m fuselage, ±1.2 mm). */
const OFF = 0.003
/** The slot cover lies 1.5 mm under the skin and 6 mm past each edge of a slot. */
const SINK = -0.0015, MARGIN = 0.006

type SkinPoint = { p: THREE.Vector3; n: THREE.Vector3 }

/** A closed rounded rectangle in side view, from its outer edge: [x, y, outward x, outward y], every centimetre. */
function roundedRect(x0: number, x1: number, y0: number, y1: number, r: number) {
  const path: [number, number, number, number][] = []
  const line = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number) => {
    const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 0.01))
    for (let i = 0; i < n; i++) path.push([ax + ((bx - ax) * i) / n, ay + ((by - ay) * i) / n, nx, ny])
  }
  const arc = (cx: number, cy: number, from: number) => {
    for (let i = 0; i < 12; i++) {
      const t = from + (i / 12) * (Math.PI / 2)
      path.push([cx + r * Math.cos(t), cy + r * Math.sin(t), Math.cos(t), Math.sin(t)])
    }
  }
  line(x1, y0 + r, x1, y1 - r, 1, 0); arc(x1 - r, y1 - r, 0)
  line(x1 - r, y1, x0 + r, y1, 0, 1); arc(x0 + r, y1 - r, Math.PI / 2)
  line(x0, y1 - r, x0, y0 + r, -1, 0); arc(x0 + r, y0 + r, Math.PI)
  line(x0 + r, y0, x1 - r, y0, 0, -1); arc(x1 - r, y0 + r, Math.PI * 1.5)
  return path
}

/** Quads between rows of skin points (rows along a path, points across it), each triangle facing out along the skin. */
function strip(rows: SkinPoint[][], closed: boolean) {
  const pos: number[] = [], nrm: number[] = [], index: number[] = []
  const w = rows[0].length
  const pts = rows.flat()
  for (const s of pts) { pos.push(...s.p.toArray()); nrm.push(...s.n.toArray()) }
  const tri = (a: number, b: number, c: number) => {
    const face = pts[b].p.clone().sub(pts[a].p).cross(pts[c].p.clone().sub(pts[a].p))
    if (face.dot(pts[a].n) >= 0) index.push(a, b, c)
    else index.push(a, c, b)
  }
  for (let i = 0; i < (closed ? rows.length : rows.length - 1); i++) {
    const j = (i + 1) % rows.length
    for (let k = 0; k < w - 1; k++) {
      const p = i * w + k, q = j * w + k
      tri(p, q, p + 1)
      tri(p + 1, q, q + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
  g.setIndex(index)
  return g
}

export async function buildB737ServiceDoor(source: string, frame: THREE.Matrix4, add: Add) {
  const doc = await readDoc(source)
  const B = B737_RIGHT_DOOR_BOX
  const inBox = (p: THREE.Vector3) => p.x > B.x[0] && p.x < B.x[1] && p.y > B.y[0] && p.y < B.y[1] && p.z > B.z[0] && p.z < B.z[1]
  // The source's skin, closed: the fuselage (Object_34) and the right forward door's inlays (outline Object_52, viewport
  // Object_54), with their smooth normals.
  const pos: number[] = [], nrm: number[] = []
  let inlays = 0
  const el = [0, 0, 0], v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (const node of doc.getRoot().listNodes()) {
    const name = node.getName()
    if (!node.getMesh() || !/^Object_(34|52|54)$/.test(name)) continue
    const m = worldMatrix(node).premultiply(frame)
    const nm = new THREE.Matrix3().getNormalMatrix(m)
    for (const prim of node.getMesh()!.listPrimitives()) {
      const P = prim.getAttribute('POSITION')!, N = prim.getAttribute('NORMAL')!, idx = prim.getIndices()!.getArray()!
      for (let t = 0; t < idx.length; t += 3) {
        for (let k = 0; k < 3; k++) v[k].fromArray(P.getElement(idx[t + k], el)).applyMatrix4(m)
        if (name !== 'Object_34') {
          if (!inBox(v[0].clone().add(v[1]).add(v[2]).multiplyScalar(1 / 3))) continue
          inlays++
        }
        for (let k = 0; k < 3; k++) {
          pos.push(...v[k].toArray())
          nrm.push(...new THREE.Vector3().fromArray(N.getElement(idx[t + k], el)).applyMatrix3(nm).normalize().toArray())
        }
      }
    }
  }
  if (inlays < 500) throw new Error('737 service door: the right forward door inlays were not found')
  const skin = new THREE.BufferGeometry()
  skin.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  const bvh = new MeshBVH(skin)
  const ray = new THREE.Ray()
  const bary = new THREE.Vector3(), tri = new THREE.Triangle(), n3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  /** The right skin at side-view point (x, y): its smooth outward normal, and the point moved `off` along it. */
  const onSkin = (x: number, y: number, off: number): SkinPoint => {
    // A ray along the seam between an inlay and the skin can slip through the crack: then a hair beside it.
    let hit: THREE.Intersection | null = null
    for (const [dx, dy] of [[0, 0], [0.0007, 0], [-0.0007, 0], [0, 0.0007], [0, -0.0007]]) {
      ray.set(V(x + dx, y + dy, -8), V(0, 0, 1))
      hit = bvh.raycastFirst(ray, THREE.DoubleSide, 0, 8)
      if (hit) break
    }
    if (!hit || hit.point.z > -0.5) throw new Error(`737 service door: no right skin at x ${x.toFixed(3)} y ${y.toFixed(3)}`)
    // The BVH reorders the triangles' index, not the vertices: the hit face's vertex numbers find their normals.
    const ids = [hit.face!.a, hit.face!.b, hit.face!.c].map((i) => i * 3)
    tri.set(V(pos[ids[0]], pos[ids[0] + 1], pos[ids[0] + 2]), V(pos[ids[1]], pos[ids[1] + 1], pos[ids[1] + 2]), V(pos[ids[2]], pos[ids[2] + 1], pos[ids[2] + 2]))
    tri.getBarycoord(hit.point, bary)
    for (let k = 0; k < 3; k++) n3[k].set(nrm[ids[k]], nrm[ids[k] + 1], nrm[ids[k] + 2])
    const n = n3[0].clone().multiplyScalar(bary.x).addScaledVector(n3[1], bary.y).addScaledVector(n3[2], bary.z).normalize()
    if (n.z > 0) n.negate()
    return { p: hit.point.clone().addScaledVector(n, off), n }
  }
  /** A ribbon on the skin from `outer` metres outside a rounded rectangle's edge to `inner` metres inside it. */
  const ribbon = (x0: number, x1: number, y0: number, y1: number, r: number, outer: number, inner: number, off: number) =>
    strip(roundedRect(x0, x1, y0, y1, r).map(([x, y, nx, ny]) => [onSkin(x + nx * outer, y + ny * outer, off), onSkin(x - nx * inner, y - ny * inner, off)]), true)
  /** A disc on the skin. */
  const disc = (cx: number, cy: number, r: number, off: number) => {
    const rows: SkinPoint[][] = []
    for (let i = 0; i < 40; i++) {
      const t = (i / 40) * Math.PI * 2
      rows.push([0.001, 0.5, 1].map((k) => onSkin(cx + r * k * Math.cos(t), cy + r * k * Math.sin(t), off)))
    }
    return strip(rows, true)
  }

  // Slot covers in the fuselage's finish (Material.051 after build-models' --gloss), named after the skin they complete so
  // the mapping and its selection volumes treat them as that skin: 1.5 mm under it, so only the slots show them.
  const skinPaint = new THREE.MeshPhysicalMaterial({ name: 'fuselage-paint', color: new THREE.Color(0.8, 0.8, 0.8), roughness: 0.36, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12, side: THREE.DoubleSide })
  add('Cylinder_25', ribbon(OLD.x0, OLD.x1, OLD.y0, OLD.y1, OUTLINE.corner, MARGIN, 0.015 + MARGIN, SINK), skinPaint)
  add('Cylinder_25', disc(VIEWPORT.x, VIEWPORT.y, VIEWPORT.r + MARGIN, SINK), skinPaint)

  // The service door: outline in the source's outline grey, viewport in its black.
  const grey = new THREE.MeshStandardMaterial({ name: 'door-outline', color: new THREE.Color(0.397, 0.397, 0.397), roughness: 0.5, metalness: 0, side: THREE.DoubleSide })
  const black = new THREE.MeshStandardMaterial({ name: 'door-viewport', color: new THREE.Color(0.009, 0.009, 0.009), roughness: 0.5, metalness: 0, side: THREE.DoubleSide })
  const x0 = SERVICE_DOOR.x - SERVICE_DOOR.width / 2, x1 = SERVICE_DOOR.x + SERVICE_DOOR.width / 2
  const y0 = OLD.y0, y1 = OLD.y0 + SERVICE_DOOR.height
  add('passenger-doors', ribbon(x0, x1, y0, y1, OUTLINE.corner, 0, OUTLINE.strip, OFF), grey)
  add('passenger-doors', disc(SERVICE_DOOR.x, VIEWPORT.y, VIEWPORT.r, OFF), black)
  console.log(`b737 service door: ${inlays} inlay triangles dropped, their slots covered; door x ${x0.toFixed(3)}-${x1.toFixed(3)} y ${y0.toFixed(3)}-${y1.toFixed(3)}, viewport at x ${SERVICE_DOOR.x} y ${VIEWPORT.y}`)
}
