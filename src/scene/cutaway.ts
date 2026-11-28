import * as THREE from 'three'

/** Clipping planes for the see-through skin and frames in the Systems view. */
export const CUT_PLANES = {
  none: [] as THREE.Plane[],
  /**
   * Removes everything above the cut height: the crown, overhead bins and
   * ceiling ducts, so the cabin can be seen from above. Applied to the whole
   * scene (see Viewer). The height is set per aircraft with setCutHeight().
   */
  top: [new THREE.Plane(new THREE.Vector3(0, -1, 0), 4.7)],
  /**
   * Removes the port (left) half of the fuselage: everything between the centreline and a little
   * beyond the fuselage side. The two planes are combined with clipIntersection (see SIDE_INTERSECT),
   * so the port wing, tailplane and engine stay and their pipes keep a skin around them.
   */
  side: [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0), new THREE.Plane(new THREE.Vector3(0, 0, 1), -3)],
}

/** Materials clipped by CUT_PLANES.side must set clipIntersection to this. */
export const SIDE_INTERSECT = true

/** Sets the height of the top cut (metres above the ground) for the aircraft being shown. */
export function setCutHeight(height: number) {
  CUT_PLANES.top[0].constant = height
}

/** Sets how far out from the centreline the side cut reaches (the fuselage half-width plus a margin). */
export function setCutSide(halfWidth: number) {
  CUT_PLANES.side[1].constant = -halfWidth
}
