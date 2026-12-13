/**
 * 777-300ER walk-around items the source model lacks: passenger door handles and outflow valve openings.
 *
 * - passenger-door-1l ... passenger-door-5r (each door's part): the flush external handle with its two red push-in flaps on each entry door.
 *   Place on the door: Boeing 777 Airplane Characteristics for Airport Planning D6-58329-2 Rev G (Dec 2024)
 *   pp.34-36 (sections 2.7.2-2.7.4, "outside of door, left door shown, right door opposite"; FWD to the left),
 *   measured on the door 2-4 drawing of p.35 (door outline 140.1 pt wide = 42 in, the door size of p.33 note 1):
 *   handle centre 0.458 of the door width aft of its forward edge and 0.407 of its height above its bottom; handle
 *   0.318 of the door width long. Right doors are the mirror image, so the handle stays forward of the centre.
 *   Shape: Boeing 777 ARFF chart 777.0.2 (Boeing_777_ARFF.pdf p.2), "entry/service door/overwing exit external handle":
 *   two arms with round ends, 0.18 of the length deep, a round hub that bulges below them, and the red flaps over
 *   the upper half of each arm between 0.17 and 0.43 of the length from the centre ("push in flaps (red) to access
 *   handle"). The door outlines are the source model's own (their extents measured on the shipped model.glb).
 *   Note: the source puts the viewing window of every right door forward of the door centre; with "right door
 *   opposite" the drawings put it aft. lib/detailB777.ts (buildB777DoorWindows) moves those panes aft with this table.
 */
import * as THREE from 'three'
import { Collector, V, material, paint, type Add, type Cast } from './detailAirbusKit.ts'
import { band, decal, roundedOutline, spot } from './walkKit.ts'

/** Door outlines of the shipped model (x0, x1, y0, y1; aircraft frame, m). */
export const doors: [string, 1 | -1, number, number, number, number][] = [
  ['1l', 1, 6.189, 7.306, 5.363, 7.19], ['2l', 1, 16.491, 17.61, 5.363, 7.19], ['3l', 1, 32.355, 33.471, 5.363, 7.19],
  ['4l', 1, 45.84, 46.958, 5.363, 7.19], ['5l', 1, 59.02, 60.129, 5.363, 7.19],
  ['1r', -1, 6.161, 7.288, 5.357, 7.19], ['2r', -1, 16.481, 17.608, 5.357, 7.19], ['3r', -1, 32.347, 33.474, 5.357, 7.19],
  ['4r', -1, 45.814, 46.941, 5.357, 7.19], ['5r', -1, 59.025, 60.152, 5.357, 7.19],
]

/** Handle outline in metres about its centre: x aft, y up (length L). */
function handleOutline(L: number): [number, number][] {
  const h = L * 0.09, r = h, hubR = L * 0.146, hubY = -L * 0.05
  const out: [number, number][] = []
  const arc = (cx: number, cy: number, rad: number, a0: number, a1: number, n: number) => {
    for (let i = 0; i <= n; i++) {
      const t = a0 + ((a1 - a0) * i) / n
      out.push([cx + rad * Math.cos(t), cy + rad * Math.sin(t)])
    }
  }
  const top = Math.sqrt(Math.max(0, hubR * hubR - (h - hubY) ** 2)), low = Math.sqrt(hubR * hubR - (-h - hubY) ** 2)
  out.push([L / 2 - r, h])
  if (top > 0) arc(0, hubY, hubR, Math.atan2(h - hubY, top), Math.atan2(h - hubY, -top), 4)
  out.push([-L / 2 + r, h])
  arc(-L / 2 + r, 0, r, Math.PI / 2, (Math.PI * 3) / 2, 8)
  out.push([-low, -h])
  arc(0, hubY, hubR, Math.atan2(-h - hubY, -low), Math.atan2(-h - hubY, low), 14)
  out.push([L / 2 - r, -h])
  arc(L / 2 - r, 0, r, -Math.PI / 2, Math.PI / 2, 8)
  return out
}

function outflowOpenings(cast: Cast, out: Collector) {
  const opening = material('777-outflow-recess', '#1a2025', 0.82, 0)
  const rim = material('777-outflow-rim', '#697074', 0.55, 0.32)
  // Rev 47 FCOM §2.30.1 and HL8007 show both openings on the port belly.
  // The two baked source fittings supply the local skin registration.
  // HL8007 and A6-ECV establish the outline and landmarks, with the sizes representative.
  for (const [id, x, z, halfWidth] of [['forward', 8.03, 1.67, 0.29], ['aft', 60.72, 1.23, 0.32]] as const) {
    const hit = cast(V(x, 0.15, z), V(0, 1, 0), 7)
    if (!hit) throw new Error(`777 walk-around: no skin at the ${id} outflow station`)
    const name = `outflow-${id}-skin`
    const frame = spot(hit)
    const outline = roundedOutline(0.27, halfWidth, 0.05)
    out.add(name, decal(cast, frame, outline, 0.018), opening)
    out.add(name, band(cast, frame, outline, 0.017, 0.020), rim)
    console.log(`b777 ${name}: ${hit.point.toArray().map((v) => v.toFixed(4)).join(', ')}`)
  }
}

export function buildB777Walkaround(cast: Cast, add: Add) {
  const out = new Collector()
  const joint = paint('seam'), red = material('door-handle-flap', '#c42b25', 0.45, 0, 0.3)
  for (const [id, side, x0, x1, y0, y1] of doors) {
    const x = x0 + 0.458 * (x1 - x0), y = y0 + 0.407 * (y1 - y0), L = 0.318 * (x1 - x0)
    const hit = cast(V(x, y, side * 8), V(0, 0, -side), 8)
    if (!hit || Math.abs(hit.point.z) < 2) throw new Error('777 walk-around: no door skin for ' + id)
    const s = spot(hit)
    // Local outline coordinates: a aft, b along s.w, which points down on the right side.
    const up = Math.sign(s.w.y) || 1
    const plane = (pts: [number, number][]) => pts.map(([a, b]) => [a, b * up] as [number, number])
    const name = 'passenger-door-' + id
    out.add(name, band(cast, s, plane(handleOutline(L)), 0.005, 0.0035), joint)
    for (const k of [1, -1]) {
      const a0 = k * 0.173 * L, a1 = k * 0.431 * L, b0 = -0.001, b1 = L * 0.09 - 0.003
      const flap: [number, number][] = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]
      out.add(name, decal(cast, s, plane(flap), 0.003), red)
    }
  }
  outflowOpenings(cast, out)
  let tris = 0
  out.flush((name: string, g: THREE.BufferGeometry, m: THREE.Material) => {
    tris += (g.index ? g.index.count : g.getAttribute('position').count) / 3
    add(name, g, m)
  })
  console.log(`b777 walk-around: ${tris} triangles`)
}
