/**
 * The showroom's "laser scan": an aircraft materialises from the floor up
 * behind a glowing gold plane, and dissolves downwards when it leaves.
 *
 * Each model material gets a patched copy that draws nothing above uScanY and
 * lights a thin gold seam just below it; a ring on the scan plane adds the
 * visible scanner. One small uniform object per aircraft drives both.
 */
import * as THREE from 'three'

export interface Scan {
  /** World height of the cut: nothing above it is drawn. Huge = the whole aircraft. */
  uScanY: { value: number }
  /** 0..1 strength of the gold seam and the scanner ring. */
  uScanGlow: { value: number }
}

export const SHOWN = 1e4
export const createScan = (): Scan => ({ uScanY: { value: 0 }, uScanGlow: { value: 0 } })

const SEAM = new THREE.Color('#ffd98e')
const copies = new WeakMap<THREE.Material, WeakMap<Scan, THREE.Material>>()

export function scanMaterial(base: THREE.Material, scan: Scan): THREE.Material {
  let byScan = copies.get(base)
  if (!byScan) copies.set(base, (byScan = new WeakMap()))
  const hit = byScan.get(scan)
  if (hit) return hit
  const m = base.clone()
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uScanY = scan.uScanY
    shader.uniforms.uScanGlow = scan.uScanGlow
    shader.uniforms.uScanSeam = { value: SEAM }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vScanY;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vScanY = (modelMatrix * vec4(transformed, 1.0)).y;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vScanY;\nuniform float uScanY;\nuniform float uScanGlow;\nuniform vec3 uScanSeam;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  if (vScanY > uScanY) discard;')
      .replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\n  float scanEdge = (1.0 - smoothstep(0.0, 0.32, uScanY - vScanY)) * uScanGlow;\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, uScanSeam * 1.7, scanEdge);',
      )
  }
  byScan.set(scan, m)
  return m
}

/** Frees the patched copies made for one scan (when its aircraft leaves the stage). */
export function disposeScan(materials: Iterable<THREE.Material>) {
  for (const m of materials) m.dispose()
}

/** The scanner: a gold ring with faint concentric lines, lying on the scan plane. */
export function scanRingMaterial(scan: Scan) {
  return new THREE.ShaderMaterial({
    uniforms: { uGlow: scan.uScanGlow, uColor: { value: SEAM } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uGlow;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float r = length(vUv - 0.5) * 2.0;
        float rim = smoothstep(0.9, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r));
        float lines = smoothstep(0.42, 0.5, abs(fract(r * 26.0) - 0.5)) * 0.10 * (1.0 - r);
        float a = (rim * 0.9 + lines + (1.0 - r) * 0.035) * uGlow;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  })
}
