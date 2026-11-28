import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useModel } from './gltf'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh'
import type { AircraftData } from '../data/aircraft'
import { useStore } from '../store'
import { buildPlaceholder } from './PlaceholderAircraft'
import { classifyParts, frameMatrix } from './classifyParts'
import { CUT_PLANES, SIDE_INTERSECT } from './cutaway'
import { createGhostMaterial, debugMaterial, isLoaderDefault, lookFor, sharpenTextures, unpaintedMaterial } from './materials'
import { sceneRegistry } from './registry'

const noRaycast = () => {}

export function AircraftModel({ data }: { data: AircraftData }) {
  return data.aircraft.model === 'placeholder' ? <PlaceholderSource data={data} /> : <GlbSource data={data} />
}

function PlaceholderSource({ data }: { data: AircraftData }) {
  const root = useMemo(() => buildPlaceholder(data.aircraft), [data])
  return <Classified root={root} data={data} />
}

function GlbSource({ data }: { data: AircraftData }) {
  // useDraco = false, useMeshopt = true: the meshopt decoder is bundled, so nothing loads from a CDN.
  const gltf = useModel(import.meta.env.BASE_URL + data.aircraft.model)
  const maxAnisotropy = useThree((s) => s.gl.capabilities.getMaxAnisotropy())
  const root = useMemo(() => {
    sharpenTextures(gltf.scene, Math.min(8, maxAnisotropy))
    const g = new THREE.Group()
    g.matrixAutoUpdate = false
    g.matrix.copy(frameMatrix(data.aircraft.frame))
    const model = gltf.scene.clone(true)
    model.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && !Array.isArray(mesh.material) && isLoaderDefault(mesh.material)) mesh.material = unpaintedMaterial
    })
    g.add(model)
    return g
  }, [gltf, data, maxAnisotropy])
  return <Classified root={root} data={data} />
}

const ghost = createGhostMaterial()

/**
 * Rotors: the meshes of each spinning part turn about their axis while the
 * Rotors toggle is on, spooling up and down over a couple of seconds. Only the
 * meshes' matrices change, so picking (BVH raycasts use matrixWorld) still works.
 */
function useSpin(parts: ReturnType<typeof classifyParts>, data: AircraftData) {
  const spins = data.aircraft.animations
  const on = useStore((s) => s.rotors)
  const state = useRef({ speed: 0, angles: new Map<string, number>() })
  const rot = useMemo(() => ({ m: new THREE.Matrix4(), t: new THREE.Matrix4(), axis: new THREE.Vector3(), pivot: new THREE.Vector3() }), [])
  // Only the pieces that turn: `match` (on source node names) leaves out fixed parts such as a swashplate's lower ring.
  const turning = useMemo(
    () =>
      (spins ?? []).map((spin) => {
        const re = spin.match ? new RegExp(spin.match) : null
        return (parts.get(spin.partId)?.meshes ?? []).filter((m) => !re || re.test(String(m.userData.sourceName ?? '')))
      }),
    [parts, spins],
  )
  useLayoutEffect(() => {
    for (const meshes of turning) for (const m of meshes) m.userData.baseMatrix = m.matrix.clone()
  }, [turning])
  useFrame((_, dt) => {
    if (!spins?.length) return
    const st = state.current
    const before = st.speed
    st.speed += ((on ? 1 : 0) - st.speed) * Math.min(1, dt * 0.9)
    if (st.speed < 0.002 && before < 0.002) return
    spins.forEach((spin, i) => {
      const angle = (st.angles.get(spin.partId) ?? 0) + dt * st.speed * (spin.rpm / 60) * Math.PI * 2
      st.angles.set(spin.partId, angle)
      rot.pivot.set(...spin.pivot)
      rot.axis.set(...spin.axis).normalize()
      rot.m.makeTranslation(rot.pivot.x, rot.pivot.y, rot.pivot.z)
      rot.m.multiply(rot.t.makeRotationAxis(rot.axis, angle))
      rot.m.multiply(rot.t.makeTranslation(-rot.pivot.x, -rot.pivot.y, -rot.pivot.z))
      for (const mesh of turning[i] ?? []) {
        const base = mesh.userData.baseMatrix as THREE.Matrix4 | undefined
        if (!base) continue
        mesh.matrix.multiplyMatrices(rot.m, base)
        mesh.matrixWorldNeedsUpdate = true
      }
    })
  })
}

function Classified({ root, data }: { root: THREE.Object3D; data: AircraftData }) {
  const mappingOverride = useStore((s) => s.mappingOverride)
  const mapping = mappingOverride ?? data.mapping
  const level = useStore((s) => s.level)
  const hovered = useStore((s) => s.hovered)
  const selected = useStore((s) => s.selected)
  const debug = useStore((s) => s.debugColors)
  const debugMeshes = useStore((s) => s.debugMeshes)
  const cutaway = useStore((s) => s.cutaway)
  const authorMode = useStore((s) => s.authorMode)
  const bumpScene = useStore((s) => s.bumpScene)

  const parts = useMemo(() => {
    root.updateMatrixWorld(true)
    const result = classifyParts(root, mapping)
    for (const part of result.values())
      for (const m of part.meshes) {
        // Each split mesh has its own index, so it gets its own BVH; the shared vertex data is untouched.
        m.geometry.boundsTree = new MeshBVH(m.geometry)
        m.raycast = acceleratedRaycast
      }
    return result
  }, [root, mapping])

  // Publish meshes, bounds and anchors for the camera, hotspots and authoring tools.
  useLayoutEffect(() => {
    const reg = sceneRegistry
    reg.skin.clear()
    reg.skinMeshes = []
    for (const [id, part] of parts) {
      reg.skin.set(id, part.meshes)
      reg.skinMeshes.push(...part.meshes)
      reg.bounds.set(id, part.box.clone())
    }
    for (const e of mapping.entries) {
      const box = reg.bounds.get(e.partId)
      if (e.anchor) reg.anchors.set(e.partId, new THREE.Vector3(...e.anchor))
      else if (box) reg.anchors.set(e.partId, box.getCenter(new THREE.Vector3()))
    }
    bumpScene()
  }, [parts, mapping, bumpScene])

  useEffect(() => () => {
    for (const part of parts.values()) for (const m of part.meshes) m.geometry.boundsTree = undefined
  }, [parts])

  useSpin(parts, data)

  // Materials and pickability follow the UI state.
  const xray = level === 'systems'
  useEffect(() => {
    ghost.clippingPlanes = xray ? CUT_PLANES[cutaway] : []
    ghost.clipIntersection = cutaway === 'side' && SIDE_INTERSECT
    ghost.needsUpdate = true
    for (const [id, part] of parts)
      for (const m of part.meshes) {
        const base = (m.userData.baseMaterial ??= m.material) as THREE.Material
        if (xray) m.material = ghost
        else if (debugMeshes) m.material = debugMaterial(m.userData.sourceName)
        else if (debug) m.material = debugMaterial(id)
        else m.material = lookFor(base, selected === id ? 'selected' : hovered?.partId === id ? 'hover' : 'base')
        // The skin is only pickable when solid, so system parts can be clicked through it.
        m.raycast = xray ? noRaycast : acceleratedRaycast
        m.renderOrder = xray ? 10 : 0
      }
  }, [parts, xray, debug, debugMeshes, hovered, selected, cutaway])

  const setHovered = useStore((s) => s.setHovered)
  const select = useStore((s) => s.select)
  const handlersOn = !xray && authorMode !== 'route' && authorMode !== 'volumes'

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    const type = e.nativeEvent.pointerType
    if (type !== 'mouse' && type !== 'pen') return
    setHovered({ partId: e.object.userData.partId })
  }
  const out = () => setHovered(null)
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6) return // the pointer moved: this was an orbit drag, not a click
    select(e.object.userData.partId)
  }

  return (
    <group
      name="aircraft"
      onPointerOver={handlersOn ? over : undefined}
      onPointerOut={handlersOn ? out : undefined}
      onClick={handlersOn ? click : undefined}
    >
      {[...parts.values()].flatMap((p) => p.meshes.map((m) => <primitive key={m.uuid} object={m} />))}
    </group>
  )
}
