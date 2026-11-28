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
import type { Aircraft, Category, Mapping, Part, System } from '../schema'

export interface AircraftData {
  aircraft: Aircraft
  parts: Part[]
  partsById: Map<string, Part>
  mapping: Mapping
  systems: System[]
  systemsById: Map<string, System>
}

type Json<T> = { default: T }
const aircraftFiles = import.meta.glob<Json<Aircraft>>('./*/aircraft.json', { eager: true })
const partFiles = import.meta.glob<Json<{ parts: Part[] }>>('./*/parts.json')
const mappingFiles = import.meta.glob<Json<Mapping>>('./*/mapping.json')
const systemFiles = import.meta.glob<Json<{ systems: System[] }>>('./*/systems.json')

const folderOf = new Map<string, string>()
const manifest: Aircraft[] = []
for (const [path, mod] of Object.entries(aircraftFiles)) {
  const a = mod.default
  if (a.draft && !import.meta.env.DEV) continue
  folderOf.set(a.id, path.slice(0, path.lastIndexOf('/')))
  manifest.push({ ...a, credits: a.credits ?? [], specs: a.specs ?? [], sources: a.sources ?? [] })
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
    p = Promise.all([partFiles[`${dir}/parts.json`]?.(), mappingFiles[`${dir}/mapping.json`]?.(), systemFiles[`${dir}/systems.json`]?.()]).then(
      ([partsMod, mappingMod, systemsMod]) => {
        const parts = partsMod?.default.parts ?? []
        const systems = (systemsMod?.default.systems ?? []).map((s) => ({ ...s, components: s.components ?? [], routes: s.routes ?? [] }))
        const data: AircraftData = {
          aircraft,
          parts,
          partsById: new Map(parts.map((x) => [x.id, x])),
          mapping: mappingMod?.default ?? { fallback: 'fuselage', entries: [] },
          systems,
          systemsById: new Map(systems.map((s) => [s.id, s])),
        }
        loaded.set(aircraft.id, data)
        return data
      },
    )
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
  const ids = new Set<string>()
  for (const c of system.components) ids.add(c.partId)
  for (const r of system.routes) if (r.partId) ids.add(r.partId)
  return [...ids]
}

/** Systems that have something to show in the Systems view. */
export function internalSystems(data: AircraftData) {
  return data.systems.filter((s) => s.components.length > 0 || s.routes.length > 0)
}
