/**
 * Gulfstream G500 (GVII) walk-around item the procedural model (scripts/build-gulfstream.ts) lacks, laid on its skin
 * by rays (scripts/build-details.ts `cast`). Frame: metres, nose X=0, +X aft, +Y up, +Z left.
 *
 * No G500 document in R/Documentation or R/assets-src/docs places exterior equipment (the G450/G550 and G650 manuals are
 * other types), so only what a photograph of the type shows clearly is built.
 *
 * - fuselage (nose-top fairing): the raised fairing on the nose centreline just ahead of the windshield.
 *   "N50PH Gulfstream G500, Scottsdale 04-30-26 (55245354631).jpg" (Wikimedia Commons, CC BY 4.0, long-lens left
 *   profile; looked at only, not copied): with the 27.79 m overall length = 1867 px (67.2 px/m), the fairing is 0.32 m
 *   long, stands 0.13 m above the nose line and ends 0.22 m ahead of the windshield's lowest forward corner. Also seen
 *   from the right front on "VIE 9H-LOVE.jpg" (CC BY-SA 4.0). Its width (0.6 × length) and rounded section are generic.
 */
import * as THREE from 'three'
import { Collector, V, material, type Add, type Cast } from './detailAirbusKit.ts'
import { fairing, spot } from './walkKit.ts'

export function buildG500Walkaround(cast: Cast, add: Add) {
  const out = new Collector()
  const log: string[] = []
  const paintWhite = material('g500-nose-fairing', '#f3f5f8', 0.3, 0.02, 0.8)

  // The front windshield's lowest forward point, from rays ahead (the raked front panes face forward and up).
  let front: THREE.Vector3 | null = null
  for (let z = -1; z <= 1; z += 0.01) for (let y = 2.4; y <= 3.6; y += 0.005) {
    const h = cast(V(-2, y, z), V(1, 0, 0), 8)
    if (h?.node !== 'cockpit' || h.normal.x > -0.15 || Math.abs(h.normal.z) > 0.6) continue
    if (!front || h.point.x < front.x - 1e-4) front = h.point.clone()
    break
  }
  if (!front) throw new Error('G500 walk-around: no front windshield')
  {
    const len = 0.32, height = 0.13, width = 0.6 * len
    const x = front.x - 0.22 - len / 2
    const top = cast(V(x, 8, 0), V(0, -1, 0), 8)
    if (!top) throw new Error('G500 walk-around: no nose skin for the fairing')
    const s = spot(top)
    out.add('fuselage', fairing(cast, s, len, width, height, { p: 2.4, profile: (r) => Math.sqrt(Math.max(0, 1 - r ** 2.2)) }), paintWhite)
    log.push(`windshield front x ${front.x.toFixed(2)} y ${front.y.toFixed(2)}; nose fairing at x ${s.point.x.toFixed(2)} y ${s.point.y.toFixed(2)}`)
  }

  let tris = 0
  out.flush((name, g, m) => {
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    add(name, g, m)
  })
  console.log(`g500 walk-around: ${tris} triangles; ${log.join('; ')}`)
}
