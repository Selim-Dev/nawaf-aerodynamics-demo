/**
 * Aircraft registry. Every folder under src/data/aircraft/ that contains the
 * four JSON files becomes an aircraft the app can show. Adding an aircraft is
 * a data task: copy a folder, change the files, no code changes.
 *
 * aircraft.json files are small and bundled with the app: they are the fleet
 * manifest (names, figures, model paths) that the landing page shows. The
 * heavy files (parts, mapping, systems) are split into one chunk per aircraft
 * and loaded only when that aircraft is opened.
 *
 * Aircraft marked "draft": true appear on the dev server only.
 */
import type { Aircraft, Category, Mapping, Media, Part, System } from '../schema'

export interface AircraftData {
  aircraft: Aircraft
  parts: Part[]
  partsById: Map<string, Part>
  figures: Readonly<Record<string, Media>>
  mapping: Mapping
  systems: System[]
  systemsById: Map<string, System>
}

type Json<T> = { default: T }
const aircraftFiles = import.meta.glob<Json<Aircraft>>('./*/aircraft.json', { eager: true })
// The heavy catalogues stay plain JSON files, fetched when their aircraft opens: JSON.parse reads
// several megabytes far faster than the same data compiled as script, which matters on slow phones.
const partFiles = import.meta.glob<string>('./*/parts.json', { query: '?url', import: 'default', eager: true })
const mappingFiles = import.meta.glob<string>('./*/mapping.json', { query: '?url', import: 'default', eager: true })
const systemFiles = import.meta.glob<string>('./*/systems.json', { query: '?url', import: 'default', eager: true })
const figureFiles = import.meta.glob<string>('./*/figures.json', { query: '?url', import: 'default', eager: true })

async function readJson<T>(url: string | undefined): Promise<T | undefined> {
  if (!url) return undefined
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Could not load ${response.url} (${response.status})`)
  return await response.json() as T
}

const folderOf = new Map<string, string>()
const manifest: Aircraft[] = []
for (const [path, mod] of Object.entries(aircraftFiles)) {
  const a = mod.default
  if (a.draft && !import.meta.env.DEV) continue
  folderOf.set(a.id, path.slice(0, path.lastIndexOf('/')))
  const revision = a.modelRevision ? '?v=' + a.modelRevision : ''
  manifest.push({ ...a, model: a.model === 'placeholder' ? a.model : a.model + revision,
    preview: a.preview ? a.preview + revision : undefined, credits: a.credits ?? [], specs: a.specs ?? [], sources: a.sources ?? [] })
}

/** Every aircraft, in fleet order. */
export const fleet: readonly Aircraft[] = manifest.sort((a, b) => a.order - b.order)
/** @deprecated use `fleet` */
export const aircraftList = fleet

export function findAircraft(id: string | null | undefined): Aircraft | undefined {
  return id ? fleet.find((a) => a.id === id) : undefined
}

export const categoryOrder: Category[] = ['narrowbody', 'widebody', 'bizjet', 'helicopter']

/** The studio poster of an aircraft: `poster` in aircraft.json, or aircraft/<id>/poster.webp by convention. */
export function posterOf(a: Aircraft) {
  return import.meta.env.BASE_URL + (a.poster ?? `aircraft/${a.id}/poster.webp`)
}

const pending = new Map<string, Promise<AircraftData>>()
const loaded = new Map<string, AircraftData>()

/** Loads an aircraft's parts, mapping and systems (once; later calls share the same promise). */
export function loadAircraftData(id: string): Promise<AircraftData> {
  const aircraft = findAircraft(id) ?? fleet[0]
  let p = pending.get(aircraft.id)
  if (!p) {
    const dir = folderOf.get(aircraft.id)!
    p = Promise.all([
      readJson<{ parts: Part[] }>(partFiles[`${dir}/parts.json`]),
      readJson<Mapping>(mappingFiles[`${dir}/mapping.json`]),
      readJson<{ systems: System[] }>(systemFiles[`${dir}/systems.json`]),
      readJson<Record<string, Media>>(figureFiles[`${dir}/figures.json`]),
    ]).then(
      ([partsFile, mappingFile, systemsFile, figureFile]) => {
        const parts = (partsFile?.parts ?? []).map((part) => {
          if (!part.figures?.length) return part
          const references = part.figures.map(({ id, callouts, calloutSet, locateHere, locateAt }) => {
            const figure = figureFile![id]
            // Most lessons use the original plate and its destinations verbatim.
            if (!callouts && !calloutSet && !locateHere && !locateAt) return figure
            return {
              ...figure,
              callouts: callouts ?? (calloutSet ? figure.calloutSets?.[calloutSet] : figure.callouts),
              modelLocation: locateHere ? { partId: part.id, system: part.kind === 'component' ? part.system : undefined } : locateAt ?? figure.modelLocation,
            }
          })
          return { ...part, media: [...(part.media ?? []), ...references] }
        })
        const systems = (systemsFile?.systems ?? []).map((s) => ({ ...s, components: s.components ?? [], routes: s.routes ?? [] }))
        const data: AircraftData = {
          aircraft,
          parts,
          partsById: new Map(parts.map((x) => [x.id, x])),
          figures: figureFile ?? {},
          mapping: mappingFile ?? { fallback: 'fuselage', entries: [] },
          systems,
          systemsById: new Map(systems.map((s) => [s.id, s])),
        }
        loaded.set(aircraft.id, data)
        return data
      },
    )
    p = p.catch((error) => {
      pending.delete(aircraft.id)
      throw error
    })
    pending.set(aircraft.id, p)
  }
  return p
}

/** An aircraft's data if it has already been loaded, without waiting. */
export function peekAircraftData(id: string): AircraftData | undefined {
  return loaded.get(id)
}

/** Ids of the parts a system draws, in the order they first appear (components before pipes). */
export function drawnPartIds(system: System): string[] {
  const ids = new Set<string>(system.topics)
  for (const c of system.components) ids.add(c.partId)
  for (const r of system.routes) if (r.partId) ids.add(r.partId)
  return [...ids]
}

export function isolateOnFocus(data: AircraftData, system: System | undefined, selected: string | null) {
  if (!selected) return false
  return data.partsById.get(selected)?.isolateOnFocus ?? !!system?.components.find((c) => c.partId === selected)?.image
}

export function inspectionContext(system: System | undefined, selected: string | null) {
  return selected ? system?.inspectionPoses?.find((pose) => pose.exposed.includes(selected))?.context : undefined
}

/** Resolve the same physical state for the visible geometry, picking and hotspot layer. */
export function hiddenParts(system: System, selected: string | null) {
  const hidden = new Set<string>()
  // The cabin's schematic pressure-bulkhead disc crosses the seated sightline.
  // Keep the full structure available in its own inspection and in the aisle.
  if (system.id === 'cabin' && (selected === 'int-flight-deck-panels' || selected === 'int-hud' ||
    selected === 'deck-forward-station' || system.components.some((part) => part.partId === selected &&
      (part.contextPart === 'deck-forward-station' || part.contextPart === 'deck-forward')))) {
    hidden.add('int-pressure-bulkheads')
  }
  const selectedControl = selected ? system.components.find((c) => c.partId === selected && c.image && c.contextPart) : undefined
  for (const component of system.components) {
    if (!component.alternativeTo) continue
    // A softkey cut from an alternate page keeps that page visible beneath it.
    const active = component.partId === selected ||
      (selectedControl?.contextPart === component.partId && selectedControl.image === component.image)
    hidden.add(active ? component.alternativeTo : component.partId)
  }
  for (const { cover, exposed } of system.inspectionPoses ?? []) {
    const absent = selected && exposed.includes(selected) ? cover : exposed
    for (const id of typeof absent === 'string' ? [absent] : absent) hidden.add(id)
  }
  // Selectable symbols cropped from a hidden page disappear with that page.
  if (hidden.size) {
    const faces = new Map(system.components.filter((c) => c.image && hidden.has(c.partId)).map((c) => [c.partId, c.image]))
    for (const c of system.components) {
      if (c.contextPart && c.image && faces.get(c.contextPart) === c.image) hidden.add(c.partId)
    }
  }
  return hidden
}

/** Systems that have something to show in the Systems view. */
export function internalSystems(data: AircraftData) {
  return data.systems.filter((s) => s.components.length > 0 || s.routes.length > 0)
}
