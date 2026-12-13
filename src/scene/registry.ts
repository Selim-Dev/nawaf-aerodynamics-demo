/**
 * Non-reactive scene registry. Scene components write here after building
 * geometry; the camera rig, hotspots and authoring tools read from it.
 * Kept outside React state because it holds three.js objects.
 */
import type * as THREE from 'three'
import type { V3 } from '../data/schema'

export interface CameraPose { position: V3; target: V3; offset: V3 }

export const sceneRegistry = {
  readPose: null as (() => CameraPose) | null,
  /** Exterior (skin) part meshes by part id. */
  skin: new Map<string, THREE.Mesh[]>(),
  /** World-space bounds by part id, for skin parts and system components alike. */
  bounds: new Map<string, THREE.Box3>(),
  /** Hotspot positions by part id. */
  anchors: new Map<string, THREE.Vector3>(),
  /**
   * Bounds and anchors of what the active system draws. Kept apart from the
   * skin's, because a system can draw a part that also exists on the exterior
   * (the rudder in Flight controls, the APU in the cabin view).
   */
  sysBounds: new Map<string, THREE.Box3>(),
  sysAnchors: new Map<string, THREE.Vector3>(),
  /** Left-hand copy of a small part drawn on both sides, for a close view. */
  sysNear: new Map<string, THREE.Box3>(),
  /** Every skin mesh, flat, for raycasts that ignore interactivity (authoring, occlusion). */
  skinMeshes: [] as THREE.Mesh[],
  version: 0,
}

/** Forgets everything about the previous aircraft (called when another aircraft is opened). */
export function resetRegistry() {
  sceneRegistry.readPose = null
  sceneRegistry.skin.clear()
  sceneRegistry.bounds.clear()
  sceneRegistry.anchors.clear()
  sceneRegistry.sysBounds.clear()
  sceneRegistry.sysAnchors.clear()
  sceneRegistry.sysNear.clear()
  sceneRegistry.skinMeshes = []
}

/** Overall box of the exterior (skin) parts, or an empty box before the model is in. */
export function skinBox(box: THREE.Box3) {
  box.makeEmpty()
  for (const id of sceneRegistry.skin.keys()) {
    const b = sceneRegistry.bounds.get(id)
    if (b) box.union(b)
  }
  return box
}

export function boundsFor(partId: string, systemsView: boolean) {
  return (systemsView && sceneRegistry.sysBounds.get(partId)) || sceneRegistry.bounds.get(partId)
}

export function anchorFor(partId: string, systemsView: boolean) {
  return systemsView ? sceneRegistry.sysAnchors.get(partId) : sceneRegistry.anchors.get(partId)
}

/** The box the camera frames: one side of a small left and right pair, or the whole part. */
export function focusBoundsFor(partId: string, systemsView: boolean) {
  return (systemsView && sceneRegistry.sysNear.get(partId)) || boundsFor(partId, systemsView)
}
