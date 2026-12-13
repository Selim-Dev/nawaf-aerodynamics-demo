import { drawnPartIds, type AircraftData } from '../data/aircraft'
import type { LocalText } from '../data/schema'
import { useStore, type Level } from '../store'

/** A headed block of the part list. `id` is a category (exterior) or a circuit (systems). */
export interface PartGroup { id: string; name: LocalText | null; color?: string; ids: string[] }

/**
 * The part list of the current view, in groups: exterior parts by category, or what
 * the active system draws, by circuit. Whole-system topics come first; parts shared
 * by several circuits, or in none, come last.
 */
export function partGroups(data: AircraftData, level: Level, activeSystem: string | null): PartGroup[] {
  if (level === 'exterior') {
    const exterior = data.parts.filter((p) => p.kind === 'exterior')
    return data.systems.map((sys) => ({ id: sys.id, name: sys.name, color: sys.color, ids: exterior.filter((p) => p.system === sys.id).map((p) => p.id) }))
      .filter((g) => g.ids.length)
  }
  const system = activeSystem ? data.systemsById.get(activeSystem) : undefined
  if (!system) return []
  const ids = drawnPartIds(system).filter((id) => data.partsById.has(id))
  // A part drawn in several circuits (rudder servos: Green, Blue and Yellow) must not be listed under one of them.
  const circuitsOf = new Map<string, Set<string>>()
  for (const item of [...system.components, ...system.routes])
    if (item.partId && item.circuit) circuitsOf.set(item.partId, (circuitsOf.get(item.partId) ?? new Set()).add(item.circuit))
  const topics = new Set(system.topics)
  const home = (id: string) => {
    const own = circuitsOf.get(id)
    return own?.size === 1 ? [...own][0] : own ? 'shared' : topics.has(id) ? 'overview' : 'other'
  }
  const take = (id: string, name: LocalText | null, color?: string): PartGroup => ({ id, name, color, ids: ids.filter((part) => home(part) === id) })
  return [take('overview', null), ...(system.circuits ?? []).map((c) => take(c.id, c.name, c.color)), take('shared', null), take('other', null)]
    .filter((g) => g.ids.length)
}

/**
 * The same parts as one flat list. "Previous / next part" and the arrow keys walk
 * it, so they follow the list on screen.
 */
export function orderedPartIds(data: AircraftData, level: Level, activeSystem: string | null): string[] {
  return partGroups(data, level, activeSystem).flatMap((g) => g.ids)
}

/** Selects the part before or after the current one, wrapping round, and flies the camera to it. */
export function stepPart(data: AircraftData, direction: 1 | -1) {
  const s = useStore.getState()
  const ids = orderedPartIds(data, s.level, s.activeSystem)
  if (!ids.length) return
  const i = s.selected ? ids.indexOf(s.selected) : -1
  const next = i < 0 ? (direction > 0 ? 0 : ids.length - 1) : (i + direction + ids.length) % ids.length
  s.select(ids[next], { focus: true })
}

/** Lower-case, and forgiving about Arabic spelling variants, so a search finds what was meant. */
export function normalise(text: string) {
  return text
    .toLowerCase()
    .replace(/\bf\s*\/\s*o\b|\bfo\b/g, 'first officer')
    .replace(/\bcapt\b/g, 'captain')
    .replace(/\blh\b/g, 'left')
    .replace(/\brh\b/g, 'right')
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}
