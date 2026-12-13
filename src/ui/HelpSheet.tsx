import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '../i18n/useT'
import type { StringKey } from '../i18n/strings'
import { useRoute } from '../router'
import { deviceIsTouch, useStore } from '../store'
import { Icon } from './icons'
import { shortcutKey } from './keys'
import { useUi } from './uiStore'

type Row = [keys: ReactNode, action: StringKey]
const K = ({ children }: { children: ReactNode }) => <kbd>{children}</kbd>

/** One page with every gesture and key. Opened with ? or from the toolbar. */
export function HelpSheet() {
  const open = useUi((s) => s.help)
  return open ? <Sheet /> : null
}

function Sheet() {
  const t = useT()
  const rtl = useStore((s) => s.lang === 'ar')
  const fleet = useRoute().name === 'fleet'
  const dialog = useRef<HTMLDialogElement>(null)
  const close = () => useUi.setState({ help: false })
  useEffect(() => {
    const d = dialog.current!
    const before = document.activeElement as HTMLElement | null
    d.showModal()
    return () => {
      d.close()
      before?.focus?.({ preventScroll: true })
    }
  }, [])
  const arrows = <span dir="ltr"><K>←</K> <K>→</K></span>
  const view: Row[] = deviceIsTouch
    ? [[t('gDrag'), 'actRotate'], [t('gPinch'), 'actZoom'], [t('gTwo'), 'actPan'], [t('gTap'), 'actPick']]
    : [[t('gDrag'), 'actRotate'], [t('gWheel'), 'actZoom'], [t('gRight'), 'actPan'], [t('gClick'), 'actPick'], [<K>R</K>, 'kReset'], [<K>H</K>, 'kDots']]
  const parts: Row[] = [[<K>/</K>, 'kSearch'], [<><K>↑</K> <K>↓</K></>, 'kList'], [arrows, 'kNextPart'], [<K>Esc</K>, 'kBack']]
  const pictures: Row[] = deviceIsTouch
    ? [[t('gPinch'), 'kZoom'], [t('gDrag'), 'kPan'], [t('gDouble'), 'kZoom']]
    : [[<>{t('gWheel')} · <K>+</K> <K>−</K></>, 'kZoom'], [<><K>0</K></>, 'kFit'], [<>{t('gDrag')} · {t('arrowKeys')}</>, 'kPan'], [<span dir="ltr"><K>PgUp</K> <K>PgDn</K></span>, 'kNextPicture'], [<K>L</K>, 'kLabels']]
  const general: Row[] = [[<K>?</K>, 'kHelp'], [<K>F</K>, 'kFull'], [<K>M</K>, 'kSound']]
  const onFleet: Row[] = [[arrows, 'kBrowse'], [<K>Enter</K>, 'kExplore'], [<K>C</K>, 'kCompare'], [<K>Esc</K>, 'kBack']]
  const sections: [StringKey, Row[]][] = fleet
    ? [['helpFleet', onFleet], ...(deviceIsTouch ? [] : [['helpGeneral', general] as [StringKey, Row[]]])]
    : [['help3d', view], ...(deviceIsTouch ? [] : [['helpParts', parts] as [StringKey, Row[]]]), ['helpPictures', pictures], ...(deviceIsTouch ? [] : [['helpGeneral', general] as [StringKey, Row[]]])]
  return <dialog ref={dialog} className="help-sheet" aria-labelledby="help-title" dir={rtl ? 'rtl' : 'ltr'}
    onCancel={(e) => { e.preventDefault(); close() }}
    onKeyDown={(e) => { if (shortcutKey(e) === '?') { e.preventDefault(); close() } e.stopPropagation() }}
    onClick={(e) => { if (e.target === e.currentTarget) close() }}>
    <div className="help-inner">
      <header><h2 id="help-title">{t(deviceIsTouch ? 'help' : 'helpTitle')}</h2>
        <button className="icon-btn" autoFocus aria-label={t('close')} onClick={close}><Icon name="close" /></button></header>
      <div className="help-grid">{sections.map(([title, rows]) => <section key={title}>
        <h3>{t(title)}</h3>
        <dl>{rows.map(([keys, action], i) => <div key={i}><dt>{keys}</dt><dd>{t(action)}</dd></div>)}</dl>
      </section>)}</div>
    </div>
  </dialog>
}
