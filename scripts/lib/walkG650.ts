/**
 * Gulfstream G650 walk-around items the procedural model (scripts/build-gulfstream.ts) lacks, laid on its skin by rays
 * (scripts/build-details.ts `cast`). Frame: metres, nose X=0, +X aft, +Y up, +Z left.
 *
 * Source: Documentation/Aircraft Explorer G650 Files/G650.pdf (FlightSafety G650/G650ER maintenance training manual).
 * The nose items are placed from its front views, measured against the model's own windshield: the outer edge of the
 * front panes is 160 px from the centre post in Figure 30-2 (PDF p.1458), and on the model it is wherever the rays below
 * find the glass (0.80 m on the drawing of p.97 Figure 6-1, front view), so 1 px = that width / 160 there. Their sizes use
 * the cabin width instead (2.8 m = 690 px in the same picture, 1 px = 4.06 mm), which is the real aircraft's scale.
 *
 * - int-hud-evs: EVS II camera fairing and window, "at the top of the fixed portion of the nose structure, just forward
 *   of the windscreen center post ... along the centerline" (p.3297, Figure AVN-140 p.3298, photo). Fairing 53 px wide
 *   in Figure 30-2 = 0.215 m, window 18 px = 0.073 m; fairing length 1.4 × width and height 0.08 m are generic.
 * - fuselage (ice detectors): two probes "on the upper fuselage, forward of the pilot and copilot windshields" (p.1457,
 *   Figure 30-2): 125 px either side of the centre post and 20 px below the front panes' frame = 0.76 m and 0.12 m on the
 *   model, then dropped onto the nose along +X.
 *   Base plate 21.7 px = 0.088 m across; strut 0.53, pin 0.36 of that (close-up photo, Figure 30-2 right, corrected
 *   for its 36° view from the base plate's 0.59 ellipse).
 * - exterior-lights (logo lights): "Two lights are installed on the underside of the horizontal stabilizer and mounted
 *   to illuminate either side of the vertical stabilizer" (p.1868, Figure 33-39 photo): the lens is at 0.52 of the
 *   semi-span from the fin, 0.43 of the fixed chord behind the leading edge, 12 px across against a 175 px fixed chord.
 */
import * as THREE from 'three'
import { Collector, V, material, turn, type Add, type Cast } from './detailAirbusKit.ts'
import { fairing, flatTop, spot } from './walkKit.ts'

const PX_SIZE = 1.4 / 345 // m per px of Figure 30-2, against the cabin width

export function buildG650Walkaround(cast: Cast, add: Add, hstab: { rootLE: number[]; rootChord: number; tipLE: number[]; tipChord: number }) {
  const out = new Collector()
  const log: string[] = []
  const need = <T,>(v: T | null | undefined, what: string) => {
    if (!v) throw new Error('G650 walk-around: no skin for ' + what)
    return v
  }
  const paintWhite = material('g650-paint', '#f3f5f8', 0.3, 0.02, 0.8)
  const glass = material('evs-window', '#1b2027', 0.06, 0.6, 1)
  const black = material('probe-black', '#17191b', 0.32, 0.4)
  const steel = material('probe-steel', '#c9cdd1', 0.22, 0.9)
  const lens = new THREE.MeshStandardMaterial({ name: 'light-white', color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.7, roughness: 0.25 })

  // The windshield: the front panes and their frame seen from ahead (the raked panes face forward and up; the side
  // windows face out).
  const frame = (y: number, z: number) => {
    const h = cast(V(-2, y, z), V(1, 0, 0), 8)
    return h?.node === 'cockpit' && h.normal.x < -0.15 && Math.abs(h.normal.z) < 0.6 ? h : null
  }
  let bottom = Infinity, outer = 0, post = Infinity
  for (let z = -1.3; z <= 1.3; z += 0.01) for (let y = 2.4; y <= 3.8; y += 0.01) {
    const h = frame(y, z)
    if (!h) continue
    bottom = Math.min(bottom, h.point.y)
    outer = Math.max(outer, Math.abs(z))
    if (Math.abs(z) < 0.25) post = Math.min(post, h.point.x)
  }
  /** Lowest frame point of the front pane at lateral z. */
  const frameBottom = (z: number) => {
    for (let y = 2.4; y <= 3.8; y += 0.005) { const h = frame(y, z); if (h) return h }
    return null
  }
  log.push(`front windshield: frame bottom y ${bottom.toFixed(3)}, outer edge |z| ${outer.toFixed(3)}, centre post from x ${post.toFixed(3)}`)
  /** m per px of Figure 30-2, against the model's windshield. */
  const PX_POS = outer / 160

  // ---- EVS camera: fairing on the centreline, its aft end at the foot of the centre post.
  {
    const width = 53 * PX_SIZE, len = 1.4 * width, height = 0.08, win = 18 * PX_SIZE
    if (!Number.isFinite(post)) throw new Error('G650 walk-around: no windshield centre post')
    const s = spot(need(cast(V(post - len / 2 - 0.01, 6, 0), V(0, -1, 0), 6), 'EVS fairing'))
    out.add('int-hud-evs', fairing(cast, s, len, width, height, { p: 3, profile: flatTop(0.45) }), paintWhite)
    // Window: a dark pane standing just proud of the fairing's sloping front face (r 0.85 of its half-length, where
    // the face is 0.046 m up), tilted back 35° with it.
    const front = s.point.clone().addScaledVector(s.u, -0.85 * len / 2 - 0.004).addScaledVector(s.n, 0.046)
    const pane = new THREE.BoxGeometry(0.006, win * 0.8, win)
    pane.rotateZ(-0.61)
    pane.translate(front.x, front.y, front.z)
    out.add('int-hud-evs', pane, glass)
    log.push(`EVS fairing at x ${s.point.x.toFixed(2)} y ${s.point.y.toFixed(2)}, ${width.toFixed(3)} wide`)
  }

  // ---- Ice detectors: below the front panes, dropped onto the nose along +X from just under the frame.
  const base = 21.7 * PX_SIZE
  for (const side of [1, -1] as const) {
    const z = side * 125 * PX_POS
    const f = need(frameBottom(z), 'windshield frame at the ice detector')
    const h = need(cast(V(-2, f.point.y - 20 * PX_POS, z), V(1, 0, 0), 10), 'ice detector')
    const s = spot(h)
    // Base plate, strut and sensing pin, standing on the skin's normal.
    out.add('fuselage', turn(s.point.clone().addScaledVector(s.n, -0.002), s.n, [[0, 0.0001], [0, base / 2], [0.005, base / 2 - 0.002], [0.006, 0.0001]], 28), black)
    const top = s.point.clone().addScaledVector(s.n, 0.006 + 0.53 * base)
    out.add('fuselage', turn(s.point, s.n, [[0, 0.0001], [0, 0.0055], [0.006 + 0.53 * base, 0.005], [0.006 + 0.53 * base, 0.0001]], 14), black)
    out.add('fuselage', turn(top, s.n, [[0, 0.0001], [0, 0.0027], [0.36 * base - 0.003, 0.0027], [0.36 * base, 0.0012], [0.36 * base, 0.0001]], 12), steel)
    log.push(`ice detector ${side > 0 ? 'L' : 'R'} at x ${h.point.x.toFixed(2)} y ${h.point.y.toFixed(2)} z ${h.point.z.toFixed(2)} (${h.node}); frame foot x ${f.point.x.toFixed(2)} y ${f.point.y.toFixed(2)}`)
  }

  // ---- Logo lights: lower surface of each horizontal stabiliser, aimed in at the fin.
  {
    const span = hstab.tipLE[2] - hstab.rootLE[2]
    // The fin's side at the stabiliser: first hit of a ray from the tip inwards, just below the stabiliser.
    const finSide = need(cast(V(hstab.rootLE[0] + hstab.rootChord * 0.4, hstab.rootLE[1] - 0.35, 3), V(0, 0, -1), 4), 'fin side').point.z
    for (const side of [1, -1] as const) {
      const z = finSide + 0.52 * (span - finSide)
      const t = z / span
      const le = hstab.rootLE[0] + t * (hstab.tipLE[0] - hstab.rootLE[0])
      const chord = hstab.rootChord + t * (hstab.tipChord - hstab.rootChord)
      // Fixed chord: the elevator hinge line, found by rays from below (the stabiliser's lower skin ends at the gap).
      const yRef = hstab.rootLE[1] + t * (hstab.tipLE[1] - hstab.rootLE[1])
      let hinge = le + chord * 0.68
      for (let x = le + chord * 0.4; x < le + chord; x += 0.005) {
        const h = cast(V(x, yRef - 1, side * z), V(0, 1, 0), 2)
        if (!h || h.node !== 'horizontal-stabilizer') { hinge = x; break }
      }
      const x = le + 0.43 * (hinge - le)
      const h = need(cast(V(x, yRef - 1, side * z), V(0, 1, 0), 2), 'logo light')
      const n = h.normal.clone().add(V(0, 0, -side * 0.5)).normalize()
      const d = 12 / 175 * (hinge - le)
      const g = new THREE.SphereGeometry(d / 2, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2)
      g.scale(1, 0.45, 1)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), n))
      g.translate(h.point.x, h.point.y, h.point.z)
      out.add('exterior-lights', g, lens)
      log.push(`logo light ${side > 0 ? 'L' : 'R'} at x ${h.point.x.toFixed(2)} z ${h.point.z.toFixed(2)}, lens ${d.toFixed(3)} m (fixed chord ${(hinge - le).toFixed(2)})`)
    }
  }

  let tris = 0
  out.flush((name, g, m) => {
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    add(name, g, m)
  })
  console.log(`g650 walk-around: ${tris} triangles; ${log.join('; ')}`)
}
