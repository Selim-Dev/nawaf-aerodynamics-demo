import * as THREE from 'three'
import { mergeSimple, SolidKit, type Finish } from './geometry'

/** Three shallow rings give the pan and back a rounded edge at cabin viewing distance. */
function cushion(width: number, height: number, thickness: number, radius: number) {
  const positions: number[] = [], indices: number[] = []
  const rings = [[0.93, -0.5], [1, -0.14], [1, 0.16], [0.94, 0.5]]
  const perimeter = 12
  for (const [scale, z] of rings) {
    for (let corner = 0; corner < 4; corner++) {
      const cx = (corner === 0 || corner === 3 ? 1 : -1) * (width / 2 - radius)
      const cy = (corner < 2 ? 1 : -1) * (height / 2 - radius)
      for (let step = 0; step < 3; step++) {
        const angle = corner * Math.PI / 2 + step * Math.PI / 4
        positions.push((cx + radius * Math.cos(angle)) * scale, (cy + radius * Math.sin(angle)) * scale, z * thickness)
      }
    }
  }
  const last = (rings.length - 1) * perimeter
  for (let i = 1; i < perimeter - 1; i++) indices.push(0, i + 1, i, last, last + i, last + i + 1)
  for (let ring = 0; ring < rings.length - 1; ring++) {
    for (let i = 0; i < perimeter; i++) {
      const a = ring * perimeter + i, b = ring * perimeter + (i + 1) % perimeter
      indices.push(a, b, b + perimeter, a, b + perimeter, a + perimeter)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

/** Representative seat contours. A whole seating zone shares this geometry and one material. */
export function seatGeometry(width: number, depth = 0.44, detailedMountSide?: 'port' | 'starboard') {
  const w = width * 0.92
  const pan = cushion(w, depth, 0.105, 0.05)
    .rotateX(-Math.PI / 2).rotateY(-Math.PI / 2).translate(0, 0.45, 0)
  const back = cushion(w * 0.97, 0.66, 0.105, 0.07)
    .rotateY(-Math.PI / 2).rotateZ(-0.13).translate(depth / 2, 0.78, 0)
  const head = cushion(w * 0.76, 0.17, 0.095, 0.045)
    .rotateY(-Math.PI / 2).rotateZ(-0.13).translate(depth / 2 + 0.003, 1.075, 0)
  const frame = new THREE.BoxGeometry(depth * 0.63, 0.065, w * 0.81).translate(0.03, 0.365, 0)
  const legSides = detailedMountSide === 'port' ? [-1] : detailedMountSide === 'starboard' ? [1] : [-1, 1]
  const legs = legSides.map((side) => new THREE.BoxGeometry(0.07, 0.36, 0.038)
    .rotateZ(-0.12).translate(0.06, 0.18, side * w * 0.32))
  const arms = [-1, 1].map((side) => cushion(depth * 0.77, 0.055, 0.034, 0.018)
    .translate(0.025, 0.64, side * (w - 0.033) / 2))
  const supports = [-1, 1].map((side) => new THREE.BoxGeometry(0.046, 0.17, 0.024)
    .translate(depth * 0.22, 0.55, side * (w - 0.033) / 2))
  const pieces = [pan, back, head, frame, ...legs, ...arms, ...supports]
  const fabric = new THREE.Color('#677e95'), headrest = new THREE.Color('#92a5b4')
  const structure = new THREE.Color('#485664'), armrest = new THREE.Color('#495b6a')
  return mergeSeat(pieces, pieces.map((piece, i) => i < 2 ? fabric : i === 2 ? headrest : arms.includes(piece) ? armrest : structure))
}

function mergeSeat(pieces: THREE.BufferGeometry[], finishes: THREE.Color[]) {
  const geometry = mergeSimple(pieces)
  const colors = new Float32Array(geometry.getAttribute('position').count * 3)
  let offset = 0
  for (const [i, piece] of pieces.entries()) {
    const color = finishes[i]
    for (let v = 0; v < piece.getAttribute('position').count; v++) {
      color.toArray(colors, offset)
      offset += 3
    }
    piece.dispose()
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}

/** Forward is -X. Both 787 pilots' seats share the shell, padded arms and floor carriage. */
export function flightDeckSeatGeometry() {
  const pieces: THREE.BufferGeometry[] = []
  const finishes: THREE.Color[] = []
  const frame = new THREE.Color('#45494a'), shell = new THREE.Color('#949697')
  const upholstery = new THREE.Color('#a7a29c'), metal = new THREE.Color('#a7aaa8')
  const add = (geometry: THREE.BufferGeometry, finish: THREE.Color) => {
    pieces.push(geometry)
    finishes.push(finish)
  }
  const horizontal = (width: number, depth: number, height: number, radius: number) =>
    cushion(width, depth, height, radius).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2)
  const upright = (width: number, height: number, thickness: number, radius: number) =>
    cushion(width, height, thickness, radius).rotateY(-Math.PI / 2).rotateZ(-0.10)

  add(horizontal(0.40, 0.45, 0.07, 0.03).translate(0.03, 0.04, 0), frame)
  add(upright(0.36, 0.26, 0.26, 0.05).translate(0.06, 0.17, 0), frame)
  add(horizontal(0.48, 0.51, 0.08, 0.045).translate(0, 0.31, 0), frame)
  add(horizontal(0.46, 0.51, 0.095, 0.05).translate(-0.015, 0.38, 0), upholstery)
  add(upright(0.45, 0.65, 0.075, 0.065).translate(0.22, 0.675, 0), shell)
  add(upright(0.42, 0.61, 0.085, 0.06).translate(0.16, 0.678, 0), upholstery)
  for (const side of [-1, 1]) {
    add(new THREE.BoxGeometry(0.04, 0.17, 0.022).rotateZ(-0.24).translate(0.115, 0.483, side * 0.239), frame)
    add(horizontal(0.048, 0.33, 0.047, 0.022).translate(0.005, 0.56, side * 0.246), shell)
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.10, 10).translate(0.24, 1.003, side * 0.105), metal)
  }
  add(upright(0.31, 0.13, 0.10, 0.048).translate(0.25, 1.074, 0), shell)
  add(upright(0.29, 0.105, 0.042, 0.044).translate(0.191, 1.072, 0), upholstery)
  return mergeSeat(pieces, finishes)
}

// ---------- Airliner cabin seats ----------

const finish = (hex: string, rough = 0.85, metal = 0): Finish => ({ color: new THREE.Color(hex), rough, metal })
/** Typical cabin finishes, not one airline's: woven cover, light headrest cover, moulded shell, metal frame. */
const SEAT = {
  cover: finish('#4d6075'),
  headrest: finish('#c3c8cc'),
  shell: finish('#7d858c', 0.55),
  tray: finish('#6c747b', 0.55),
  trim: finish('#353c44', 0.6),
  frame: finish('#a3a9ad', 0.4, 0.6),
  track: finish('#4a5056', 0.5, 0.4),
  belt: finish('#262b31', 0.9),
  buckle: finish('#c2c7ca', 0.3, 0.8),
  leather: finish('#34414f', 0.6),
  console: finish('#bdb9b1', 0.5),
}

/** Rounded rectangle around (x, y), `n` points per corner. */
function roundRect(w: number, h: number, r: number, n = 2, x = 0, y = 0): [number, number][] {
  const out: [number, number][] = []
  for (let c = 0; c < 4; c++) {
    const cx = (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r), cy = (c < 2 ? 1 : -1) * (h / 2 - r)
    for (let i = 0; i <= n; i++) {
      const a = ((c + i / n) * Math.PI) / 2
      out.push([x + cx + r * Math.cos(a), y + cy + r * Math.sin(a)])
    }
  }
  return out
}

type Mount = 'port' | 'starboard' | undefined

/**
 * One leg assembly under a seat: front and raked rear leg from the two cross tubes to a foot on the
 * floor track, with the track fittings and a length of track. `track` false where the station models them.
 */
function legSet(k: SolidKit, d: number, z: number, trackLength: number, track = true) {
  k.turn('z', 5, () => k.box(0, 0, 0, 0.034, 0.3, 0.028, SEAT.frame, 0), -d * 0.19, 0.168, z)
  k.turn('z', 21, () => k.box(0, 0, 0, 0.034, 0.32, 0.028, SEAT.frame, 0), d * 0.38, 0.168, z)
  k.box(d * 0.15, 0.032, z, d * 0.82, 0.03, 0.03, SEAT.frame, 0)
  if (!track) return
  for (const x of [-d * 0.2, d * 0.5]) k.box(x, 0.013, z, 0.07, 0.022, 0.036, SEAT.track, 0)
  k.box(d * 0.15, 0.002, z, trackLength, 0.004, 0.026, SEAT.track, 0)
}

/** Lap belt lying on the cushion, the two halves meeting at the buckle. */
function lapBelt(k: SolidKit, width: number, y: number, x0: number, x1: number) {
  const half = width * 0.22, run = x1 - x0, len = Math.hypot(run, half)
  const angle = Math.atan2(half, run) * 180 / Math.PI
  for (const s of [-1, 1]) k.turn('y', -s * angle, () => k.box(0, 0, 0, len, 0.006, 0.042, SEAT.belt, 0), (x0 + x1) / 2, y, s * half / 2)
  k.box(x0 - 0.01, y + 0.004, 0, 0.065, 0.01, 0.05, SEAT.buckle, 0)
}

/**
 * Economy seat as drawn in the planning cross-sections: cushion width between the armrests, the
 * backrest in its upright (take-off) position about 12 degrees aft, a headrest, shared armrests, two
 * cross tubes on a leg assembly that stands on the floor track. Forward is -X, the floor is y = 0.
 */
function economySeat(k: SolidKit, w: number, d: number, mount: Mount) {
  const aw = 0.05, cw = w - aw - 0.012, f = d / 2
  k.prism([[-f + 0.035, 0.352], [-f + 0.006, 0.378], [-f, 0.41], [-f + 0.016, 0.442], [-f + 0.07, 0.453], [0, 0.448],
    [f - 0.07, 0.433], [f - 0.03, 0.426], [f - 0.03, 0.36], [f - 0.07, 0.35]], -cw / 2, cw / 2, SEAT.cover, 0.018)
  k.box(-0.01, 0.337, 0, d - 0.07, 0.026, cw + 0.004, SEAT.trim, 0)
  lapBelt(k, cw, 0.455, -0.07, f - 0.08)
  k.turn('z', -12, () => {
    k.prism([[0, 0.03], [-0.045, 0.03], [-0.072, 0.09], [-0.082, 0.18], [-0.07, 0.3], [-0.058, 0.43], [-0.052, 0.5],
      [-0.035, 0.528], [0, 0.532]], -cw / 2, cw / 2, SEAT.cover, 0.02)
    k.prism([[-0.004, 0], [0.026, 0], [0.034, 0.32], [0.03, 0.6], [0.016, 0.69], [-0.004, 0.712], [-0.022, 0.7],
      [-0.026, 0.68], [-0.004, 0.66]], -(cw + 0.024) / 2, (cw + 0.024) / 2, SEAT.shell, 0.012)
    k.turn('y', 90, () => k.prism(roundRect(cw * 0.84, 0.15, 0.045, 2, 0, 0.6), -0.066, -0.004, SEAT.headrest, 0.014))
    // Tray table and literature pocket on the back, for the row behind.
    k.box(0.041, 0.45, 0, 0.012, 0.25, cw * 0.8, SEAT.tray, 0)
    k.box(0.037, 0.17, 0, 0.012, 0.15, cw * 0.78, SEAT.trim, 0)
  }, f - 0.035, 0.392, 0)
  for (const s of [-1, 1]) {
    k.box(-0.025, 0.622, s * w / 2, 0.4, 0.042, aw, SEAT.trim, 0.012)
    k.box(f - 0.09, 0.505, s * w / 2, 0.07, 0.22, aw * 0.7, SEAT.trim, 0)
  }
  for (const x of [-d * 0.2, d * 0.26]) k.box(x, 0.315, 0, 0.038, 0.038, w, SEAT.frame, 0)
  k.box(-f + 0.05, 0.1, 0, 0.022, 0.022, w, SEAT.frame, 0)
  k.box(-f + 0.12, 0.305, -cw * 0.15, 0.13, 0.045, 0.24, SEAT.trim, 0)
  legSet(k, d, (mount === 'starboard' ? 1 : -1) * w * 0.3, 0.9)
}

/**
 * Premium recliner (business and first in the planning layouts): wider cushion between full-length
 * consoles, a deeper pan with the leg rest stowed under its front edge, a taller back reclined about
 * 16 degrees and a winged headrest.
 */
function premiumSeat(k: SolidKit, w: number, d: number, mount: Mount) {
  // 0.53 m between the armrests: AC330 2-5-0 business section and 777 ACAP 2.5.1 first class.
  const cw = Math.min(0.53, w - 0.14), cons = w - cw, f = d / 2
  k.prism([[-f + 0.04, 0.35], [-f + 0.008, 0.38], [-f, 0.42], [-f + 0.02, 0.458], [-f + 0.09, 0.468], [0, 0.462],
    [f - 0.09, 0.445], [f - 0.04, 0.438], [f - 0.04, 0.36], [f - 0.09, 0.348]], -cw / 2, cw / 2, SEAT.leather, 0.025)
  k.prism([[-f + 0.03, 0.385], [-f - 0.008, 0.4], [-f - 0.05, 0.15], [-f - 0.03, 0.125], [-f + 0.012, 0.14]],
    -cw * 0.45, cw * 0.45, SEAT.leather, 0.02)
  lapBelt(k, cw, 0.47, -0.09, f - 0.1)
  k.turn('z', -16, () => {
    k.prism([[0, 0.03], [-0.06, 0.03], [-0.095, 0.1], [-0.105, 0.21], [-0.09, 0.36], [-0.075, 0.52], [-0.068, 0.6],
      [-0.045, 0.632], [0, 0.636]], -cw / 2, cw / 2, SEAT.leather, 0.025)
    k.prism([[-0.004, 0], [0.04, 0], [0.05, 0.4], [0.044, 0.72], [0.024, 0.81], [-0.004, 0.838], [-0.03, 0.825],
      [-0.034, 0.8], [-0.004, 0.78]], -(cw + 0.04) / 2, (cw + 0.04) / 2, SEAT.console, 0.015)
    k.turn('y', 90, () => k.prism(roundRect(cw * 0.6, 0.17, 0.05, 2, 0, 0.72), -0.082, -0.004, SEAT.headrest, 0.016))
    for (const s of [-1, 1]) k.turn('y', -s * 25, () => k.box(0, 0, 0, 0.075, 0.17, 0.12, SEAT.headrest, 0.02), -0.05, 0.72, s * cw * 0.37)
    k.box(0.054, 0.22, 0, 0.012, 0.2, cw * 0.74, SEAT.trim, 0)
  }, f - 0.05, 0.405, 0)
  for (const s of [-1, 1]) {
    k.box(0.02, 0.29, s * w / 2, d * 0.92, 0.58, cons * 0.92, SEAT.console, 0.02)
    k.box(0, 0.596, s * w / 2, d * 0.84, 0.045, cons * 0.98, SEAT.leather, 0.015)
  }
  for (const x of [-d * 0.2, d * 0.26]) k.box(x, 0.3, 0, 0.04, 0.04, cw, SEAT.frame, 0)
  legSet(k, d, (mount === 'starboard' ? 1 : -1) * cw * 0.28, 1.4)
}

/**
 * Seats of an airliner cabin batch whose planning layout gives the pan depth: economy below about
 * 0.5 m, a premium recliner above. Shapes are typical of their class, not one maker's seat.
 */
export function cabinSeatGeometry(width: number, depth: number, mount?: Mount) {
  const k = new SolidKit()
  if (depth >= 0.5) premiumSeat(k, width, depth, mount)
  else economySeat(k, width, depth, mount)
  return k.build()
}
