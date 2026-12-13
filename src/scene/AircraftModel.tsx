import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useModel } from './gltf'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh'
import { isolateOnFocus, type AircraftData } from '../data/aircraft'
import { useStore } from '../store'
import { buildPlaceholder } from './PlaceholderAircraft'
import { classifyParts, frameMatrix, volumeMatrix } from './classifyParts'
import { componentGeometry } from './SystemsLayer'
import { CUT_PLANES, SIDE_INTERSECT } from './cutaway'
import { noseCircuit, useExteriorLights } from './exteriorLights'
import { useUi } from '../ui/uiStore'
import { createDaylightMaterial, createGhostMaterial, createLiningMaterial, createVeilMaterial, debugMaterial, isLoaderDefault, lookFor, refineMaterials, retainModelResources, sharpenTextures, unpaintedMaterial } from './materials'
import { sceneRegistry } from './registry'
import { useNight } from './night'
import { InspectionCorners } from './InspectionCorners'

const noRaycast = () => {}

/** Outside parts that are not a cabin or flight-deck wall. */
const NOT_A_WALL = /wing|slat|flap|spoiler|aileron|engine|cfm|stabil|rudder|elevator|gear|light|antenna|discharger|probe|beacon|strobe|fairing|service|access|apu|wiper|washer|nozzle|inlet|fence|sharklet|optic|landing|turnoff|taxi|tip-|static|vane|aoa|pitot|tat|discharge|oxygen|power|cac|ram|scan|logo|nav/

/** Follows the camera in and out of the fuselage while the Cabin system is open. */
function useInside(data: AircraftData) {
  const { fuselage, dimensions } = data.aircraft
  const active = useStore((s) => s.level === 'systems' && s.activeSystem === 'cabin' && s.cutaway === 'none')
  useFrame(({ camera }) => {
    let inside = false
    if (active && fuselage) {
      const { x, y, z } = camera.position
      const taper = x < fuselage.from ? 0.32 + 0.68 * (x / fuselage.from) : x > fuselage.to ? 1 - 0.6 * (x - fuselage.to) / (dimensions.length - fuselage.to) : 1
      const r = fuselage.r * taper * 0.94
      inside = x > 1.2 && x < dimensions.length - 4 && y > fuselage.floor - 0.1 && ((y - fuselage.yc) / (r * fuselage.ky)) ** 2 + (z / r) ** 2 < 1
    }
    if (useStore.getState().inside !== inside) useStore.setState({ inside })
  })
  useEffect(() => () => useStore.setState({ inside: false }), [])
  return useStore((s) => s.inside)
}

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
  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const scene = useThree((s) => s.scene)
  const root = useMemo(() => {
    sharpenTextures(gltf.scene, Math.min(8, maxAnisotropy))
    refineMaterials(gltf.scene)
    const g = new THREE.Group()
    g.matrixAutoUpdate = false
    g.matrix.copy(frameMatrix(data.aircraft.frame))
    const model = gltf.scene.clone(true)
    model.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh && !Array.isArray(mesh.material) && isLoaderDefault(mesh.material)) mesh.material = unpaintedMaterial
    })
    g.add(model)
    // Hand the finishes' shaders to the graphics process now: it compiles them while the model is split into
    // parts and its picking trees are built (Classified), instead of holding up the first frame. The parts keep
    // these materials, so the first frame finds the same programs ready. Only once the studio's lights and
    // reflections are in the scene: shaders made without them would not be the ones the first frame uses (a
    // model already loaded in the hangar arrives in the same pass as the studio).
    let lit = false
    scene.traverseVisible((o) => { if ((o as THREE.Light).isLight) lit = true })
    if (lit && scene.environment) {
      try {
        gl.compile(g, camera, scene)
      } catch {
        // Only a head start: the first frame compiles whatever is missing.
      }
    }
    return g
  }, [gltf, data, maxAnisotropy, gl, camera, scene])
  return <Classified root={root} data={data} />
}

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
  useFrame(({ invalidate }, elapsed) => {
    if (!spins?.length) return
    const dt = Math.min(elapsed, 0.1)
    const st = state.current
    const before = st.speed
    st.speed += ((on ? 1 : 0) - st.speed) * Math.min(1, dt * 0.9)
    if (st.speed < 0.002 && before < 0.002) return
    invalidate()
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
  const invalidate = useThree((s) => s.invalidate)
  const anisotropy = useThree((s) => Math.min(8, s.gl.capabilities.getMaxAnisotropy()))
  const ghost = useMemo(createGhostMaterial, [])
  const veil = useMemo(createVeilMaterial, [])
  const lining = useMemo(createLiningMaterial, [])
  const daylight = useMemo(createDaylightMaterial, [])
  const inside = useInside(data)
  const debugMaterials = useMemo(() => new Map<string, THREE.Material>(), [])
  useEffect(() => () => {
    ghost.dispose()
    veil.dispose()
    lining.dispose()
    daylight.dispose()
    for (const material of debugMaterials.values()) material.dispose()
  }, [ghost, veil, lining, daylight, debugMaterials])
  const mappingOverride = useStore((s) => s.mappingOverride)
  const mapping = mappingOverride ?? data.mapping
  const level = useStore((s) => s.level)
  const activeSystem = useStore((s) => s.activeSystem)
  const hovered = useStore((s) => s.level === 'exterior' ? s.hovered : null)
  const selected = useStore((s) => s.selected)
  const debug = useStore((s) => s.debugColors)
  const debugMeshes = useStore((s) => s.debugMeshes)
  const cutaway = useStore((s) => s.cutaway)
  const authorMode = useStore((s) => s.authorMode)
  const bumpScene = useStore((s) => s.bumpScene)
  const members = useMemo(() => mapping.entries.find(e => e.partId === selected)?.members, [mapping, selected])
  const isolated = useStore((s) => !!s.selected && (s.level === 'systems' || !!members?.length) &&
    (s.isolate ?? isolateOnFocus(data, s.level === 'systems' ? data.systemsById.get(s.activeSystem ?? '') : undefined, s.selected)))
  const isolateExterior = isolated && level === 'exterior' && !debug && !debugMeshes && authorMode === 'off'

  const parts = useMemo(() => {
    root.updateMatrixWorld(true)
    const result = classifyParts(root, mapping)
    for (const entry of mapping.entries) {
      const opening = entry.volumes?.[0]
      const part = result.get(entry.partId)
      if (entry.jointColor && part?.meshes.length) {
        const joint = new THREE.MeshStandardMaterial({ color: entry.jointColor, roughness: 0.9 })
        for (const mesh of part.meshes) mesh.material = joint
      }
      if (!entry.exteriorFitting || !opening || !part?.meshes.length) continue
      const source = data.partsById.get(entry.exteriorFitting)
      const fitted = data.systemsById.get(source?.system ?? '')?.components.filter((c) => c.partId === source?.id || source?.members?.includes(c.partId))
      if (!fitted?.length) continue
      const hardware = fitted.map((c) => {
        const material = new THREE.MeshStandardMaterial({
          color: c.color ?? '#ffffff', emissive: c.color ?? '#ffffff', emissiveIntensity: 0.1, roughness: 0.58, metalness: 0.22,
        })
        const mesh = new THREE.Mesh(componentGeometry(data, c), material)
        if (c.image) {
          const texture = new THREE.Texture()
          texture.colorSpace = THREE.SRGBColorSpace
          texture.anisotropy = anisotropy
          texture.name = c.inspectionImage ?? c.image
          material.map = material.emissiveMap = texture
          material.emissiveIntensity = 0.52
          material.transparent = true
          material.depthWrite = false
          material.opacity = 0
          mesh.userData.fittingPhoto = material
        }
        mesh.position.set(...c.position!)
        const [x, y, z] = c.rotation ?? [0, 0, 0]
        mesh.rotation.set(x * Math.PI / 180, y * Math.PI / 180, z * Math.PI / 180)
        mesh.updateMatrix()
        mesh.matrixAutoUpdate = false
        if (c.partId !== source?.id) mesh.userData.fittedPart = c.partId
        return mesh
      })
      // Back and side faces line the opening when seen at an oblique angle.
      const recess = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({
        color: '#252b2b', roughness: 0.9, side: THREE.BackSide,
      }))
      recess.matrixAutoUpdate = false
      recess.matrix.copy(volumeMatrix(opening))
      recess.matrix.multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.25)).scale(new THREE.Vector3(1, 1, 0.5))
      const sourceName = part.meshes[0].userData.sourceName
      for (const m of part.meshes) m.geometry.dispose()
      part.meshes = [recess, ...hardware]
      for (const m of part.meshes) {
        Object.assign(m.userData, { partId: entry.partId, sourceName, exteriorFitting: true })
        m.updateMatrixWorld(true)
        part.box.union(new THREE.Box3().setFromObject(m))
      }
    }
    for (const part of result.values())
      for (const m of part.meshes) {
        // Each split mesh has its own index, so it gets its own BVH; the shared vertex data is untouched.
        m.geometry.boundsTree = new MeshBVH(m.geometry)
        m.raycast = acceleratedRaycast
        // A copy that only marks depth, for the see-through skin. It moves with its part. Small pieces
        // hide nothing worth mentioning, so they go without.
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        if (m.geometry.boundingBox!.clone().applyMatrix4(m.matrix).getSize(new THREE.Vector3()).length() < 1.2) continue
        const copy = new THREE.Mesh(m.geometry, veil)
        copy.matrixAutoUpdate = false
        copy.raycast = noRaycast
        copy.renderOrder = 9.5
        copy.visible = false
        m.userData.veil = copy
        m.add(copy)
      }
    return result
  }, [root, mapping, data, anisotropy, veil])

  const exteriorBounds = useMemo(() => {
    const bounds = new Map<string, THREE.Box3>()
    for (const [id, part] of parts) bounds.set(id, part.box.clone())
    for (const entry of mapping.entries) {
      if (!entry.members?.length) continue
      const assembly = bounds.get(entry.partId) ?? new THREE.Box3()
      for (const id of entry.members) {
        const member = bounds.get(id)
        if (member) assembly.union(member)
      }
      if (!assembly.isEmpty()) bounds.set(entry.partId, assembly)
    }
    return bounds
  }, [parts, mapping])

  // Publish meshes, bounds and anchors for the camera, hotspots and authoring tools.
  useLayoutEffect(() => {
    const reg = sceneRegistry
    reg.skin.clear()
    reg.bounds.clear()
    reg.anchors.clear()
    reg.skinMeshes = []
    for (const [id, part] of parts) {
      reg.skin.set(id, part.meshes)
      reg.skinMeshes.push(...part.meshes)
    }
    for (const [id, box] of exteriorBounds) reg.bounds.set(id, box)
    for (const e of mapping.entries) {
      const box = reg.bounds.get(e.partId)
      if (e.anchor) reg.anchors.set(e.partId, new THREE.Vector3(...e.anchor))
      else if (box) reg.anchors.set(e.partId, box.getCenter(new THREE.Vector3()))
    }
    bumpScene()
    const published = reg.skinMeshes
    return () => {
      if (reg.skinMeshes !== published) return
      reg.skinMeshes = []
      reg.skin.clear()
      reg.bounds.clear()
      reg.anchors.clear()
    }
  }, [parts, mapping, exteriorBounds, bumpScene])

  useLayoutEffect(() => retainModelResources([...parts.values()].flatMap((part) => part.meshes)), [parts])

  // Preserve the solid hatch and indicator while the pilot opens the native close-up.
  // The shared model resource lifecycle owns these textures across look and layer changes.
  useEffect(() => {
    if (level !== 'exterior' || !selected) return
    let current = true
    const loader = new THREE.ImageLoader()
    for (const mesh of parts.get(selected)?.meshes ?? []) {
      const material = mesh.userData.fittingPhoto as THREE.MeshStandardMaterial | undefined
      const texture = material?.map
      if (!material || !texture || texture.image) continue
      loader.load(import.meta.env.BASE_URL + texture.name, (image) => {
        if (!current) return
        texture.image = image
        texture.needsUpdate = true
        material.opacity = 1
        invalidate()
      })
    }
    return () => { current = false }
  }, [parts, selected, level, invalidate])

  useSpin(parts, data)

  // Materials and pickability follow the UI state.
  const xray = level === 'systems'
  const landmarks = xray && selected ? data.partsById.get(selected)?.inspectionLandmarks : undefined
  const opened = useMemo(() => xray && selected ? mapping.entries.find((entry) =>
    entry.openForInspection?.system === activeSystem && entry.openForInspection.selections.includes(selected)) : undefined,
  [mapping, activeSystem, selected, xray])
  useLayoutEffect(() => {
    const pose = opened?.openForInspection
    if (!opened || !pose) return
    const meshes = (parts.get(opened.partId)?.meshes ?? []).filter((mesh) =>
      !pose.movingMeshes || pose.movingMeshes.includes(mesh.userData.sourceName))
    const closed = meshes.map((mesh) => mesh.matrix.clone())
    const [x, y, z] = pose.pivot
    const [rx, ry, rz] = pose.rotation.map(THREE.MathUtils.degToRad)
    const transform = new THREE.Matrix4().makeTranslation(x, y, z)
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)))
      .multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z))
    for (const mesh of meshes) {
      mesh.matrix.premultiply(transform)
      mesh.updateMatrixWorld(true)
    }
    invalidate()
    return () => {
      meshes.forEach((mesh, i) => {
        mesh.matrix.copy(closed[i])
        mesh.updateMatrixWorld(true)
      })
      invalidate()
    }
  }, [opened, parts, invalidate])
  const selectedBounds = selected && !xray && !debug && !debugMeshes && authorMode === 'off' ? exteriorBounds.get(selected) : undefined
  const inspectionBounds = selectedBounds && selectedBounds.min.distanceToSquared(selectedBounds.max) <= 12.25 ? selectedBounds : undefined
  // A shape cue for larger parts as well, so the selection does not rely on its colour alone.
  const { length, span } = data.aircraft.dimensions
  const cornerBounds = inspectionBounds ?? (selectedBounds && selectedBounds.min.distanceTo(selectedBounds.max) < Math.max(length, span) * 0.5 ? selectedBounds : undefined)
  const locator = selected ? !!data.partsById.get(selected)?.locatorRadius : false
  const night = useNight((s) => s.on) && !xray
  const lamps = useExteriorLights(parts, night)
  const isNoseLesson = !xray && selected && data.partsById.get(selected)?.overheadLesson === 'nose'
  const nose = useUi((s) => isNoseLesson ? s.lessons.nose : undefined)
  useLayoutEffect(() => {
    // With one assembly isolated, the skin is only a faint landmark.
    ghost.uniforms.uBase.value = isolated ? 0.012 : 0.04
    ghost.uniforms.uRim.value = isolated ? 0.12 : 0.72
  }, [ghost, isolated])
  useEffect(() => {
    ghost.clippingPlanes = xray ? CUT_PLANES[cutaway] : []
    ghost.clipIntersection = cutaway === 'side' && SIDE_INTERSECT
    ghost.needsUpdate = true
    veil.clippingPlanes = ghost.clippingPlanes
    veil.clipIntersection = ghost.clipIntersection
    veil.needsUpdate = true
  }, [ghost, veil, xray, cutaway])
  useEffect(() => {
    for (const [id, part] of parts)
      for (const m of part.meshes) {
        const base = (m.userData.baseMaterial ??= m.material) as THREE.Material
        // Systems supplies its own full inspection assembly at the same position.
        m.visible = !(xray && m.userData.exteriorFitting) && !(xray && id !== selected && !opened && (base.userData.trim || (inside && NOT_A_WALL.test(id)))) && (!m.userData.fittingPhoto || selected === id)
        // Looking through an opened shell keeps the surrounding skin as an orientation cue.
        const landmark = landmarks?.includes(id)
        const contextOnly = (xray && !landmark && (!opened || cutaway !== 'none')) || (isolateExterior && id !== selected && !members?.includes(id))
        const wall = inside && contextOnly && !NOT_A_WALL.test(id)
        const circuit = isNoseLesson && lamps.has(m) && noseCircuit(id, m.userData.sourceName)
        if (landmark) m.material = lookFor(base, 'selected')
        else if (wall) m.material = base.userData.pane ? daylight : lining
        else if (contextOnly) m.material = ghost
        else if (debugMeshes) m.material = debugMaterial(m.userData.sourceName, debugMaterials)
        else if (debug) m.material = debugMaterial(id, debugMaterials)
        else if (circuit) {
          const lit = nose ? nose.locked && nose[circuit] : circuit === 'taxi'
          m.material = lit ? lamps.get(m)! : base
        }
        else if (!xray && lamps.has(m) && (night || id === selected || members?.includes(id))) m.material = lamps.get(m)!
        else if (inspectionBounds && selected === id && (!locator || m.userData.exteriorFitting)) m.material = base
        else if (selected === id) m.material = lookFor(base, 'selected')
        else if (hovered?.partId === (m.userData.fittedPart ?? id)) m.material = lookFor(base, 'hover')
        else m.material = members?.includes(id) && !inspectionBounds ? lookFor(base, 'selected') : base
        // The skin is only pickable when solid, so system parts can be clicked through it.
        m.raycast = xray || contextOnly ? noRaycast : acceleratedRaycast
        m.renderOrder = contextOnly && !wall ? 10 : 0
        m.castShadow = m.receiveShadow = !contextOnly
        if (m.userData.veil) m.userData.veil.visible = contextOnly && !wall
      }
    invalidate()
  }, [parts, xray, cutaway, debug, debugMeshes, hovered, selected, opened, members, landmarks, isolateExterior, inspectionBounds, ghost, debugMaterials, locator, inside, lining, daylight, night, lamps, isNoseLesson, nose, invalidate])

  const setHovered = useStore((s) => s.setHovered)
  const select = useStore((s) => s.select)
  const handlersOn = !xray && authorMode !== 'route' && authorMode !== 'volumes'

  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    const type = e.nativeEvent.pointerType
    if (type !== 'mouse' && type !== 'pen') return
    setHovered({ partId: e.object.userData.fittedPart ?? e.object.userData.partId })
  }
  const out = () => setHovered(null)
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    if (e.delta > 6) return // the pointer moved: this was an orbit drag, not a click
    const fitted = data.partsById.get(e.object.userData.fittedPart)
    if (fitted) {
      useStore.getState().locate(fitted.id, fitted.system)
      return
    }
    select(e.object.userData.partId, { focus: true })
  }

  return (
    <group
      name="aircraft"
      onPointerOver={handlersOn ? over : undefined}
      onPointerOut={handlersOn ? out : undefined}
      onClick={handlersOn ? click : undefined}
    >
      {[...parts.values()].flatMap((p) => p.meshes.map((m) => <primitive key={m.uuid} object={m} />))}
      {cornerBounds && <InspectionCorners bounds={cornerBounds} />}
    </group>
  )
}
