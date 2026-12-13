/**
 * Data schemas for an aircraft's content and geometry.
 *
 * The app imports only the TYPES from this file (`import type`), so zod is
 * never bundled. `scripts/validate.ts` uses the schemas themselves to check
 * the JSON files before every build.
 *
 * Conventions
 *  - Text that the learner reads is always `{ en, ar }`.
 *  - Coordinates are metres in the aircraft frame:
 *      origin = nose tip projected onto the ground, on the centreline
 *      +X = aft, +Y = up, +Z = port (left side, seen from the cockpit)
 *  - Rotations are Euler angles in degrees, XYZ order.
 *  - `mirror: true` duplicates an item to the other side (z -> -z).
 */
import { z } from 'zod'

const nonEmpty = z.string().trim().min(1)
export const LocalText = z.object({ en: nonEmpty, ar: nonEmpty }).strict()
export const LocalParagraphs = z
  .object({ en: z.array(nonEmpty).min(1), ar: z.array(nonEmpty).min(1) })
  .strict()
export const Vec3 = z.tuple([z.number(), z.number(), z.number()])
const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'ids are lower-case words joined by "-"')
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'colours are #rrggbb')
const PartLink = z.object({ partId: id, system: id.optional() }).strict()

// ---------- parts.json: every clickable thing, exterior or internal ----------
const Callout = z.object({
  label: LocalText, x: z.number().min(0).max(100), y: z.number().min(0).max(100),
  partId: id, system: id.optional(),
  /** Visit the installed exterior part even if a system layer also depicts it. */
  exterior: z.literal(true).optional(),
  /** Open this figure in the destination part's gallery when following the callout. */
  destinationFigure: id.optional(),
  /** Centre of the individual seat identified by a cabin-plan callout, in aircraft metres. */
  seatPoint: Vec3.optional(),
}).strict()
export const Media = z
  .object({
    type: z.enum(['image', 'video', 'youtube']),
    src: nonEmpty,
    /** Short aircraft-specific name for switching figures without closing the reader. */
    title: LocalText.optional(),
    caption: LocalText.optional(),
    poster: z.string().optional(),
    preview: nonEmpty.optional(),
    embeddedArtwork: z.boolean().optional(),
    /** Pixel size in the source, when the picture is smoothly enlarged for reading. No detail is added. */
    enlargedFrom: z.tuple([z.number().int().positive(), z.number().int().positive()]).optional(),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
    /** Fine detail the supplied illustration cannot resolve at inspection size. */
    resolutionNote: LocalText.optional(),
    source: z.object({
      manual: nonEmpty, revision: nonEmpty, page: z.number().int().positive().optional(),
      kind: z.literal('photograph').optional(),
      /** What kind of evidence the picture is. displayPage: a cockpit display, ECAM/EICAS or synoptic page.
       * textExtract: text or a table. compositePlate: a photograph combined with a drawing.
       * componentView: a component off the aircraft (bench photo or maker's render). projectDiagram: drawn for this app. */
      evidence: z.enum(['installedPhoto', 'installationDrawing', 'functionalSchematic', 'geometryPlan', 'photoBasedDrawing',
        'displayPage', 'textExtract', 'compositePlate', 'componentView', 'projectDiagram']).optional(),
      license: z.object({ label: nonEmpty, url: z.url() }).strict().optional(),
      figure: nonEmpty, applicability: LocalText, credit: nonEmpty, url: z.url().optional(),
      /** Short effectivity shown above the topic when the artwork comes from another configuration. */
      comparison: LocalText.optional(),
      pageFile: nonEmpty.optional(),
    }).strict().refine((source) => source.kind === 'photograph'
      ? !!source.url && !source.page && !source.pageFile
      : !!source.page, 'Identify a manual page or give the original standalone photograph URL').optional(),
    /** For a picture of installed hardware: only what the picture or its source shows or states, never inferred. */
    view: z.object({
      /** The exact item shown: its side, number or position, e.g. "Left engine (ENG 1)". */
      instance: LocalText.optional(),
      /** A fixed part of the aircraft visible in the picture or named by its source, for orientation. */
      landmark: LocalText.optional(),
      /** Where the camera or the drawing looks from, as the picture or source states it. */
      direction: LocalText.optional(),
    }).strict().refine((view) => view.instance || view.landmark || view.direction, 'Give at least one view field').optional(),
    /** Where the subject of this specific figure can be inspected in the loaded aircraft. */
    modelLocation: z.union([
      PartLink,
      z.object({ referenceNeeded: LocalText }).strict(),
    ]).optional(),
    callouts: z.array(Callout).optional(),
    /** Reuse one source drawing on installations with different selectable endpoints. */
    calloutSets: z.record(id, z.array(Callout)).optional(),
  })
  .strict()
export const FiguresFile = z.record(id, Media)

export const Part = z
  .object({
    id,
    kind: z.enum(['exterior', 'component']),
    system: id,
    name: LocalText,
    short: LocalText,
    details: LocalParagraphs,
    location: LocalText.optional(),
    question: LocalText.optional(),
    /** Interactive circuit lesson backed by the selected A320 CFM56 exterior-light figures. */
    exteriorLightCircuit: z.enum(['nav', 'strobe', 'beacon', 'scan']).optional(),
    landingLightLesson: z.enum(['left', 'right']).optional(),
    trimAirLesson: z.literal(true).optional(),
    rainRemovalLesson: z.enum(['left', 'right']).optional(),
    highLiftLesson: z.enum(['slat', 'flap']).optional(),
    idgLesson: z.enum(['1', '2']).optional(),
    packLesson: z.enum(['left', 'right']).optional(),
    antiIceLesson: z.boolean().optional(),
    serviceLesson: z.enum(['start', 'cabin', 'power']).optional(),
    supplyLesson: z.enum(['left', 'centre', 'right', 'batteries']).optional(),
    wingHeatLesson: z.number().int().min(1).max(24).optional(),
    cabinAirLesson: z.enum(['a330', 'b777']).optional(),
    overheadLesson: z.enum(['nose', 'wiper-left', 'wiper-right']).optional(),
    batteryLesson: z.enum(['1', '2']).optional(),
    aftAxleLesson: z.boolean().optional(),
    rectifierLesson: z.boolean().optional(),
    hydraulicLesson: z.boolean().optional(),
    flightInputLesson: z.enum(['column', 'pedals']).optional(),
    referenceNeeded: LocalText.optional(),
    sourceToInspect: nonEmpty.optional(),
    references: z.array(z.object({ title: LocalText, url: z.httpUrl() }).strict()).min(1).optional(),
    aliases: z.array(nonEmpty).optional(),
    related: z.array(PartLink).optional(),
    /** Individually selectable components belonging to an internal assembly. */
    members: z.array(id).min(1).optional(),
    /** Nearby hardware kept in an isolated view, without enlarging the part's focus bounds. */
    inspectionNeighbors: z.array(id).min(1).optional(),
    /** Mapped exterior equipment shown when inspecting a system channel that controls it. */
    inspectionLandmarks: z.array(id).min(1).optional(),
    /** Direction from the target toward the inspection camera, in aircraft coordinates. */
    viewDirection: Vec3.optional(),
    /** A documented learning station can open at a seated sightline. Zoom to part still fits the hardware. */
    inspectionView: z.object({
      eye: Vec3,
      target: Vec3,
      /** Use this context view only on the named layer, e.g. a hatch on the exterior skin. */
      level: z.enum(['exterior', 'systems']).optional(),
      /** Keep this width in view at the target plane when the panel narrows the stage. */
      minimumWidth: z.number().positive().optional(),
    }).strict().optional(),
    /** A service station mapped on plain skin needs the surrounding airframe for orientation.
     * Metres of context to frame around its independently selectable footprint. */
    locatorRadius: z.number().positive().optional(),
    /** Start a close inspection with unrelated routes hidden, retaining physical context. */
    isolateOnFocus: z.boolean().optional(),
    media: z.array(Media).optional(),
    figures: z.array(z.object({
      id, callouts: z.array(Callout).optional(), calloutSet: id.optional(),
      /** The same source detail can illustrate corresponding fittings at several stations. */
      locateHere: z.literal(true).optional(),
      /** The corresponding part when a shared drawing is opened from this installation. */
      locateAt: PartLink.optional(),
    }).strict()).optional(),
    /** Reserved for the detailed sub-model phase (e.g. the engine drill-down). */
    subModel: z.string().nullable().optional(),
  })
  .strict()
export const PartsFile = z.object({ parts: z.array(Part).min(1) }).strict()

// ---------- mapping.json: which bit of the 3D model is which part ----------
export const Volume = z
  .object({
    shape: z.enum(['box', 'ellipsoid']),
    /** Convex, counterclockwise XY perimeter of a box cut, in unit-box coordinates. */
    outline: z.array(z.tuple([z.number().min(-0.5).max(0.5), z.number().min(-0.5).max(0.5)])).min(3).max(64).optional(),
    center: Vec3,
    size: Vec3,
    rotation: Vec3.optional(),
    mirror: z.boolean().optional(),
    /**
     * Limit this volume to these objects of the model. Use it to cut a region
     * out of one object: the rudder out of a one-piece fin, the radome out of
     * the fuselage. Such a volume also applies to objects that another entry
     * claims by name.
     */
    meshes: z.array(nonEmpty).optional(),
    /** Keep a skin cut on the named surface finish, e.g. glazing within a painted frame. */
    materials: z.array(nonEmpty).min(1).optional(),
  })
  .strict()

export const MappingEntry = z
  .object({
    partId: id,
    /** A visible skin joint cut from an otherwise continuous painted mesh. */
    jointColor: color.optional(),
    /** Show the actual exterior shell in its documented open position during a system inspection. */
    openForInspection: z.object({
      system: id, selections: z.array(id).min(1), pivot: Vec3, rotation: Vec3,
      /** A door can share a pick target with its fixed surrounding joint. */
      movingMeshes: z.array(nonEmpty).min(1).optional(),
    }).strict().optional(),
    /** A group overview frames these independently pickable exterior parts. */
    members: z.array(id).min(1).optional(),
    /** Fit an existing system component into a targeted skin opening. Local +Z faces out. */
    exteriorFitting: id.optional(),
    /** Mesh or node names in the model that belong wholly to this part. */
    meshes: z.array(nonEmpty).optional(),
    /** Regions of the model; triangles whose centre falls inside go to this part. */
    volumes: z.array(Volume).optional(),
    /** Where the hotspot dot sits and what the camera looks at. */
    anchor: Vec3.optional(),
  })
  .strict()
export const MappingFile = z
  .object({
    /** Part that receives every triangle not matched by a name or a volume. */
    fallback: id,
    /** Order matters: earlier entries win when volumes overlap. */
    entries: z.array(MappingEntry),
  })
  .strict()

// ---------- systems.json: categories and the internal systems layer ----------
export const Circuit = z.object({ id, name: LocalText, color }).strict()

/** Detailed equipment shapes. See src/scene/equipment.ts for what each one shows and how it is turned. */
export const EquipmentModel = z.enum([
  'engine-driven-pump', 'electric-motor-pump', 'air-driven-pump', 'hydraulic-reservoir', 'hydraulic-reservoir-a320', 'accumulator', 'filter-manifold',
  'power-transfer-unit', 'linear-actuator', 'servo-actuator', 'rotary-actuator', 'ball-screw-actuator',
  'power-drive-unit', 'gearbox', 'generator', 'starter-generator', 'battery', 'transformer-rectifier',
  'power-panel', 'computer', 'equipment-rack', 'external-power-receptacle', 'fuel-pump', 'fuel-boost-canister-a320', 'butterfly-valve',
  'motor-valve', 'pressure-valve', 'non-return-valve', 'outflow-valve', 'safety-valve', 'air-cycle-pack',
  'heat-exchanger', 'mixer-unit', 'fan', 'ram-air-turbine', 'fire-bottle', 'portable-extinguisher',
  'oxygen-cylinder', 'water-tank', 'waste-tank', 'wheel-brake', 'smoke-detector', 'fire-loop', 'drain-mast',
  'service-coupling', 'probe', 'antenna-blade', 'handset', 'galley', 'lavatory', 'overhead-bin', 'attendant-seat',
  'overhead-bin-a330', 'centre-bin-a330', 'overhead-bin-777', 'centre-bin-777',
  'crew-rest-module', 'cargo-container', 'slide-pack', 'life-vest', 'screen-bezel', 'sidestick', 'control-column',
  'rudder-pedals', 'throttle-quadrant', 'glareshield', 'panel-housing', 'panel-housing-a320', 'pedestal', 'pedestal-787',
  'overhead-housing', 'pilot-seat', 'thrust-levers-airbus', 'thrust-levers-787', 'yoke-column',
  'airbus-sidestick', 'thrust-levers-777',
  'overhead-bin-737', 'control-stand-737', 'trim-wheel-737',
])

const surfaceRef = z.enum(['wing', 'hstab', 'fin'])
export const Component = z
  .object({
    partId: id,
    circuit: id.optional(),
    /** Finish visible in the cited installation view for this part. */
    color: color.optional(),
    shape: z.enum(['box', 'cylinder', 'capsule', 'ellipsoid', 'panel', 'seats', 'seat', 'plate', 'disc', 'liner', 'window', 'bezel', 'couplingCap', 'cargoNet']),
    /**
     * Detailed shape drawn instead of the plain box, cylinder, capsule or ellipsoid. It fills the same
     * size, and picking still uses the plain shape. A documented `color` repaints its main body.
     */
    model: EquipmentModel.optional(),
    /** Selectable solids of the same fitted A320 reservoir. */
    reservoirSection: z.enum(['tank', 'bands', 'quantity', 'upper', 'lower']).optional(),
    /**
     * With `model`: local direction of the working end (rod, shaft, valve head), the outward side
     * (probe, aerial, coupling) or the front face (computer, galley, screen). Each model has a default.
     */
    face: z.enum(['+x', '-x', '+y', '-y', '+z', '-z']).optional(),
    /** Flat installation drawing, local +X right, +Y up. Region is [left, top, right, bottom] in the source. */
    image: nonEmpty.optional(),
    /** Same source frame at original resolution, loaded on close inspection. */
    inspectionImage: nonEmpty.optional(),
    /** Optional display page that occupies the same screen as the named default page. */
    alternativeTo: id.optional(),
    /** Neighboring instrument housing that stays visible when this face is isolated. */
    contextPart: id.optional(),
    region: z.tuple([z.number(),z.number(),z.number(),z.number()]).optional(),
    /** Physical silhouette on a rectangular illustration, in normalized image coordinates from the top left. */
    faceOutline: z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(3).max(96).optional(),
    /** One half of a round control with a horizontal division through its centre. */
    half: z.enum(['upper', 'lower']).optional(),
    /**
     * Glazing has a selectable near surface. A compartment volume allows
     * selection of its contents ahead of its far wall.
     */
    style: z.enum(['solid', 'volume', 'decal', 'glazing', 'cabinLight']).optional(),
    /** Required for every shape except 'panel'. For 'seats': centre of the first row, on the floor. */
    position: Vec3.optional(),
    /** box/ellipsoid: full size. cylinder/capsule: [diameter, length, diameter] along local Y. */
    size: Vec3.optional(),
    /** Six facets reproduce the flats of a documented coupling or fastener. */
    radialSegments: z.number().int().min(3).max(64).optional(),
    /** Axial sections of a turned housing in [length fraction, radius fraction]. */
    axialProfile: z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(2).optional(),
    /** Photographed sector of a cylinder, in degrees. The photo runs along the axis, with the first angle at its top. */
    surfacePhotoArc: z.tuple([z.number(), z.number().positive().max(360)]).optional(),
    /** The empty mouth belongs to this service port and accepts the same pick as its rim. */
    pickOpening: z.boolean().optional(),
    /** Corner radius in metres for a rounded rectangular pane or access cover. */
    cornerRadius: z.number().positive().optional(),
    /** Visible perimeter width of an open window frame or elliptical bezel. */
    rimWidth: z.number().positive().optional(),
    /** Dimensions and offset of the second face of a tapered cover or window surround. */
    backSection: z.object({
      size: z.tuple([z.number().positive(), z.number().positive()]),
      offset: z.tuple([z.number(), z.number()]),
    }).strict().optional(),
    /** Marker offset on a physical surface, in local metres from the component origin. */
    hotspotOffset: Vec3.optional(),
    /** Rounded apertures in a solid trim panel. Centres and sizes use local XY metres. */
    openings: z.array(z.object({
      center: z.tuple([z.number(), z.number()]),
      size: z.tuple([z.number().positive(), z.number().positive()]),
      radius: z.number().nonnegative(),
    }).strict()).min(1).optional(),
    rotation: Vec3.optional(),
    mirror: z.boolean().optional(),
    /** 'panel' only: a slice of a lifting surface, as fractions of its span and chord. */
    surface: surfaceRef.optional(),
    span: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
    chord: z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]).optional(),
    /** 'panel' only: thickness relative to the real surface. Below 1 sits inside the skin (tanks), above 1 stands proud. Default 0.72. */
    thickness: z.number().positive().max(2).optional(),
    side: z.enum(['port', 'starboard']).optional(),
    /** Liner cross-section in local [lateral, vertical] metres. Extruded along the fuselage. */
    profile: z.array(z.tuple([z.number(), z.number()])).min(3).optional(),
    /** Offset and scale of the aft end of a longitudinal lining, in local [lateral, vertical] coordinates. */
    aftSection: z.object({ offset: z.tuple([z.number(), z.number()]), scale: z.tuple([z.number().positive(), z.number().positive()]) }).strict().optional(),
    /** Width at the foot of a transverse cargo net, in metres. */
    bottomWidth: z.number().positive().optional(),
    /** Additional copies of the same transverse profile along a loading compartment, relative to its first station. */
    stationOffsets: z.array(z.number().positive()).optional(),
    /** 'seats' only: number of rows, distance between rows, and seats each side of the aisle. */
    rows: z.number().int().positive().optional(),
    pitch: z.number().positive().optional(),
    /** Individual seats when the source plan has staggered blocks or a tapered aisle.
     * Each entry is [aft offset, port offset, yaw in degrees] from position. */
    seatPositions: z.array(z.tuple([z.number(), z.number(), z.number()])).min(1).optional(),
    abreast: z.tuple([z.number().int().min(1).max(4), z.number().int().min(1).max(4)]).optional(),
    /**
     * 'seats' only, instead of `abreast`: seats per block from the port side across, with an
     * aisle between blocks. [3, 4, 3] is a twin-aisle 3-4-3 cabin; [1, 1] two club seats.
     */
    blocks: z.array(z.number().int().min(1).max(6)).min(1).max(5).optional(),
    /** 'seats' only: seat width and aisle width in metres (defaults 0.46 and 0.5). */
    seatWidth: z.number().positive().max(1.2).optional(),
    /** Individual crew seat with its pedestal and rear shell, as illustrated in D5C pp.15, 19. */
    seatProfile: z.literal('787-flight-deck').optional(),
    /** Approximate pan depth from the selected cabin arrangement, in metres. */
    seatDepth: z.number().positive().max(1.5).optional(),
    /** At a detailed station the modeled rail fittings carry this side of the seat. */
    detailedMountSide: z.enum(['port', 'starboard']).optional(),
    aisle: z.number().positive().max(2).optional(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (c.model && !['box', 'cylinder', 'capsule', 'ellipsoid'].includes(c.shape))
      ctx.addIssue({ code: 'custom', message: 'model needs a box, cylinder, capsule or ellipsoid' })
    if (c.model && (c.image || c.axialProfile || (c.style && c.style !== 'solid')))
      ctx.addIssue({ code: 'custom', message: 'model cannot be combined with an image, an axial profile or a see-through style' })
    if (c.face && !c.model) ctx.addIssue({ code: 'custom', message: 'face needs a model' })
    if (c.detailedMountSide && c.shape !== 'seats') ctx.addIssue({ code: 'custom', message: 'detailedMountSide requires a seat batch' })
    if (c.seatProfile && c.shape !== 'seat') ctx.addIssue({ code: 'custom', message: 'seatProfile requires an individual seat' })
    if (c.shape === 'liner' && !c.profile) ctx.addIssue({ code: 'custom', message: 'liner requires a cross-section' })
    if (c.aftSection && c.shape !== 'liner') ctx.addIssue({ code: 'custom', message: 'aftSection requires a liner' })
    if (c.shape === 'cargoNet' && (!c.bottomWidth || !c.size || c.bottomWidth > c.size[0])) ctx.addIssue({ code: 'custom', message: 'cargoNet requires a bottom width within the top width' })
    if ((c.shape === 'plate' || c.shape === 'disc') && !c.image) ctx.addIssue({ code: 'custom', message: 'illustrated surface requires an image' })
    if (c.faceOutline && c.shape !== 'plate') ctx.addIssue({ code: 'custom', message: 'faceOutline requires an illustrated plate' })
    if (c.half && c.shape !== 'disc') ctx.addIssue({ code: 'custom', message: 'half requires a disc' })
    if (c.radialSegments && c.shape !== 'cylinder') ctx.addIssue({ code: 'custom', message: 'radialSegments requires a cylinder' })
    if (c.cornerRadius && c.shape !== 'window') ctx.addIssue({ code: 'custom', message: 'cornerRadius requires a rounded rectangular surface' })
    if (c.rimWidth && ((c.shape !== 'window' && c.shape !== 'bezel') || !c.size || c.rimWidth * 2 >= Math.min(c.size[0], c.size[1])))
      ctx.addIssue({ code: 'custom', message: 'rimWidth needs a window frame or bezel with a positive open area' })
    if (c.backSection && (c.shape !== 'window' || c.openings))
      ctx.addIssue({ code: 'custom', message: 'A tapered section requires a rounded cover or single open surround' })
    if (c.openings) {
      const span = c.size?.[0] ?? 0
      const height = c.size?.[1] ?? 0
      const levels = c.shape === 'liner' && c.profile ? c.profile.map(([, y]) => y) : [-height / 2, height / 2]
      const bottom = Math.min(...levels), top = Math.max(...levels)
      if ((c.shape !== 'window' && c.shape !== 'liner') || c.rimWidth || c.openings.some(({ radius, size, center }) =>
        radius * 2 > Math.min(...size) || Math.abs(center[0]) * 2 + size[0] >= span ||
        center[1] - size[1] / 2 <= bottom || center[1] + size[1] / 2 >= top))
        ctx.addIssue({ code: 'custom', message: 'A trim aperture must fit inside its solid panel' })
    }
    if (c.shape === 'panel') {
      if (!c.surface || !c.span || !c.chord)
        ctx.addIssue({ code: 'custom', message: `panel "${c.partId}" needs surface, span and chord` })
    } else if (c.shape === 'seats') {
      if (!c.position || (!c.seatPositions && (!c.rows || !c.pitch)))
        ctx.addIssue({ code: 'custom', message: `seats "${c.partId}" need an origin and either individual stations or rows and pitch` })
    } else if (!c.position || !c.size) {
      ctx.addIssue({ code: 'custom', message: `component "${c.partId}" needs position and size` })
    }
  })

export const RouteEnd = z.union([id, Vec3])
export const Route = z
  .object({
    id,
    partId: id.optional(),
    /** Assembly that keeps this connection visible during close inspection. */
    contextPart: id.optional(),
    circuit: id.optional(),
    /** A component partId (the pipe starts at its centre) or a point. */
    from: RouteEnd,
    to: RouteEnd,
    via: z.array(Vec3),
    radius: z.number().positive().max(0.5),
    /** Local pick envelope for hoses and wires on a closely spaced assembly. */
    pickRadius: z.number().positive().max(0.5).optional(),
    color: color.optional(),
    /**
     * How the line is drawn. By default: hydraulic and fire-extinguishing lines are metal tubes, air is an insulated
     * duct, fuel a rigid pipe, electrical and signal lines a wire harness, mechanical drives a shaft or a control
     * cable. Lines with a documented colour stay plain.
     */
    style: z.enum(['tube', 'duct', 'pipe', 'harness', 'shaft', 'cable', 'plain']).optional(),
    /** 1 = flows from -> to, -1 = reverse, omitted = no animation. */
    flow: z.union([z.literal(1), z.literal(-1)]).optional(),
    mirror: z.boolean().optional(),
  })
  .strict()

export const System = z
  .object({
    id,
    name: LocalText,
    color,
    /** Effectivity of a teaching layer that compares installations from different variants. */
    applicability: LocalText.optional(),
    circuits: z.array(Circuit).optional(),
    /** Always show a dot on each component: for small, scattered items such as service points. */
    markers: z.boolean().optional(),
    /** Group lessons accessible alongside the individual installed components. */
    topics: z.array(id).optional(),
    /** Replace the normal cover or display when an exposed member of that inspection is selected. */
    inspectionPoses: z.array(z.object({
      cover: z.union([id, z.array(id).min(1)]),
      exposed: z.array(id).min(1),
      /** Neighbouring fittings visible beside the exposed component in its source view. */
      context: z.array(id).min(1).optional(),
    }).strict()).optional(),
    /** A system with no components is a category only and is not listed in the Systems view. */
    components: z.array(Component).default([]),
    routes: z.array(Route).default([]),
  })
  .strict()
export const SystemsFile = z.object({ systems: z.array(System).min(1) }).strict()

// ---------- aircraft.json: the model, its frame and its lifting surfaces ----------
export const Surface = z
  .object({
    rootLE: Vec3,
    rootChord: z.number().positive(),
    tipLE: Vec3,
    tipChord: z.number().positive(),
    /** Optional surveyed point on the span axis [span fraction, lateral station in metres]. */
    spanStation: z.tuple([z.number().gt(0).lt(1), z.number()]).optional(),
    /** Registered wing sections [span, leading-edge x, trailing-edge x, vertical correction], metres. */
    planform: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).min(2).refine(rows => rows.every(([z, le, te], i) =>
      te > le && (!i || z > rows[i - 1][0])), 'Wing stations must increase and have positive chord').optional(),
    /** Thickness / chord at root and tip. */
    thickness: z.tuple([z.number().positive(), z.number().positive()]),
    /** Unit vector the thickness is measured along (up for wings, sideways for the fin). */
    normal: Vec3,
    mirror: z.boolean().optional(),
  })
  .strict()

/** A part that turns about an axis when the rotors are switched on (helicopter rotors). */
export const Spin = z
  .object({
    type: z.literal('spin'),
    partId: id,
    /** A point on the axis, and the axis direction, in the aircraft frame. */
    pivot: Vec3,
    axis: Vec3,
    /** Display speed in turns per minute: slower than the real rotor, so it reads as turning, not strobing. */
    rpm: z.number().positive(),
    /** Regex on node names, to find the same pieces in the light preview model (landing page). */
    match: z.string().optional(),
  })
  .strict()

export const AircraftFile = z
  .object({
    id,
    /** Draft aircraft show only on the dev server and are skipped by the build check, so work in progress never ships. */
    draft: z.boolean().optional(),
    /** Fleet grouping on the landing page. */
    category: z.enum(['narrowbody', 'widebody', 'bizjet', 'helicopter']),
    /** Position in the fleet (ascending). */
    order: z.number(),
    name: LocalText,
    manufacturer: LocalText.optional(),
    /** Short type name shown large on the nameplate, the intro and the hangar floor, e.g. "A320". Defaults to the name. */
    designation: nonEmpty.optional(),
    /** One line under the name: what kind of aircraft this is. */
    tagline: LocalText.optional(),
    /** The family the model stands for, when it covers more than one type (e.g. "GVII family · G400 / G500"). */
    family: LocalText.optional(),
    /** Published overall dimensions in metres (helicopters: rotors turning; span = main rotor diameter). */
    dimensions: z.object({ length: z.number().positive(), span: z.number().positive(), height: z.number().positive() }).strict(),
    /** Studio render for the fleet (path under public/), and a light model for the landing page's 3D views. */
    poster: z.string().optional(),
    preview: z.string().optional(),
    /** Headline figures for the intro screen and the top of the data sheet. Write the unit after a space ("37.57 m"). */
    highlights: z.array(z.object({ label: LocalText, value: LocalText }).strict()).max(6).optional(),
    /** Calculated from the lesson catalogues when Vite serves or builds the fleet. */
    lessonCounts: z.object({ parts: z.number().int().nonnegative(), systems: z.number().int().nonnegative() }).optional(),
    /** Path under public/, or "placeholder" for the built-in procedural airliner. */
    model: nonEmpty,
    modelRevision: z.string().regex(/^[a-f0-9]{12}$/).optional(),
    /** Component with the applicable dimension drawing for the aircraft data sheet. */
    dimensionsPart: id.optional(),
    frame: z
      .object({ scale: z.number().positive(), rotation: Vec3, offset: Vec3 })
      .strict(),
    camera: z.object({
      position: Vec3, target: Vec3, fov: z.number().min(10).max(90), outline: z.array(Vec3).optional(),
      cockpit: z.object({ eye: Vec3, target: Vec3 }).strict().optional(),
    }).strict(),
    /** Lifting surfaces for fuel tanks and control-surface panels. A helicopter has no wing. */
    surfaces: z.object({ wing: Surface.optional(), hstab: Surface.optional(), fin: Surface.optional() }).strict(),
    /**
     * The constant fuselage section, for the frames drawn in the Systems view:
     * centreline height, half width, vertical stretch, the stations where the
     * section starts and ends, and the cabin floor height.
     */
    fuselage: z
      .object({
        yc: z.number(),
        r: z.number().positive(),
        ky: z.number().positive(),
        from: z.number(),
        to: z.number(),
        floor: z.number(),
        /** Stations between which floor beams are drawn (default: the whole section). */
        beams: z.tuple([z.number(), z.number()]).optional(),
        /** Frame spacing in metres (default 0.533, 21 in). */
        framePitch: z.number().positive().optional(),
        /** Section shape: 2 (default) is an ellipse; higher values square it off (a helicopter cabin: about 3.5). */
        squareness: z.number().min(2).max(10).optional(),
      })
      .strict()
      .optional(),
    /** Height of the "Cutaway: Top" cut (default: cabin floor + 1.2 m). */
    cutaway: z.object({ top: z.number().positive() }).strict().optional(),
    animations: z.array(Spin).optional(),
    credits: z
      .array(
        z
          .object({
            title: nonEmpty,
            author: nonEmpty,
            license: nonEmpty,
            url: z.string().optional(),
          })
          .strict(),
      )
      .default([]),
    disclaimer: LocalText.optional(),
    /** Data sheet shown when no part is selected. */
    specs: z
      .array(
        z
          .object({
            title: LocalText,
            rows: z.array(z.object({ label: LocalText, value: LocalText }).strict()).min(1),
          })
          .strict(),
      )
      .default([]),
    /** Where the figures and positions come from. */
    sources: z.array(z.object({ title: nonEmpty, url: z.string().optional(), note: LocalText.optional() }).strict()).default([]),
  })
  .strict()

export type LocalText = z.infer<typeof LocalText>
export type V3 = z.infer<typeof Vec3>
export type Part = z.infer<typeof Part>
export type Media = z.infer<typeof Media>
export type Volume = z.infer<typeof Volume>
export type MappingEntry = z.infer<typeof MappingEntry>
export type Mapping = z.infer<typeof MappingFile>
export type Circuit = z.infer<typeof Circuit>
export type Component = z.infer<typeof Component>
export type Route = z.infer<typeof Route>
export type System = z.infer<typeof System>
export type Surface = z.infer<typeof Surface>
export type Aircraft = z.infer<typeof AircraftFile>
export type Category = Aircraft['category']
