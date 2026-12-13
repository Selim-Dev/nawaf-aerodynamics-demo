/**
 * Leonardo AW139 (the FlightGear short-nose model) walk-around items it lacks, laid on its skin by rays
 * (scripts/build-details.ts `cast`). Frame: metres, nose X=0, +X aft, +Y up, +Z left; main rotor hub at X 4.18.
 *
 * Source: Documentation/Aircraft Explorer AW139 Files/AW-139 Level 3 B1&B2.pdf (Leonardo training publication
 * PMC-39-A0126-AF001-00, 2018-08-09).
 *
 * - exterior-lights (secondary landing light): p.1228 lists it among the external lights (not among the optional ones)
 *   and puts it "under the cockpit (forward-left side)". Placed and sized on the plan view "EXTERNAL LIGHTS" (p.1229,
 *   rendered at 140 dpi): nose tip 270 px and rotor hub 630 px give 86.1 px/m against the model's 4.18 m; the dashed lamp
 *   outline is centred 138 px ahead of the hub and 82 px left of the centreline (1.60 m and 0.95 m) and 16 px across
 *   (0.19 m). The lamp is shown stowed: a shallow lens in a dark rim, generic in profile.
 * - The sponson landing lights, horizontal-stabilizer position lights and tail
 *   beacon use the centres of the source model's separate LightsGlass islands.
 *   Leonardo p.1229 identifies the light type and side at each of these locations.
 */
import * as THREE from 'three'
import { Collector, V, material, turn, type Add, type Cast } from './detailAirbusKit.ts'

const PX_M = (630 - 270) / 4.18

export function buildAW139Walkaround(cast: Cast, add: Add) {
  const out = new Collector()
  const log: string[] = []
  const lens = new THREE.MeshPhysicalMaterial({ name: 'landing-lens', color: '#e9f1ff', emissive: '#c9dcff', emissiveIntensity: 0.35, roughness: 0.08, metalness: 0.2, clearcoat: 1 })
  const rim = material('lamp-rim', '#2a2e33', 0.45, 0.6)
  const red = new THREE.MeshStandardMaterial({ name: 'light-red', color: '#ff3030', emissive: '#ff2020', roughness: 0.19 })
  const green = new THREE.MeshStandardMaterial({ name: 'light-green', color: '#2aff6a', emissive: '#18ff5a', roughness: 0.19 })

  for (const [name, x, y, z, radius, depth, normal, finish] of [
    ['exterior-lights', 4.974, 0.912, 1.230, 0.067, 0.009, V(-1, 0, 0), lens],
    ['exterior-lights', 4.974, 0.912, -1.211, 0.067, 0.009, V(-1, 0, 0), lens],
    ['exterior-lights', 11.765, 2.474, 1.976, 0.023, 0.022, V(-1, 0, 0.2).normalize(), red],
    ['exterior-lights', 11.765, 2.474, -1.976, 0.023, 0.022, V(-1, 0, -0.2).normalize(), green],
    ['aw139-tail-beacon', 12.943, 4.164, 0.017, 0.038, 0.041, V(0, 1, 0), red],
  ] as const) {
    const optic = new THREE.SphereGeometry(radius, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    optic.scale(1, depth / radius, 1)
    optic.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), normal))
    optic.translate(x, y, z)
    out.add(name, optic, finish)
  }

  // ---- Secondary landing light, under the forward left fuselage.
  {
    const x = 4.18 - 138 / PX_M, z = 82 / PX_M, d = 16 / PX_M
    const h = cast(V(x, -2, z), V(0, 1, 0), 4)
    if (!h) throw new Error('AW139 walk-around: no lower skin for the secondary landing light')
    const n = h.normal.clone()
    // Rim and lens stand on the skin's normal, sunk 3 mm so their edges meet the curved skin.
    out.add('exterior-lights', turn(h.point.clone().addScaledVector(n, -0.003), n, [[0, d / 2 + 0.012], [0.012, d / 2 + 0.008], [0.016, d / 2], [0.016, d / 2 - 0.004], [0, d / 2 - 0.004]], 40, { sharp: 30 }), rim)
    const dome = new THREE.SphereGeometry(d / 2, 32, 8, 0, Math.PI * 2, 0, Math.PI / 2)
    dome.scale(1, 0.035 / (d / 2), 1)
    dome.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n))
    const c = h.point.clone().addScaledVector(n, 0.004)
    dome.translate(c.x, c.y, c.z)
    out.add('exterior-lights', dome, lens)
    log.push(`secondary landing light at x ${h.point.x.toFixed(2)} y ${h.point.y.toFixed(2)} z ${h.point.z.toFixed(2)} on ${h.node}, ${d.toFixed(3)} m`)
  }

  let tris = 0
  out.flush((name, g, m) => {
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    add(name, g, m)
  })
  console.log(`aw139 walk-around: ${tris} triangles; ${log.join('; ')}`)
}
