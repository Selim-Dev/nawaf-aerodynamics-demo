import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import type { AircraftData } from '../data/aircraft'
import { internalSystems } from '../data/aircraft'
import type { Part } from '../data/schema'
import { useL, useT } from '../i18n/useT'
import { prefersReducedMotion } from '../motion'
import { useStore } from '../store'
import { figureAssetUrl } from './FigureViewer'
import { Icon } from './icons'
import { normalise, partGroups } from './partOrder'
import { buildSearchIndex, markRange, searchParts } from './search'
import { useUi } from './uiStore'

/** Exterior: every part grouped by category. Systems: system picker and the system's parts by circuit. */
export function Sidebar({ data, onPick }: { data: AircraftData; onPick: () => void }) {
  const t = useT()
  const level = useStore((s) => s.level)
  const query = useUi((s) => s.query)
  const setQuery = useUi((s) => s.setQuery)
  const label = t('searchAircraft')
  const input = useRef<HTMLInputElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const searching = !!normalise(query)
  const active = useStore((s) => s.activeSystem)
  // A new list starts at its top. Going Back puts the old place back after this (App, restored).
  useLayoutEffect(() => { scroll.current?.scrollTo({ top: 0, behavior: 'instant' }) }, [level, active])
  // The arrow keys walk the rows; from the first row, up returns to the search box.
  const walk = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const rows = [...(scroll.current?.querySelectorAll<HTMLElement>('button') ?? [])].filter((b) => b.getClientRects().length)
    const at = rows.indexOf(document.activeElement as HTMLElement)
    const next = at + (e.key === 'ArrowDown' ? 1 : -1)
    e.preventDefault()
    if (next < 0) input.current?.focus()
    else rows[Math.min(next, rows.length - 1)]?.focus()
  }
  return (
    <nav className="sidebar-inner" aria-label={t('parts')}>
      <div className="side-head">
        <label className="search">
          <Icon name="search" size={17} />
          <input ref={input} type="search" value={query} placeholder={label} aria-label={label} aria-keyshortcuts="/" enterKeyHint="search"
            autoComplete="off" autoCorrect="off" spellCheck={false}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') walk(e)
              else if (e.key === 'Escape') {
                // First Escape empties the box, the next one leaves it.
                if (query) setQuery('')
                else e.currentTarget.blur()
                e.preventDefault()
                e.stopPropagation()
              } else if (e.key === 'Enter' && searching) {
                scroll.current?.querySelector<HTMLElement>('.search-results button')?.click()
                e.preventDefault()
              }
            }} />
          {query ? (
            <button className="icon-btn slim" aria-label={t('clearSearch')} title={t('clearSearch')} onClick={() => { setQuery(''); input.current?.focus() }}>
              <Icon name="close" size={15} />
            </button>
          ) : <kbd className="search-key" aria-hidden="true">/</kbd>}
        </label>
      </div>
      <div className="side-scroll" ref={scroll} onKeyDown={walk}>
        {searching ? <SearchResults data={data} onPick={onPick} query={query} /> :
          level === 'exterior' ? <ExteriorList data={data} onPick={onPick} /> : <SystemsList data={data} onPick={onPick} />}
      </div>
    </nav>
  )
}

const firstImage = (part: Part) => part.media?.find((m) => m.type === 'image')

function Thumb({ part }: { part: Part }) {
  const image = firstImage(part)
  return <span className="row-thumb" aria-hidden="true">
    {image ? <img src={figureAssetUrl(image.preview || image.src)} alt="" loading="lazy" decoding="async"
      onError={(e) => { e.currentTarget.style.visibility = 'hidden' }} /> : <Icon name="shape" size={18} />}
  </span>
}

/** The typed words, marked where they sit inside the name. */
function Marked({ text, query }: { text: string; query: string }) {
  const at = markRange(text, query)
  return at ? <>{text.slice(0, at[0])}<mark>{text.slice(at[0], at[1])}</mark>{text.slice(at[1])}</> : <>{text}</>
}

function SearchResults({ data, onPick, query }: { data: AircraftData; onPick: () => void; query: string }) {
  const t = useT(), L = useL()
  const active = useStore((s) => s.level === 'systems' ? s.activeSystem : null)
  const selected = useStore((s) => s.selected)
  const index = useMemo(() => buildSearchIndex(data), [data])
  const { hits, corrected } = useMemo(() => searchParts(index, query, active), [index, query, active])
  // Typing stays quick on a long list: rows past the first screen may arrive a moment later.
  const rest = useDeferredValue(hits)
  const shown = rest === hits ? hits : hits.slice(0, 12)
  return <>
    <h2 className="side-title" role="status">{t('searchResults')} <span className="count">{hits.length}</span></h2>
    {corrected && hits.length > 0 && <p className="side-note">{t('showingFor')} <b><bdi>{corrected}</bdi></b></p>}
    {!hits.length && <div className="side-empty"><strong>{t('noMatches')}</strong><p>{t('noMatchesHint')}</p></div>}
    <ul className="list search-results">{shown.map(({ part, system }) =>
      <li key={part.id}><button className="list-item" aria-current={selected === part.id}
        style={{ '--c': system?.color ?? data.systemsById.get(part.system)?.color } as CSSProperties}
        onClick={() => { useStore.getState().locate(part.id, system?.id ?? null); onPick() }}>
        <Thumb part={part} />
        <span className="row-text"><bdi><Marked text={L(part.name)} query={query} /></bdi>
          <small>{system ? L(system.name) : t('exterior')}</small></span>
      </button></li>)}</ul>
  </>
}

/** Scrolls the list just enough to show an item (the list only, never the page). */
function reveal(el: HTMLElement) {
  const { focus, restored, selected } = useStore.getState()
  if (focus.partId === selected && restored?.nonce === focus.nonce) return
  const box = el.closest<HTMLElement>('.side-scroll')
  if (!box) return
  const item = el.getBoundingClientRect()
  const view = box.getBoundingClientRect()
  const behavior = prefersReducedMotion() ? 'instant' : 'smooth'
  if (item.top < view.top + 8) box.scrollBy({ top: item.top - view.top - 48, behavior })
  else if (item.bottom > view.bottom - 8) box.scrollBy({ top: item.bottom - view.bottom + 48, behavior })
}

function PartButton({ id, label, onPick }: { id: string; label: string; onPick: () => void }) {
  const selected = useStore((s) => s.selected === id)
  const select = useStore((s) => s.select)
  const setHovered = useStore((s) => s.setHovered)
  const ref = useRef<HTMLButtonElement>(null)
  // A part chosen on the aircraft, or with Previous / Next, is brought into view in the list.
  useEffect(() => {
    if (selected && ref.current) reveal(ref.current)
  }, [selected])
  return (
    <li>
      <button
        ref={ref}
        className="list-item"
        aria-current={selected}
        onClick={() => {
          select(id, { focus: true })
          onPick()
        }}
        onPointerEnter={(e) => e.pointerType === 'mouse' && setHovered({ partId: id })}
        onPointerLeave={() => setHovered(null)}
      >
        <bdi>{label}</bdi>
      </button>
    </li>
  )
}

/** Parts in groups that open and close, with chips to show one group only. */
function GroupedParts({ data, onPick, groupsKey, title, showSwatch }: { data: AircraftData; onPick: () => void; groupsKey: string; title: string; showSwatch: boolean }) {
  const t = useT(), L = useL()
  const level = useStore((s) => s.level)
  const active = useStore((s) => s.activeSystem)
  const selected = useStore((s) => s.selected)
  const groups = useMemo(() => partGroups(data, level, active), [data, level, active])
  const total = groups.reduce((n, g) => n + g.ids.length, 0)
  const nameOf = (g: { id: string; name: Part['name'] | null }) => g.name ? L(g.name) : t(g.id === 'overview' ? 'overview' : g.id === 'shared' ? 'sharedParts' : 'otherParts')
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [only, setOnly] = useState<string | null>(null)
  useEffect(() => { setClosed(new Set()); setOnly(null) }, [groupsKey])
  // A part chosen on the aircraft is always shown in the list, whatever was closed or filtered out.
  const selectedGroup = selected ? groups.find((g) => g.ids.includes(selected))?.id : undefined
  useEffect(() => {
    if (!selectedGroup) return
    setClosed((prev) => (prev.has(selectedGroup) ? new Set([...prev].filter((id) => id !== selectedGroup)) : prev))
    setOnly((prev) => (prev && prev !== selectedGroup ? null : prev))
  }, [selectedGroup, selected])
  const shown = only ? groups.filter((g) => g.id === only) : groups
  const allClosed = shown.every((g) => closed.has(g.id))
  const toggle = (id: string) => setClosed((prev) => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })
  return <>
    <div className="side-title parts-title"><h2>{title}</h2> <span className="count">{total}</span>
      {groups.length > 1 && !only && <button className="icon-btn slim" aria-label={t(allClosed ? 'expandAll' : 'collapseAll')} title={t(allClosed ? 'expandAll' : 'collapseAll')}
        onClick={() => setClosed(allClosed ? new Set() : new Set(groups.map((g) => g.id)))}><Icon name={allClosed ? 'expandAll' : 'collapseAll'} size={16} /></button>}
    </div>
    {groups.length > 1 && total > 12 && <div className="group-chips" role="group" aria-label={t('filterList')}>
      <button className="chip" aria-pressed={!only} onClick={() => setOnly(null)}>{t('showAll')}</button>
      {groups.map((g) => <button key={g.id} className="chip" aria-pressed={only === g.id} style={{ '--c': g.color ?? 'var(--muted)' } as CSSProperties}
        onClick={() => { setOnly(only === g.id ? null : g.id); setClosed((prev) => new Set([...prev].filter((id) => id !== g.id))) }}>
        <span className="swatch" />{nameOf(g)}</button>)}
    </div>}
    {total === 0 && <p className="side-empty">{t('noMatches')}</p>}
    {shown.map((g) => {
      const open = !closed.has(g.id)
      return <section key={g.id} className="group" style={{ '--c': g.color ?? 'var(--accent)' } as CSSProperties}>
        <h3>
          <button className="group-title" aria-expanded={open} onClick={() => toggle(g.id)}>
            {showSwatch && <span className="swatch" />}
            <bdi>{nameOf(g)}</bdi>
            <span className="count">{g.ids.length}</span>
            <Icon name="chevronDown" size={15} className="chev" />
          </button>
        </h3>
        {open && <ul className="list">
          {g.ids.map((id) => <PartButton key={id} id={id} label={L(data.partsById.get(id)?.name)} onPick={onPick} />)}
        </ul>}
      </section>
    })}
  </>
}

function ExteriorList({ data, onPick }: { data: AircraftData; onPick: () => void }) {
  const t = useT()
  return <GroupedParts data={data} onPick={onPick} groupsKey={data.aircraft.id} title={t('parts')} showSwatch />
}

function SystemsList({ data, onPick }: { data: AircraftData; onPick: () => void }) {
  const t = useT()
  const L = useL()
  const active = useStore((s) => s.activeSystem)
  const setActive = useStore((s) => s.setActiveSystem)
  const systems = internalSystems(data)
  const current = systems.find((s) => s.id === active)
  // With a system open, the others fold into one row, so its parts start near the top.
  const [choosing, setChoosing] = useState(!current)
  useEffect(() => setChoosing(false), [active])
  const open = choosing || !current
  return (
    <>
      <h2 className="side-title">{t('chooseSystem')}</h2>
      {current && <button className="list-item system-item system-current" aria-expanded={open} aria-controls="system-list" aria-pressed="true"
        style={{ '--c': current.color } as CSSProperties} onClick={() => setChoosing(!open)}>
        <span className="swatch lg" /><bdi>{L(current.name)}</bdi><Icon name="chevronDown" size={16} className="chev" />
      </button>}
      {open && <ul className="list systems" id="system-list">
        {systems.filter((s) => s !== current).map((s) => (
          <li key={s.id} style={{ '--c': s.color } as CSSProperties}>
            <button className="list-item system-item" aria-pressed="false" onClick={() => setActive(s.id)}>
              <span className="swatch lg" />
              <bdi>{L(s.name)}</bdi>
            </button>
          </li>
        ))}
      </ul>}
      {current?.applicability && <p className="layer-applicability">{L(current.applicability)}</p>}
      {current && <GroupedParts data={data} onPick={onPick} groupsKey={data.aircraft.id + '/' + current.id} title={t('components')} showSwatch />}
    </>
  )
}
