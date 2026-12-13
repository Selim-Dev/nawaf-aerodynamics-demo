import type { AircraftData } from '../data/aircraft'
import { useL, useT } from '../i18n/useT'
import { useStore } from '../store'
import { Icon } from './icons'

/** Leaves the part but stays in its view, and shows that whole view again. */
function showWholeView() {
  useStore.getState().select(null)
  useStore.setState((s) => ({ focus: { partId: null, nonce: s.focus.nonce + 1 } }))
}

/** Where the learner is: aircraft, then system, then part. Each earlier step is a way back. */
export function Breadcrumb({ data, className = '' }: { data: AircraftData; className?: string }) {
  const t = useT(), L = useL()
  const level = useStore((s) => s.level)
  const activeSystem = useStore((s) => s.activeSystem)
  const selected = useStore((s) => s.selected)
  const part = selected ? data.partsById.get(selected) : undefined
  const system = level === 'systems' ? data.systemsById.get(activeSystem ?? '') : undefined
  const place = level === 'systems' ? L(system?.name) : part ? t('exterior') : ''
  if (!place) return null
  return <nav className={'crumbs ' + className} aria-label={t('breadcrumb')}>
    <ol>
      <li><button onClick={() => useStore.getState().station('exterior')}><bdi dir="ltr">{data.aircraft.designation ?? L(data.aircraft.name)}</bdi></button></li>
      <li><Icon name="chevronRight" size={13} className="flip-rtl" />
        {part ? <button onClick={showWholeView}><bdi>{place}</bdi></button> : <span aria-current="location"><bdi>{place}</bdi></span>}</li>
      {part && <li className="crumb-part"><Icon name="chevronRight" size={13} className="flip-rtl" /><span aria-current="location" title={L(part.name)}><bdi>{L(part.name)}</bdi></span></li>}
    </ol>
  </nav>
}
