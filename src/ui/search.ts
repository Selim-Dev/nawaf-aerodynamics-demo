/**
 * Search across one aircraft's parts. A pilot can type a name, a panel code
 * (197CB), an abbreviation (RAT), a common other word (windscreen) or Arabic.
 * The result is a list of parts, best match first.
 */
import { drawnPartIds, internalSystems, type AircraftData } from '../data/aircraft'
import type { Part, System } from '../data/schema'
import { normalise } from './partOrder'

/** Each line holds words that mean the same thing to a pilot. Abbreviations are the standard ones. */
const SAME_MEANING = [
  'apu | auxiliary power unit | وحدة الطاقه المساعده',
  'rat | ram air turbine | توربين هواء الدفع',
  'ptu | power transfer unit | وحدة نقل القدره',
  'edp | engine driven pump',
  'emp | electric pump | electric motor pump | electric driven pump',
  'idg | integrated drive generator',
  'vfsg | variable frequency starter generator',
  'cac | cabin air compressor',
  'gen | generator | مولد',
  'bat | battery | بطاريه',
  'tru | tr | transformer rectifier unit | transformer rectifier',
  'gpu | external power | ground power | طاقه ارضيه',
  'fcu | flight control unit',
  'mcp | mode control panel',
  'pfd | primary flight display',
  'nd | navigation display',
  'ewd | engine warning display',
  'sd | system display',
  'hud | head up display',
  'mcdu | cdu | fms | control display unit',
  'fap | flight attendant panel | forward attendant panel',
  'cids | cabin intercommunication data system',
  'psu | passenger service unit',
  'fadec | eec | engine control',
  'tcas | traffic collision avoidance',
  'elt | emergency locator transmitter',
  'adf | automatic direction finder',
  'dme | distance measuring equipment',
  'ils | instrument landing system | localizer | glideslope | glide slope',
  'ra | radio altimeter | rad alt | radalt',
  'satcom | satellite communication',
  'vhf | vhf antenna | radio antenna',
  'gps | gnss',
  'wxr | weather radar | رادار الطقس',
  'cvr | cockpit voice recorder',
  'fdr | dfdr | flight data recorder',
  'aoa | angle of attack',
  'tat | total air temperature',
  'ths | trimmable horizontal stabilizer | horizontal stabilizer | stabilizer | tailplane | stab',
  'fin | vertical stabilizer | vertical tail',
  'tailfin | tail fin | fin',
  'mlg | main landing gear | main gear | عجلات رئيسيه',
  'nlg | nose landing gear | nose gear | nose wheel | nosewheel',
  'undercarriage | landing gear | gear | wheels | عجلات | جهاز الهبوط',
  'tyre | tire | wheel | اطار | عجله',
  'windscreen | windshield | front window | زجاج امامي',
  'wiper | rain | ممسحه',
  'cockpit | flight deck | قمره القياده | كابينه القياده',
  'lav | lavatory | toilet | wc | restroom | حمام | مرحاض',
  'galley | kitchen | مطبخ',
  'seat | seats | chair | مقعد | مقاعد | كرسي',
  'window | windows | نافذه | نوافذ',
  'pump | pumps | مضخه | مضخات',
  'valve | valves | صمام | صمامات',
  'light | lights | lamp | ضوء | اضواء | مصباح',
  'pipe | line | tube | duct | انبوب | خط',
  'computer | controller | حاسوب',
  'antenna | antennas | aerial | هوائي | هوائيات',
  'bin | overhead bin | overhead locker | hatrack | stowage',
  'jumpseat | attendant seat | cabin crew seat',
  'hold | cargo compartment | cargo hold | baggage | عنبر',
  'uld | container | cargo container | حاويه',
  'slide | escape slide | evacuation slide | slide raft',
  'exit | emergency exit | مخرج',
  'door | doors | باب | ابواب',
  'winglet | sharklet | wingtip | wing tip | wingtip fence',
  'engine | powerplant | power plant | محرك',
  'reverser | thrust reverser | عاكس الدفع',
  'nacelle | cowl | fan cowl | engine cowling',
  'nozzle | exhaust | tailpipe',
  'pylon | strut',
  'bleed | bleed air | pneumatic',
  'pack | air conditioning pack | air cycle machine',
  'outflow | outflow valve | pressurization valve',
  'anti ice | antiice | ice protection | wai | deice',
  'fuel filler | refuel | refuelling | refueling | fuelling | fueling',
  'tank | fuel tank | خزان',
  'strobe | anti collision | strobe light',
  'beacon | anti collision light | rotating beacon',
  'nav light | navigation light | position light',
  'landing light | landing lights',
  'fire bottle | extinguisher | extinguishing bottle | halon',
  'smoke detector | smoke detection',
  'pitot | airspeed probe | pitot probe',
  'static port | static probe | static vent',
  'oxygen | o2 | mask | اكسجين',
  'potable water | drinking water | fresh water',
  'waste | sewage',
  'aileron | roll control',
  'elevator | pitch control',
  'rudder | yaw control',
  'spoiler | speedbrake | speed brake | airbrake | lift dumper',
  'yoke | control wheel | control column',
  'sidestick | side stick | stick',
  'thrust lever | throttle | power lever',
  'radome | nose cone',
  'belly fairing | wing body fairing',
  'forward | fwd | امامي',
  'aft | rear | خلفي',
  'starboard | right | يمين | ايمن',
  'port | left | يسار | ايسر',
  'captain | commander | كابتن | قائد الطائره',
  'first officer | copilot | co pilot | مساعد الطيار',
  'centre | center | ctr',
  'number 1 | no 1 | 1',
  'number 2 | no 2 | 2',
]
const groups = new Map<string, string[][]>()
for (const line of SAME_MEANING) {
  const phrases = line.split('|').map((p) => normalise(p))
  const words = phrases.map((p) => p.split(' '))
  // Two-letter forms (RA, ND) may be typed, but are too short to look for: they also begin other words.
  for (const p of phrases) groups.set(p, [...(groups.get(p) ?? []), ...words.filter((w) => w.join(' ') !== p && w.join(' ').length > 2)])
}
const LONGEST = Math.max(...[...groups.keys()].map((k) => k.split(' ').length))

/** One idea in the query: the words as typed, then other ways to say the same thing. */
interface Idea { typed: string[]; other: string[][] }

function ideasIn(words: string[]): Idea[] {
  const ideas: Idea[] = []
  for (let i = 0; i < words.length;) {
    let n = Math.min(LONGEST, words.length - i)
    while (n > 1 && !groups.has(words.slice(i, i + n).join(' '))) n--
    const typed = words.slice(i, i + n)
    ideas.push({ typed, other: groups.get(typed.join(' ')) ?? [] })
    i += n
  }
  return ideas
}

interface Entry { part: Part; choices: System[]; names: string[]; /** The abbreviation the name itself gives in brackets, as in "Ram air turbine (RAT)". */ abbreviations: string[]; codes: string[]; nameTerms: string[]; codeTerms: string[]; placeTerms: string[]; lesson: string[] }
export interface SearchIndex { entries: Entry[]; vocabulary: string[] }
export interface Hit { part: Part; system?: System; score: number }

const terms = (...text: (string | undefined)[]) => [...new Set(normalise(text.filter(Boolean).join(' ')).split(' ').flatMap((w) => [w, single(w)]))].filter(Boolean)

export function buildSearchIndex(data: AircraftData): SearchIndex {
  const layers = internalSystems(data).map((system) => ({ system, ids: new Set(drawnPartIds(system)) }))
  const vocabulary = new Set<string>()
  const entries = data.parts.map((part) => {
    const primary = data.systemsById.get(part.system)
    const entry: Entry = {
      part,
      choices: layers.filter((l) => l.ids.has(part.id)).map((l) => l.system),
      names: [part.name.en, part.name.ar].map(normalise),
      abbreviations: [part.name.en, part.name.ar].flatMap((name) => [...name.matchAll(/\(([^()]+)\)\s*$/g)].map((m) => normalise(m[1]))),
      codes: [part.id, ...(part.aliases ?? [])].map(normalise),
      nameTerms: terms(part.name.en, part.name.ar),
      codeTerms: terms(part.id, ...(part.aliases ?? [])),
      placeTerms: terms(part.location?.en, part.location?.ar, primary?.name.en, primary?.name.ar),
      lesson: terms(part.question?.en, part.question?.ar, part.short.en, part.short.ar),
    }
    for (const list of [entry.nameTerms, entry.codeTerms, entry.placeTerms]) for (const w of list) if (w.length > 3) vocabulary.add(w)
    return entry
  })
  return { entries, vocabulary: [...vocabulary] }
}

/** "batteries" and "battery", "spoilers" and "spoiler" are the same word to a reader. Codes keep their last letter. */
const single = (word: string) => word.length < 5 || !/^[a-z]+$/.test(word) ? word :
  word.endsWith('ies') ? word.slice(0, -3) + 'y' : /(ss|us|is)$/.test(word) ? word : /(ches|shes|xes)$/.test(word) ? word.slice(0, -2) : word.endsWith('s') ? word.slice(0, -1) : word

const has = (list: string[], word: string) => {
  const one = single(word)
  return list.some((term) => term.startsWith(word) || term.startsWith(one) || (term.startsWith('ال') && term.slice(2).startsWith(word)))
}
const hasWhole = (list: string[], words: string[]) => words.every((w) => list.some((term) => term === w || single(term) === single(w) || term === 'ال' + w))

/** How well one idea fits: typed words in the name, then in a code, then its synonyms, then the place, then the lesson. */
function fit(idea: Idea, e: Entry, withLesson: boolean) {
  if (idea.typed.every((w) => has(e.nameTerms, w))) return 1
  if (idea.typed.every((w) => has(e.codeTerms, w))) return 0.85
  for (const other of idea.other) {
    if (hasWhole(e.nameTerms, other)) return 0.8
    if (hasWhole(e.codeTerms, other)) return 0.7
  }
  if (idea.typed.every((w) => has(e.placeTerms, w))) return 0.4
  for (const other of idea.other) if (hasWhole(e.placeTerms, other)) return 0.3
  // The words of one idea can also be spread over the name, the codes and the place.
  const all = [...e.nameTerms, ...e.codeTerms, ...e.placeTerms]
  if (idea.typed.every((w) => has(all, w))) return 0.35
  if (withLesson && idea.typed.every((w) => w.length > 2 && has(e.lesson, w))) return 0.12
  return 0
}

function rank(index: SearchIndex, phrase: string, active: string | null, withLesson: boolean): Hit[] {
  const ideas = ideasIn(phrase.split(' '))
  const hits: Hit[] = []
  for (const e of index.entries) {
    let total = 0
    let missed = false
    for (const idea of ideas) {
      const f = fit(idea, e, withLesson)
      if (!f) { missed = true; break }
      total += f
    }
    if (missed) continue
    const system = e.choices.find((s) => s.id === active) ??
      (e.part.kind === 'component' ? e.choices.find((s) => s.id === e.part.system) ?? e.choices[0] : undefined)
    if (e.part.kind === 'component' && !system) continue
    const exact = e.names.includes(phrase) ? 5 : e.codes.includes(phrase) || e.abbreviations.includes(phrase) ? 4.5 :
      e.names.some((n) => n.startsWith(phrase)) ? 3 : e.names.some((n) => n.includes(phrase)) ? 2 :
      ideas.some((i) => i.other.some((o) => e.names.some((n) => n.startsWith(o.join(' '))))) ? 1.5 : 0
    // Among equals, the shorter name is the main part and the longer ones are its details.
    const brevity = 0.2 / (1 + Math.min(...e.nameTerms.length ? [e.nameTerms.length] : [9]))
    hits.push({ part: e.part, system, score: exact + total / ideas.length + brevity + (system && system.id === active ? 0.05 : 0) })
  }
  return hits.sort((a, b) => b.score - a.score)
}

/** True when two words differ by one or two typing slips. */
function nearly(a: string, b: string, slips: number) {
  if (Math.abs(a.length - b.length) > slips) return false
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length] <= slips
}

export interface SearchResult { hits: Hit[]; corrected?: string }

export function searchParts(index: SearchIndex, query: string, active: string | null): SearchResult {
  const phrase = normalise(query)
  if (!phrase) return { hits: [] }
  const hits = rank(index, phrase, active, false)
  if (hits.length >= 6) return { hits }
  const seen = new Set(hits.map((h) => h.part.id))
  const more = [...hits, ...rank(index, phrase, active, true).filter((h) => !seen.has(h.part.id))]
  if (more.length) return { hits: more }
  // Nothing found: try the closest spelling of each longer word. Abbreviations are left alone: ELAC is not ELEC.
  const words = phrase.split(' ')
  const corrected = words.map((word) => word.length < 5 || index.vocabulary.includes(word) ? word :
    closest(index.vocabulary, word, 1) ?? (word.length > 6 ? closest(index.vocabulary, word, 2) : undefined) ?? word).join(' ')
  if (corrected !== phrase) {
    const found = rank(index, corrected, active, true)
    if (found.length) return { hits: found, corrected }
  }
  // Still nothing: leave out numbers and sides ("ELAC 1" where the part is "ELAC computers").
  const core = words.filter((w) => !/^(\d+|left|right|forward|aft|no|number)$/.test(w)).join(' ')
  if (core && core !== phrase) {
    const found = rank(index, core, active, true)
    if (found.length) return { hits: found, corrected: core }
  }
  return { hits: [] }
}

const closest = (vocabulary: string[], word: string, slips: number) => vocabulary.find((v) => v[0] === word[0] && nearly(word, v, slips))

/** Where the typed words sit inside a name, to highlight them. Null when the match came from elsewhere. */
export function markRange(name: string, query: string): [number, number] | null {
  const q = query.trim().toLowerCase()
  if (!q) return null
  const at = name.toLowerCase().indexOf(q)
  return at < 0 ? null : [at, at + q.length]
}
