import { readFileSync } from 'node:fs'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { fitWingStation, wingSpanFits } from './registerWingSpan.ts'

type Skin = {
  originalWing: boolean
  cast(origin: THREE.Vector3, direction: THREE.Vector3, far: number): { point: THREE.Vector3 } | null
}
type Add = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material) => void

/** D2B p.229 shows the right installation. ATA 33 pp.208 and 240 establish
 * the two modules in each unit and distinguish the inboard and outboard lights.
 * Outside dimensions follow the retained optical islands on the source wing. */
export function build787WingLights(skin: Skin, add: Add) {
  const finish = (name: string, color: string, metalness: number, roughness: number) =>
    new THREE.MeshStandardMaterial({ name, color, metalness, roughness, side: THREE.DoubleSide })
  const seal = finish('787-optic-perimeter', '#9f4f37', .12, .56)
  const surround = finish('787-reflector-surround', '#c6cbcb', .44, .36)
  const board = finish('787-optic-carrier', '#445653', .32, .42)
  const reflector = finish('787-module-reflector', '#d6dad8', .55, .27)
  const positionTint = finish('787-port-position-module', '#a75e5a', .22, .42)

  for (const [type, x, y, station, radius, height] of [
    ['forward-position', 36.11, 7.871, 27.19, .153, .033],
    ['anti-collision', 36.40, 7.932, 27.564, .181, .042],
  ] as const) {
    const photo = finish('787-starboard-' + type, '#ffffff', .03, .65)
    const source = type === 'forward-position' ? 'light-front-position-optic' : 'light-front-strobe-optic'
    photo.userData.image = { mimeType: 'image/webp', data: readFileSync(new URL(
      '../../public/aircraft/b787/figures/' + source + '.webp', import.meta.url)) }
    for (const side of [1, -1] as const) {
      const id = 'tip-' + type + '-' + (side > 0 ? 'left' : 'right')
      const span = skin.originalWing ? fitWingStation(station, wingSpanFits.b787, true) : station
      const centre = new THREE.Vector3(x, y, side * span)
      const outward = new THREE.Vector3(-.79, 0, .61 * side).normalize()
      const tangent = new THREE.Vector3(.61, .16, .79 * side).normalize()
      const towardSkin = outward.clone().negate()
      const stationPoint = (s: number, t: number) => {
        const p = centre.clone().addScaledVector(tangent, s * radius)
        p.y += t * height
        return p
      }
      const skinAt = (point: THREE.Vector3) => {
        const origin = point.clone().addScaledVector(outward, .38)
        const hit = skin.cast(origin, towardSkin, .85)
        if (!hit) throw new Error('Could not locate the 787 optical face on ' + id)
        return hit.point
      }
      // Across the smoothed source island, the nose of the fairing can be
      // proud of its centre. Fit the complete rim to the skin and carry the
      // lens ahead of the highest sampled point, including on the simplified GLB.
      let front = -Infinity
      for (let ring = 0; ring <= 4; ring++) {
        for (let i = 0; i < 32; i++) {
          const angle = i * Math.PI / 16
          const sample = stationPoint(ring / 4 * Math.cos(angle), ring / 4 * Math.sin(angle))
          front = Math.max(front, skinAt(sample).sub(sample).dot(outward))
        }
      }
      const patch = (cx: number, cy: number, rx: number, ry: number, inner: number, lift: number,
        squared = false, rim = false, cupDepth = 0) => {
        const vertices: number[] = [], uv: number[] = [], triangles: number[] = []
        const divisions = 32, rings = 4
        for (let radial = 0; radial <= rings; radial++) {
          const scale = inner + (1 - inner) * radial / rings
          for (let i = 0; i <= divisions; i++) {
            const angle = i * 2 * Math.PI / divisions
            const form = (n: number) => squared ? Math.sign(n) * Math.pow(Math.abs(n), .52) : n
            const dx = scale * form(Math.cos(angle)), dy = scale * form(Math.sin(angle))
            const s = cx + rx * dx, t = cy + ry * dy
            const sample = stationPoint(s, t)
            const depth = front + .006 + .004 * (1 - s * s - t * t) + lift + cupDepth * scale * scale
            const point = sample.clone().addScaledVector(outward, depth)
            if (rim) point.lerp(skinAt(sample), (scale - inner) / (1 - inner))
            vertices.push(point.x, point.y, point.z)
            // D2B photograph has the outboard end at left and slopes
            // down toward its inboard end. Keep the original lettering upright.
            uv.push(.5 - .44 * s, .5 + .39 * t + .16 * s)
            if (radial === 0 || i === 0) continue
            const d = radial * (divisions + 1) + i, a = d - divisions - 2
            if (side > 0) triangles.push(a, d - 1, d, a, d, a + 1)
            else triangles.push(a, d, d - 1, a, a + 1, d)
          }
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
        g.setIndex(triangles)
        g.computeVertexNormals()
        return g
      }
      add(id + '-seal', patch(0, 0, 1.04, 1.04, .88, .004, false, true), seal)
      add(id + '-face', patch(0, 0, .92, .92, 0, .0035), side < 0 ? photo : surround)
      if (side < 0) continue
      // The port view represents the documented paired modules without
      // copying a starboard photograph, lens inscription or unverified LED count.
      const carriers: THREE.BufferGeometry[] = [], optics: THREE.BufferGeometry[] = []
      for (const offset of [-.29, .29]) {
        const width = type === 'anti-collision' ? .29 : .21
        carriers.push(patch(offset, 0, width, .65, 0, .006, true))
        optics.push(patch(offset, 0, width * .83, .53, 0, .007, true, false, .007))
      }
      add(id + '-carriers', mergeGeometries(carriers), board)
      add(id + '-reflectors', mergeGeometries(optics), type === 'forward-position' ? positionTint : reflector)
    }
  }
}
