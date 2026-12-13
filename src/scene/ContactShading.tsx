/**
 * Contact shading: surfaces close to each other darken a little, as in a photograph. It is what
 * makes a wheel sit in its bay, a seat stand on the floor and a pylon hang from the wing.
 *
 * The depth of the solid parts is drawn once more at half size, a small shader looks around each
 * point for neighbours that block the light, and the result is multiplied over the finished
 * picture. Computers only (see quality.ts). If the frame rate stays low while the picture is
 * moving, it switches itself off and the picture is drawn with fewer pixels.
 */
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { useStore } from '../store'

const SOLID = 5
/** Dev only: ?ao=on keeps the shading on when a busy computer draws slowly, for screenshots. */
const keep = import.meta.env.DEV && new URLSearchParams(window.location.search).has('ao')
const showOnly = keep && window.location.search.includes('ao=show')
const MAX_SIZE = 1400

const SCREEN = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`

/** Distance from the camera plane, from a depth-buffer value. */
const VIEW_Z = /* glsl */ `
  uniform sampler2D tDepth;
  uniform float uNear;
  uniform float uFar;
  float viewZ(vec2 uv) {
    float d = texture2D(tDepth, uv).x;
    return uNear * uFar / (uFar - d * (uFar - uNear));
  }
`

function shadeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      tDepth: { value: null as THREE.Texture | null },
      uNear: { value: 0.1 },
      uFar: { value: 1000 },
      uTan: { value: new THREE.Vector2() },
      uTexel: { value: new THREE.Vector2() },
      uStrength: { value: 1 },
      uReach: { value: new THREE.Vector2(0.12, 1.4) },
      uBias: { value: 0.02 },
    },
    vertexShader: SCREEN,
    fragmentShader: /* glsl */ `
      ${VIEW_Z}
      uniform vec2 uTan;
      uniform vec2 uTexel;
      uniform float uStrength;
      uniform vec2 uReach;
      uniform float uBias;
      varying vec2 vUv;
      vec3 at(vec2 uv) { float z = viewZ(uv); return vec3((uv * 2.0 - 1.0) * uTan * z, -z); }
      void main() {
        vec3 p = at(vUv);
        float z = -p.z;
        if (z > uFar * 0.9) { gl_FragColor = vec4(1.0); return; }
        // The surface direction, from the neighbours that lie on the same surface.
        vec3 r = at(vUv + vec2(uTexel.x, 0.0)) - p, l = p - at(vUv - vec2(uTexel.x, 0.0));
        vec3 u = at(vUv + vec2(0.0, uTexel.y)) - p, d = p - at(vUv - vec2(0.0, uTexel.y));
        vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
        float reach = clamp(z * 0.11, uReach.x, uReach.y);
        vec2 span = reach / (z * uTan) * 0.5;
        float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        float sum = 0.0;
        for (int i = 0; i < 18; i++) {
          float a = (float(i) + 0.5) / 18.0;
          float th = turn + float(i) * 2.39996323;
          vec3 v = at(vUv + span * sqrt(a) * vec2(cos(th), sin(th))) - p;
          float vv = dot(v, v);
          float f = max(reach * reach - vv, 0.0) / (reach * reach);
          sum += f * f * f * max((dot(v, n) - 0.004 * z - uBias * reach) * reach / (vv + 0.0006 * reach * reach + 1e-6), 0.0);
        }
        // Grazing surfaces see too few neighbours to judge: fade out there.
        float facing = smoothstep(0.04, 0.22, dot(n, normalize(-p)));
        // The model's flat facets shade each other a trace. Leave that out: only real corners count.
        float ao = clamp(1.09 - uStrength * facing * sum / 18.0, 0.0, 1.0);
        gl_FragColor = vec4(ao, 0.0, 0.0, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  })
}

/** Smooths along one direction without crossing from one object to another. */
function smoothMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tShade: { value: null as THREE.Texture | null }, tDepth: { value: null as THREE.Texture | null }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uStep: { value: new THREE.Vector2() } },
    vertexShader: SCREEN,
    fragmentShader: /* glsl */ `
      ${VIEW_Z}
      uniform sampler2D tShade;
      uniform vec2 uStep;
      varying vec2 vUv;
      void main() {
        float z = viewZ(vUv);
        float sum = 0.0, weight = 0.0;
        for (int i = -4; i <= 4; i++) {
          vec2 uv = vUv + uStep * float(i);
          float w = exp(-float(i * i) * 0.07) * exp(-abs(viewZ(uv) - z) / (0.012 * z + 0.004));
          sum += texture2D(tShade, uv).x * w;
          weight += w;
        }
        gl_FragColor = vec4(sum / max(weight, 1e-4), 0.0, 0.0, 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  })
}

function overlayMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tShade: { value: null as THREE.Texture | null } },
    vertexShader: SCREEN,
    fragmentShader: /* glsl */ `
      uniform sampler2D tShade;
      varying vec2 vUv;
      void main() {
        float ao = texture2D(tShade, vUv).x;
        // Light that bounces between surfaces keeps the corners from going black.
        gl_FragColor = vec4(mix(vec3(0.13, 0.14, 0.17), vec3(1.0), ao), 1.0);
      }
    `,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  })
}

export function ContactShading() {
  const invalidate = useThree((s) => s.invalidate)
  const setDpr = useThree((s) => s.setDpr)
  const kit = useMemo(() => {
    const depth = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
    depth.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
    const plain = { depthBuffer: false, generateMipmaps: false }
    const a = new THREE.WebGLRenderTarget(4, 4, plain)
    const b = new THREE.WebGLRenderTarget(4, 4, plain)
    const solid = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false })
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
    quad.frustumCulled = false
    return { depth, a, b, solid, quad, camera: new THREE.Camera(), shade: shadeMaterial(), smooth: smoothMaterial(), overlay: overlayMaterial(), buffer: new THREE.Vector2() }
  }, [])
  useEffect(() => () => {
    for (const x of [kit.depth.depthTexture!, kit.depth, kit.a, kit.b, kit.solid, kit.quad.geometry, kit.shade, kit.smooth, kit.overlay]) x.dispose()
  }, [kit])
  const pace = useRef({ slow: 0, off: false, moving: false, position: new THREE.Vector3(), turn: new THREE.Quaternion() })

  useFrame(({ gl, scene, camera }, dt) => {
    const { level, inside, authorMode } = useStore.getState()
    const p = pace.current
    // Only frames of one camera move say something about speed. Pictures drawn one at a time, as
    // when the pointer passes over parts, are apart because nothing happened in between.
    const moving = p.position.distanceToSquared(camera.position) > 1e-10 || p.turn.angleTo(camera.quaternion) > 1e-5
    const together = moving && p.moving
    p.moving = moving
    p.position.copy(camera.position)
    p.turn.copy(camera.quaternion)
    if (!keep && !p.off && together && dt < 0.25) {
      p.slow = dt > 0.03 ? p.slow + 1 : Math.max(0, p.slow - 2)
      if (p.slow > 90) {
        p.off = true
        setDpr(1)
        invalidate()
      }
    }
    if (p.off || authorMode !== 'off' || (level === 'systems' && !inside)) {
      gl.render(scene, camera)
      return
    }
    const lens = camera as THREE.PerspectiveCamera
    gl.getDrawingBufferSize(kit.buffer)
    const scale = Math.min(1, MAX_SIZE / Math.max(kit.buffer.x, kit.buffer.y))
    const w = Math.max(1, Math.round(kit.buffer.x * scale)), h = Math.max(1, Math.round(kit.buffer.y * scale))
    if (kit.a.width !== w || kit.a.height !== h) for (const t of [kit.depth, kit.a, kit.b]) t.setSize(w, h)

    // 1. Depth of everything solid.
    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh
      if (!mesh.isMesh) return
      const m = mesh.material as THREE.Material
      if (!Array.isArray(mesh.material) && !m.transparent && m.depthWrite && m.depthTest && m.colorWrite && !(m as THREE.ShaderMaterial).isShaderMaterial) mesh.layers.enable(SOLID)
      else mesh.layers.disable(SOLID)
    })
    const mask = lens.layers.mask, override = scene.overrideMaterial, background = scene.background
    lens.layers.set(SOLID)
    scene.overrideMaterial = kit.solid
    scene.background = null
    gl.setRenderTarget(kit.depth)
    gl.clear()
    gl.render(scene, lens)
    lens.layers.mask = mask
    scene.overrideMaterial = override
    scene.background = background

    // 2. Look around each point, then smooth.
    const pass = (material: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) => {
      kit.quad.material = material
      gl.setRenderTarget(target)
      gl.render(kit.quad, kit.camera)
    }
    const tan = Math.tan(THREE.MathUtils.degToRad(lens.fov) / 2)
    const s = kit.shade.uniforms
    s.tDepth.value = kit.smooth.uniforms.tDepth.value = kit.depth.depthTexture
    s.uNear.value = kit.smooth.uniforms.uNear.value = lens.near
    s.uFar.value = kit.smooth.uniforms.uFar.value = lens.far
    s.uTan.value.set(tan * lens.aspect, tan)
    s.uTexel.value.set(1 / w, 1 / h)
    s.uStrength.value = inside ? 5.2 : 4.4
    s.uReach.value.set(inside ? 0.2 : 0.12, inside ? 1.1 : 2.4)
    // The cabin lining is the aircraft's own skin: its overlapping layers must not draw rings on the wall.
    s.uBias.value = inside ? 0.07 : 0.04
    pass(kit.shade, kit.a)
    kit.smooth.uniforms.tShade.value = kit.a.texture
    kit.smooth.uniforms.uStep.value.set(1 / w, 0)
    pass(kit.smooth, kit.b)
    kit.smooth.uniforms.tShade.value = kit.b.texture
    kit.smooth.uniforms.uStep.value.set(0, 1 / h)
    pass(kit.smooth, kit.a)

    // 3. The picture, then the shading over it.
    gl.setRenderTarget(null)
    gl.render(scene, camera)
    const auto = gl.autoClear
    gl.autoClear = false
    kit.overlay.uniforms.tShade.value = kit.a.texture
    if (showOnly) { kit.overlay.blending = THREE.NoBlending; Object.assign(window, { __three: THREE, __aoinfo: { w, h, near: lens.near, far: lens.far, scale, tan, depth: [kit.depth.width, kit.depth.depthTexture!.image.width] } }) }
    pass(kit.overlay, null)
    gl.autoClear = auto
  }, 1)
  return null
}
