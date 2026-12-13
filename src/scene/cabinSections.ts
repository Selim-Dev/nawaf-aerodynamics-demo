/**
 * Cabin lining outlines for the cabin shell (CabinShell.tsx), port half, in metres:
 * [lateral distance from the centreline, height above the cabin floor].
 *
 *  - wall: inner face of the sidewall lining from the floor up to where the side bin covers it.
 *  - ceiling: from the top inboard edge of the side bin to the centre bin or the centreline.
 *  - centreFrom: index of the first ceiling point that turns down to the centre bin; where there is
 *    no centre bin the ceiling continues level from the point before it to the centreline.
 *  - centre: a separate centre ceiling panel (787), outboard end first.
 *  - shades: the cabin windows have pull-down shades (the 787 dims its windows electrically).
 *
 * The outlines are traced from the airport-planning cross-sections named on each entry. Where a
 * bin already modelled from installation figures differs from the planning drawing, the wall and
 * ceiling end at that bin. Window openings are not part of the outline: the shell cuts them where
 * the model has its window panes. Schematic, not to scale.
 */
export interface CabinSection {
  wall: [number, number][]
  ceiling: [number, number][]
  centreFrom?: number
  centre?: [number, number][]
  shades: boolean
  /**
   * Name of the model's window-pane material, for a model whose panes the material pass does not mark
   * (it keeps their own finish). The shell then also draws the daylight in each window opening.
   */
  paneMaterial?: string
  /**
   * Stations where the lining starts and ends when the cabin plan runs past the first and last windows:
   * plain bays continue the wall to these stations.
   */
  span?: [number, number]
}

export const CABIN_SECTIONS: Record<string, CabinSection> = {
  // Airbus A330 AC, 2-5-0 Interior Arrangements - Cross Section, FIGURE-2-5-0-991-001-A01 (p. 102,
  // marked for the A330-900): the cabin outline of the economy section, scaled by the 5.64 m fuselage
  // width. The wall ends at the side bin; the ceiling ends at the stem of the centre bin.
  a330: {
    wall: [[2.597, 0], [2.589, 0.05], [2.548, 0.093], [2.627, 0.33], [2.621, 0.539], [2.598, 0.748], [2.558, 0.954],
      [2.502, 1.156], [2.428, 1.352], [2.34, 1.543], [2.235, 1.725]],
    ceiling: [[1.191, 2.347], [0.896, 2.386], [0.592, 2.41], [0.289, 2.421], [0.252, 2.422], [0.229, 2.413], [0.207, 2.391], [0.195, 2.356]],
    centreFrom: 4,
    shades: true,
  },
  // Boeing 787 ACAP (D6-58333 Rev Q), 2.5.1 Cabin Cross-Sections, first/business section (p. 2-12),
  // scaled by its 57 in (1.45 m) dimension. The wall is drawn through a window there; the outline
  // here follows the lining across it. Wall and ceiling end at the side bin of the modelled
  // detailed station (bin-port-closed), which sits further outboard than in the drawing.
  b787: {
    wall: [[2.734, 0], [2.748, 0.4], [2.755, 0.774], [2.7, 1.15], [2.585, 1.446], [2.499, 1.638], [2.43, 1.715]],
    ceiling: [[1.99, 2.1], [1.582, 2.209], [1.497, 2.299], [1.326, 2.384], [1.113, 2.448], [0.85, 2.5], [0.6, 2.512]],
    centre: [[0.648, 2.49], [0.614, 2.405], [0.4, 2.34], [0.2, 2.308], [0, 2.299]],
    shades: false,
  },
  // Boeing 777 ACAP (D6-58329-2 Rev G), 2.5.1 Cabin Cross-Sections, first class section (p. 2-13),
  // scaled by its 229 in (5.82 m) dimension. The wall includes the closeout under the side bin;
  // the ceiling ends at the outboard face of the centre bins.
  b777: {
    wall: [[2.865, 0], [2.882, 0.143], [2.908, 0.263], [2.925, 0.383], [2.934, 0.52], [2.934, 0.691], [2.925, 0.862],
      [2.908, 1.034], [2.882, 1.205], [2.848, 1.342], [2.797, 1.462], [2.745, 1.582], [2.711, 1.668], [2.57, 1.616],
      [2.484, 1.651], [2.364, 1.752]],
    ceiling: [[1.889, 2.199], [1.872, 2.284], [1.82, 2.353], [1.752, 2.387], [1.632, 2.404], [1.12, 2.404], [1.083, 2.398],
      [0.959, 2.381], [0.89, 2.352], [0.804, 2.267], [0.774, 2.215]],
    centreFrom: 7,
    shades: true,
  },
  // A320: the lining of the reference window row (cabin-lower-liner, cabin-upper-liner, cabin-cove,
  // traced for task A02) and the ceiling of Airbus A320 AC FIGURE-2-5-0-991-005-A01 (p. 72), from
  // the top of that row's bin to the centreline.
  a320: {
    wall: [[1.77, 0], [1.8, 0.34], [1.81, 0.72], [1.76, 1.12], [1.69, 1.37], [1.6, 1.52], [1.56, 1.6], [1.43, 1.64], [1.41, 1.66]],
    ceiling: [[1.03, 1.98], [0.691, 2.065], [0.593, 2.121], [0.489, 2.164], [0.381, 2.194], [0.27, 2.21], [0, 2.213]],
    shades: true,
  },
  // Boeing 737 MAX ACAP (D6-38A004 Rev K) 2.5.1 Cabin Cross-Sections, all models (p. 2-22), scaled by the
  // 3.76 m x 4.01 m fuselage outline. The wall includes the closeout under the pivoting side bin; the
  // ceiling runs from the top of the bin housing to the centreline. The model's cabin windows are
  // Material.020. The lining runs from the divider aft of the forward galley G2 to the faces of the aft
  // galley G and lavatory D, as placed on the 178-seat plan (2.4.2, p. 2-18).
  b737: {
    wall: [[1.603, 0], [1.689, 0.269], [1.743, 0.474], [1.743, 0.802], [1.712, 0.972], [1.661, 1.146], [1.575, 1.344],
      [1.453, 1.555], [1.3, 1.566], [1.18, 1.578], [1.098, 1.593], [0.955, 1.637]],
    ceiling: [[0.594, 2.193], [0.542, 2.187], [0.317, 2.201], [0.116, 2.158], [0, 2.149]],
    shades: true,
    paneMaterial: 'Material.020',
    span: [5.545, 30.445],
  },
}
