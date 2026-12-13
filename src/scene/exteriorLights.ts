import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { Box3, Color, type Mesh, type MeshStandardMaterial } from 'three'
import { useReducedMotion } from '../motion'
import type { ClassifiedPart } from './classifyParts'

type Pulse = 'beacon' | 'strobe'
// The 777 model shares one mesh across the four lenses. The mapping splits
// it by position. Its separate metal rim must stay unlit.
export function noseCircuit(partId: string, sourceName: string) {
  if (sourceName !== 'Cylinder.097_Material.076_0') return
  if (partId.startsWith('light-nose-landing-')) return 'landing'
  if (partId.startsWith('light-taxi-')) return 'taxi'
}
const lensMaterials = /^(?:light-(?:red|green|white)|landing-lens|nav_light|red_beacon|.*-(?:nav|strobe)-optic|787-.*position.*|port-tip-window-photo|scan-window-reflector)$/i

function pulseType(name: string, material: MeshStandardMaterial, mesh: Mesh): Pulse | undefined {
  if (/beacon/i.test(name)) return 'beacon'
  if (/strobe/i.test(name + material.name)) return 'strobe'
  // Some fleet assets use one node name for every fixture. Their red
  // wingtip position lights are lateral, and the red beacons are on the centreline.
  if (name.startsWith('exterior-lights') && material.name === 'light-red') {
    const box = new Box3().setFromObject(mesh)
    if (box.min.z > -0.35 && box.max.z < 0.35) return 'beacon'
  }
}

export function useExteriorLights(parts: Map<string, ClassifiedPart>, night: boolean) {
  const invalidate = useThree((s) => s.invalidate)
  const reducedMotion = useReducedMotion()
  const lamps = useMemo(() => {
    const byMesh = new Map<Mesh, MeshStandardMaterial>()
    const pulsing = new Map<Pulse, MeshStandardMaterial[]>()
    const variants = new Map<MeshStandardMaterial, Map<Pulse | undefined, MeshStandardMaterial>>()
    for (const [partId, part] of parts) for (const mesh of part.meshes) {
      const base = (mesh.userData.baseMaterial ?? mesh.material) as MeshStandardMaterial
      const sourceName = String(mesh.userData.sourceName ?? '')
      const crownBeacon = partId === 'light-beacon-upper' && sourceName === 'Sphere'
      if (!base.isMeshStandardMaterial || (!lensMaterials.test(base.name) && !crownBeacon && !noseCircuit(partId, sourceName))) continue
      const pulse = pulseType(`${partId} ${sourceName}`, base, mesh)
      let modes = variants.get(base)
      if (!modes) variants.set(base, modes = new Map())
      let lit = modes.get(pulse)
      if (!lit) {
        lit = base.clone()
        if (lit.emissive.getHex() === 0) lit.emissive.copy(base.map ? new Color('white') : base.color)
        lit.emissiveMap = base.emissiveMap ?? base.map
        lit.emissiveIntensity = 2.4
        modes.set(pulse, lit)
        if (pulse) {
          const materials = pulsing.get(pulse) ?? []
          materials.push(lit)
          pulsing.set(pulse, materials)
        }
      }
      byMesh.set(mesh, lit)
    }
    return { byMesh, pulsing, variants }
  }, [parts])

  useEffect(() => () => {
    for (const modes of lamps.variants.values()) for (const material of modes.values()) material.dispose()
  }, [lamps])

  useEffect(() => {
    const beacon = lamps.pulsing.get('beacon') ?? []
    const strobe = lamps.pulsing.get('strobe') ?? []
    const pattern = [[2.4, 0.25, 460], [0.25, 3, 100], [0.25, 0.25, 1240]] as const
    let timer: number | undefined
    let frame = 0
    const update = () => {
      const [red, white, hold] = pattern[frame]
      for (const material of beacon) material.emissiveIntensity = red
      for (const material of strobe) material.emissiveIntensity = white
      invalidate()
      frame = (frame + 1) % pattern.length
      timer = window.setTimeout(update, hold)
    }
    if (night && !reducedMotion && (beacon.length || strobe.length)) update()
    else {
      for (const material of [...beacon, ...strobe]) material.emissiveIntensity = 2.4
      if (beacon.length || strobe.length) invalidate()
    }
    return () => window.clearTimeout(timer)
  }, [lamps, night, reducedMotion, invalidate])

  return lamps.byMesh
}
