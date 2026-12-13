import { memo, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useStore } from '../store'
import { studioKey } from './Backdrop'
import { liveMood } from './moods'
import { liteGraphics } from './quality'
import { skinBox } from './registry'

/**
 * The shadows on the floor, from the aircraft's real shape, in two layers:
 *  - the soft shade right under it: darkest under the wheels, engines and belly,
 *    fainter under the high tail;
 *  - the shadow the key light throws, which starts sharp at the tyres and gets
 *    softer the higher the part above it is.
 * Both are drawn ONCE into small textures when the model arrives, so they cost
 * nothing per frame, which matters on phones and laptop graphics.
 *
 * Its strength follows the mood (see moods.ts): none in the Systems view.
 */
export function GroundShadow({ bounds }: { bounds?: THREE.Box3 } = {}) {
  const version = useStore((s) => s.sceneVersion)
  const box = useMemo(() => {
    void version
    return bounds ?? skinBox(new THREE.Box3())
  }, [version, bounds])
  if (box.isEmpty()) return null
  const len = box.max.x - box.min.x
  const span = box.max.z - box.min.z
  const cx = (box.max.x + box.min.x) / 2
  const cz = (box.max.z + box.min.z) / 2
  // Re-draw only if the outline itself changes (another model), not on every scene update.
  const key = [cx, cz, len, span, box.max.y].map((n) => n.toFixed(1)).join('|')
  // About 10 cm per texel whatever the size: 512 px up to an A320, 1024 for the wide-bodies.
  const size = Math.max(len, span) > 45 ? 1024 : 512
  return <Baked key={key} cx={cx} cz={cz} width={len * 1.3} depth={span * 1.3} height={box.max.y + 1} size={size} />
}

const FLOOR = 0.02

/** The thrown shadow: full darkness, with the height of the part that throws it in red. */
function castMaterial() {
  const m = new THREE.MeshDepthMaterial()
  m.side = THREE.DoubleSide
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( fragCoordZ, 0.0, 0.0, 1.0 );',
    )
  }
  m.customProgramCacheKey = () => 'floor-cast'
  return m
}

/** Puts the layers on the floor. */
function floorShadowMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tSoft: { value: null as THREE.Texture | null }, tSharp: { value: null as THREE.Texture | null }, tWide: { value: null as THREE.Texture | null }, uSoft: { value: 0 }, uCast: { value: 0 }, uHeight: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
      uniform sampler2D tSoft;
      uniform sampler2D tSharp;
      uniform sampler2D tWide;
      uniform float uSoft;
      uniform float uCast;
      uniform float uHeight;
      varying vec2 vUv;
      void main() {
        vec4 sharp = texture2D(tSharp, vUv);
        vec4 wide = texture2D(tWide, vUv);
        float height = wide.a > 0.01 ? wide.r / wide.a * uHeight : 0.0;
        float thrown = mix(sharp.a, wide.a, smoothstep(0.4, 6.0, height));
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - (1.0 - uSoft * texture2D(tSoft, vUv).a) * (1.0 - uCast * thrown));
      }
    `,
    transparent: true,
    depthWrite: false,
  })
}

/** What the floor "sees": each surface writes how close it is, and the closest one wins. */
function depthMaterial() {
  const m = new THREE.MeshDepthMaterial()
  m.side = THREE.DoubleSide
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( 0.0, 0.0, 0.0, pow( clamp( 1.0 - fragCoordZ, 0.0, 1.0 ), 1.6 ) );',
    )
  }
  return m
}

/** One direction of a soft blur; run across and then down. */
function blurMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { tMap: { value: null as THREE.Texture | null }, uStep: { value: new THREE.Vector2() } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap;
      uniform vec2 uStep;
      varying vec2 vUv;
      void main() {
        vec4 s = texture2D(tMap, vUv) * 0.1964825501511404;
        s += (texture2D(tMap, vUv + uStep * 1.411764705882353) + texture2D(tMap, vUv - uStep * 1.411764705882353)) * 0.2969069646728344;
        s += (texture2D(tMap, vUv + uStep * 3.2941176470588234) + texture2D(tMap, vUv - uStep * 3.2941176470588234)) * 0.09447039785044732;
        s += (texture2D(tMap, vUv + uStep * 5.176470588235294) + texture2D(tMap, vUv - uStep * 5.176470588235294)) * 0.010381362401148057;
        gl_FragColor = s;
      }
    `,
    depthTest: false,
    depthWrite: false,
  })
}

const Baked = memo(function Baked({ cx, cz, width, depth, height, size: SIZE }: { cx: number; cz: number; width: number; depth: number; height: number; size: number }) {
  const baked = useRef(false)
  const res = useMemo(() => {
    const fine = SIZE * (liteGraphics ? 1 : 2)
    const layer = (n: number, depthBuffer: boolean) => new THREE.WebGLRenderTarget(n, n, { depthBuffer, type: THREE.HalfFloatType, generateMipmaps: false })
    const soft = layer(SIZE, true)
    const softTemp = layer(SIZE, false)
    const sharp = layer(fine, true)
    const wide = layer(SIZE, true)
    const fineTemp = layer(fine, false)
    // A camera lying on the floor, looking straight up: right is +X (aft), up is +Z (port).
    const camera = new THREE.OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0, height)
    camera.position.set(cx, FLOOR, cz)
    camera.up.set(0, 0, 1)
    camera.lookAt(cx, FLOOR + 1, cz)
    camera.updateMatrixWorld()
    // The same camera looking along the light: the higher a part, the further its shadow falls.
    const slanted = camera.clone()
    const shear = new THREE.Matrix4()
    shear.elements[8] = studioKey.x / studioKey.y
    shear.elements[9] = studioKey.z / studioKey.y
    slanted.projectionMatrix.multiply(shear)
    slanted.projectionMatrixInverse.copy(slanted.projectionMatrix).invert()
    // The floor quad, with texture coordinates matching that camera.
    const quad = new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2)
    const uv = quad.getAttribute('uv') as THREE.BufferAttribute
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
    const material = floorShadowMaterial()
    material.uniforms.tSoft.value = soft.texture
    material.uniforms.tSharp.value = sharp.texture
    material.uniforms.tWide.value = wide.texture
    material.uniforms.uHeight.value = height
    // A full-frame quad for the blur passes; its shader ignores the camera, so it must never be culled.
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2))
    screen.frustumCulled = false
    return { soft, softTemp, sharp, wide, fineTemp, fine, camera, slanted, quad, material, depth: depthMaterial(), cast: castMaterial(), blur: blurMaterial(), screen }
  }, [cx, cz, width, depth, height, SIZE])
  useEffect(
    () => () => {
      for (const target of [res.soft, res.softTemp, res.sharp, res.wide, res.fineTemp]) target.dispose()
      res.quad.dispose()
      res.material.dispose()
      res.depth.dispose()
      res.cast.dispose()
      res.blur.dispose()
      res.screen.geometry.dispose()
      baked.current = false
    },
    [res],
  )

  const mesh = useRef<THREE.Mesh>(null)
  useFrame(({ gl, scene }) => {
    const shown = liveMood.shadow > 0.01 || liveMood.castShadow > 0.01
    if (mesh.current) {
      mesh.current.visible = shown
      res.material.uniforms.uSoft.value = liveMood.shadow
      res.material.uniforms.uCast.value = liveMood.castShadow
    }
    if (baked.current) return
    baked.current = true

    const before = {
      target: gl.getRenderTarget(),
      override: scene.overrideMaterial,
      background: scene.background,
      planes: gl.clippingPlanes,
      color: gl.getClearColor(new THREE.Color()),
      alpha: gl.getClearAlpha(),
    }
    if (mesh.current) mesh.current.visible = false
    gl.clippingPlanes = []
    scene.background = null
    gl.setClearColor(0x000000, 0)
    const draw = (target: THREE.WebGLRenderTarget, camera: THREE.Camera, material: THREE.Material) => {
      scene.overrideMaterial = material
      gl.setRenderTarget(target)
      gl.clear()
      gl.render(scene, camera)
      scene.overrideMaterial = before.override
    }
    // Two rounds, wide then tight, give a soft edge without visible steps.
    const soften = (target: THREE.WebGLRenderTarget, temp: THREE.WebGLRenderTarget, spreads: number[]) => {
      res.screen.material = res.blur
      for (const spread of spreads) {
        for (const [source, dest, x, y] of [
          [target, temp, spread, 0],
          [temp, target, 0, spread],
        ] as const) {
          res.blur.uniforms.tMap.value = source.texture
          res.blur.uniforms.uStep.value.set(x / target.width, y / target.width)
          gl.setRenderTarget(dest)
          gl.clear()
          gl.render(res.screen, res.camera)
        }
      }
    }
    draw(res.soft, res.camera, res.depth)
    soften(res.soft, res.softTemp, [2.2, 1.1])
    draw(res.sharp, res.slanted, res.cast)
    soften(res.sharp, res.fineTemp, [0.7])
    draw(res.wide, res.slanted, res.cast)
    soften(res.wide, res.softTemp, [2.6, 1.4, 0.8])
    scene.background = before.background

    gl.setRenderTarget(before.target)
    gl.setClearColor(before.color, before.alpha)
    gl.clippingPlanes = before.planes
    if (mesh.current) mesh.current.visible = shown
  })

  return <mesh ref={mesh} geometry={res.quad} material={res.material} position={[cx, FLOOR, cz]} renderOrder={2} raycast={() => null} />
})
