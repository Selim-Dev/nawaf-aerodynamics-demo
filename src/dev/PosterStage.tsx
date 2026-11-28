/**
 * Dev-only studio poster of one aircraft (never in the build): the full model,
 * studio light and reflections, a soft contact shadow, on a TRANSPARENT
 * background, framed tight from the front left. scripts/posters.ts screenshots
 * it into public/aircraft/<id>/poster.webp for the fleet rail and switcher.
 *
 *   /?poster=b787
 */
import { Suspense, useEffect, useLayoutEffect, useMemo } from 'react'
import * as THREE from 'three'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows } from '@react-three/drei'
import { useModel } from '../scene/gltf'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { findAircraft } from '../data/aircraft'
import type { Aircraft } from '../data/schema'
import { fitDistance } from '../scene/CameraRig'
import { frameMatrix } from '../scene/classifyParts'
import { isLoaderDefault, unpaintedMaterial } from '../scene/materials'

const id = new URLSearchParams(window.location.search).get('poster') ?? ''

function Env() {
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const pm = new THREE.PMREMGenerator(gl)
    const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = tex
    scene.environmentIntensity = 0.42
    return () => {
      tex.dispose()
      pm.dispose()
    }
  }, [gl, scene])
  return null
}

function Model({ aircraft }: { aircraft: Aircraft }) {
  const gltf = useModel(import.meta.env.BASE_URL + aircraft.model)
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera
  const size = useThree((s) => s.size)
  const { root, box } = useMemo(() => {
    const g = new THREE.Group()
    g.matrixAutoUpdate = false
    g.matrix.copy(frameMatrix(aircraft.frame))
    const model = gltf.scene.clone(true)
    model.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh && !Array.isArray(m.material) && isLoaderDefault(m.material)) m.material = unpaintedMaterial
    })
    g.add(model)
    g.updateMatrixWorld(true)
    return { root: g, box: new THREE.Box3().setFromObject(g, true) }
  }, [gltf, aircraft])
  useLayoutEffect(() => {
    const center = box.getCenter(new THREE.Vector3())
    const dir = new THREE.Vector3(-0.66, 0.26, 0.71).normalize()
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z))
    const d = fitDistance(pts, center, dir, camera.fov, size.width / size.height) * 0.7
    camera.position.copy(center).addScaledVector(dir, d)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    const t = window.setTimeout(() => (document.documentElement.dataset.ready = '1'), 600)
    return () => window.clearTimeout(t)
  }, [box, camera, size])
  const s = box.getSize(new THREE.Vector3())
  const c = box.getCenter(new THREE.Vector3())
  return (
    <>
      <primitive object={root} />
      <ContactShadows position={[c.x, 0.005, c.z]} scale={Math.max(s.x, s.z) * 1.25} blur={2.6} opacity={0.62} far={s.y * 0.9} resolution={1024} color="#04070d" />
    </>
  )
}

export default function PosterStage() {
  const aircraft = findAircraft(id)
  useEffect(() => {
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
  }, [])
  if (!aircraft) return <p style={{ color: '#fff' }}>unknown aircraft "{id}"</p>
  return (
    <div style={{ position: 'fixed', inset: 0 }}>
      <Canvas dpr={2} gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true }} camera={{ fov: 24, near: 0.5, far: 2000 }} onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}>
        <Env />
        <hemisphereLight args={['#e6eeff', '#1d2636', 0.55]} />
        <directionalLight position={[-12, 40, 14]} intensity={1.75} />
        <directionalLight position={[34, 14, -26]} intensity={0.75} color="#cfe0ff" />
        <Suspense fallback={null}>
          <Model aircraft={aircraft} />
        </Suspense>
      </Canvas>
    </div>
  )
}
