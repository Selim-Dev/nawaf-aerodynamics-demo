import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame, useThree } from '@react-three/fiber'
import { drawnPartIds, hiddenParts, inspectionContext, isolateOnFocus, type AircraftData } from '../data/aircraft'
import { useStore } from '../store'
import { MarkerOcclusion } from './markerOcclusion'
import { anchorFor, sceneRegistry } from './registry'

/** Closest two dots may sit on screen, centre to centre (px): a dot and its halo, with a hair of air. */
const MIN_GAP = window.matchMedia('(pointer: coarse)').matches ? 44 : 26

/** DOM dot elements by part id, registered by ui/HotspotLayer. */
export const hotspotElements = new Map<string, HTMLElement>()

/** Which parts get a dot in the current view. */
export function useHotspotIds(data: AircraftData) {
  const level = useStore((s) => s.level)
  const activeSystem = useStore((s) => s.activeSystem)
  const version = useStore((s) => s.sceneVersion)
  const selected = useStore((s) => s.selected)
  const isolate = useStore((s) => s.isolate)
  return useMemo(() => {
    void version
    const system = activeSystem ? data.systemsById.get(activeSystem) : undefined
    const list =
      level === 'exterior'
        ? data.parts.filter((p) => p.kind === 'exterior').map((p) => p.id)
        : system
          ? drawnPartIds(system)
          : []
    const selectedComponent = system?.components.find((c) => c.partId === selected)
    const members = selected ? data.partsById.get(selected)?.members : undefined
    const face = selectedComponent?.image
    const isolated = isolate ?? isolateOnFocus(data, system, selected)
    const exteriorMembers = level === 'exterior' && isolated
      ? data.mapping.entries.find(e => e.partId === selected)?.members : undefined
    const hidden = system ? hiddenParts(system, selected) : undefined
    const assembly = new Set(system?.components.filter((c) => (face && c.image === face) || c.contextPart === selected).map((c) => c.partId))
    for (const id of inspectionContext(system, selected) ?? []) assembly.add(id)
    if (selected) for (const id of data.partsById.get(selected)?.inspectionNeighbors ?? []) assembly.add(id)
    return list.filter((id) => {
      if (exteriorMembers && id !== selected && !exteriorMembers.includes(id)) return false
      if (level === 'systems' && (hidden?.has(id) || (selected && isolated && id !== selected && !members?.includes(id) && id !== selectedComponent?.contextPart && !assembly.has(id)))) return false
      return data.partsById.has(id) && !!anchorFor(id, level === 'systems')
    })
  }, [data, level, activeSystem, version, selected, isolate])
}

/**
 * Inside the canvas: projects each anchor to screen space every frame and
 * moves the matching DOM dot. A few times a second it raycasts from the
 * camera to dim dots hidden behind the aircraft.
 */
export function HotspotProjector({ data }: { data: AircraftData }) {
  const forced = useStore((s) => s.level === 'systems' && !!data.systemsById.get(s.activeSystem ?? '')?.markers)
  const show = useStore((s) => s.showHotspots) || forced
  const level = useStore((s) => s.level)
  const camera = useThree((s) => s.camera)
  const size = useThree((s) => s.size)
  const get = useThree((s) => s.get)
  useEffect(() => {
    // Dev only: lets a developer or a test script drive the scene from the browser console, e.g.
    //   __three().controls.setLookAt(camX, camY, camZ, targetX, targetY, targetZ, false)
    //   __store.getState().select('rudder')
    if (import.meta.env.DEV) Object.assign(window, { __three: get, __store: useStore })
  }, [get])
  const dirty = useRef(true)
  const cameraMatrix = useMemo(() => new THREE.Matrix4(), [])
  const projection = useMemo(() => new THREE.Matrix4(), [])
  const lastOcclusion = useRef(-Infinity)
  const occlusionDue = useRef(true)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    const off = useStore.subscribe((s, previous) => {
      if (s.sceneVersion !== previous.sceneVersion || s.selected !== previous.selected || s.focus.seatPoint !== previous.focus.seatPoint || s.isolate !== previous.isolate ||
        s.level !== previous.level || s.showHotspots !== previous.showHotspots || s.activeSystem !== previous.activeSystem) {
        dirty.current = true
        invalidate()
      }
    })
    dirty.current = true
    invalidate()
    return off
  }, [size, invalidate])
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const seatAnchor = useMemo(() => new THREE.Vector3(), [])
  const dir = useMemo(() => new THREE.Vector3(), [])
  const assemblies = useMemo(() => new Map(data.mapping.entries.filter(entry => entry.members?.length)
    .map(entry => [entry.partId, new Set(entry.members)])), [data])
  const raycaster = useMemo(() => {
    const r = new THREE.Raycaster()
    r.firstHitOnly = true
    return r
  }, [])

  // Screen-space decluttering, as on a map: a dot that would sit on one placed before it fades out
  // until the view opens up (zooming in brings it back). The selected part goes first, then the
  // dots in front of the aircraft, then the rest, each in part order (the main parts lead).
  const placed = useMemo(() => [] as { el: HTMLElement; x: number; y: number; rank: number; next: number }[], [])
  // Include the 5% projection margin and an empty border for neighbour lookups.
  const columns = Math.ceil(size.width * 1.1 / MIN_GAP) + 3
  const rows = Math.ceil(size.height * 1.1 / MIN_GAP) + 3
  const cells = useMemo(() => new Int32Array(columns * rows), [columns, rows])
  const occlusion = useMemo(() => new MarkerOcclusion(), [data])

  useFrame(() => {
    if (!show) return
    const { selected, rotors, focus } = useStore.getState()
    const changed = dirty.current || !cameraMatrix.equals(camera.matrixWorld) || !projection.equals(camera.projectionMatrix) || rotors
    if (changed) {
      cameraMatrix.copy(camera.matrixWorld)
      projection.copy(camera.projectionMatrix)
      occlusionDue.current = level === 'exterior'
      dirty.current = false
    }
    const now = performance.now()
    const checkOcclusion = occlusionDue.current && now - lastOcclusion.current > 100
    if (occlusionDue.current && !checkOcclusion) invalidate()
    if (!changed && !checkOcclusion) return
    if (checkOcclusion) {
      occlusionDue.current = false
      lastOcclusion.current = now
      occlusion.prepare(sceneRegistry.skinMeshes)
    }
    placed.length = 0
    let order = 0
    for (const [id, el] of hotspotElements) {
      order++
      const at = selected === id && focus.partId === id && focus.seatPoint
        ? seatAnchor.set(...focus.seatPoint) : anchorFor(id, level === 'systems')
      if (!at) continue
      tmp.copy(at).project(camera)
      const visible = tmp.z > -1 && tmp.z < 1 && Math.abs(tmp.x) < 1.1 && Math.abs(tmp.y) < 1.1
      const visibility = visible ? 'visible' : 'hidden'
      if (el.style.visibility !== visibility) el.style.visibility = visibility
      if (!visible) {
        if (el.tabIndex !== -1) el.tabIndex = -1
        continue
      }
      const x = (tmp.x * 0.5 + 0.5) * size.width
      const y = (-tmp.y * 0.5 + 0.5) * size.height
      const position = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
      if (el.style.transform !== position) el.style.transform = position
      if (checkOcclusion) {
        dir.copy(at).sub(camera.position)
        const dist = dir.length()
        raycaster.set(camera.position, dir.normalize())
        raycaster.far = Math.max(0, dist - 0.35)
        // A centre anchor can sit inside its own nacelle or assembly. Its visible skin
        // is a valid place to pick that dot. Other intervening parts still occlude it.
        const hit = occlusion.first(raycaster)
        const hitPart = hit?.userData.fittedPart ?? hit?.userData.partId
        const hidden = String(!!hit && hitPart !== id && !assemblies.get(id)?.has(hitPart))
        if (el.dataset.hidden !== hidden) el.dataset.hidden = hidden
      } else if (level !== 'exterior' && el.dataset.hidden !== 'false') el.dataset.hidden = 'false'
      placed.push({ el, x, y, next: -1, rank: (id === selected ? 0 : el.dataset.hidden === 'true' ? 2 : 1) * 1e4 + order })
    }
    placed.sort((a, b) => a.rank - b.rank)
    const gap2 = MIN_GAP * MIN_GAP
    cells.fill(-1)
    for (let i = 0; i < placed.length; i++) {
      const p = placed[i]
      const column = 1 + Math.floor((p.x + size.width * 0.05) / MIN_GAP)
      const row = 1 + Math.floor((p.y + size.height * 0.05) / MIN_GAP)
      const cell = row * columns + column
      // Only accepted dots within one cell can suppress this candidate.
      let crowded = false
      for (let y = cell - columns; y <= cell + columns && !crowded; y += columns) {
        for (let x = y - 1; x <= y + 1 && !crowded; x++) {
          for (let j = cells[x]; j !== -1 && !crowded; j = placed[j].next) {
            const q = placed[j]
            crowded = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 < gap2
          }
        }
      }
      if (!crowded) {
        p.next = cells[cell]
        cells[cell] = i
      }
      const flag = String(crowded)
      if (p.el.dataset.crowded !== flag) p.el.dataset.crowded = flag
      const tabIndex = crowded || p.el.dataset.hidden === 'true' ? -1 : 0
      if (p.el.tabIndex !== tabIndex) p.el.tabIndex = tabIndex
    }
  })
  return null
}
