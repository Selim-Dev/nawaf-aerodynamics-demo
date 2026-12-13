import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { drawnPartIds, peekAircraftData } from '../data/aircraft'
import type { Media, V3 } from '../data/schema'
import { useL, useT } from '../i18n/useT'
import { useStore } from '../store'
import { useUi } from './uiStore'
import { Icon } from './icons'
import { shortcutKey } from './keys'

export const figureAssetUrl = (path: string) => /^https?:/.test(path) ? path : import.meta.env.BASE_URL + path

function FigureImage({ media, full = false, statusHost }: { media: Media; full?: boolean; statusHost?: HTMLDivElement | null }) {
  const L = useL(), t = useT()
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [previewReady, setPreviewReady] = useState(false)
  // A missing thumbnail should not block a lesson when the original still loads.
  const [previewFailed, setPreviewFailed] = useState(false)
  const thumbnail = !previewFailed && media.preview !== media.src && media.preview
  const preview = full && thumbnail
  const retry = () => {
    statusHost?.querySelector<HTMLElement>('.plate-scroll')?.focus({ preventScroll: true })
    setPreviewFailed(false)
    setState('loading')
  }
  const loaded = (image: HTMLImageElement) => {
    if (!preview) setState('ready')
    else image.decode().then(() => setState('ready'), () => setState('failed'))
  }
  const status = state === 'ready' ? null : full ? <div className="reader-image-status" role="status" dir="auto">
    {state === 'failed' ? <>{t('fullFigureFailed')} <button className="chip" onClick={retry}>{t('retryFigure')}</button></>
      : t(previewReady ? 'loadingOriginal' : 'loadingFigure')}
  </div> : state === 'failed' ? <span className="figure-error" role="status">
    {t('figureFailed')} <button className="chip" onClick={retry}>{t('retryFigure')}</button>
  </span> : <span className="figure-loading" role="status">{t('loadingFigure')}</span>
  return <>{state !== 'failed' && <img width={media.width} height={media.height} src={figureAssetUrl((!full && thumbnail) || media.src)}
    loading={full ? 'eager' : 'lazy'} decoding="async" alt={L(media.caption)} aria-busy={state === 'loading'}
    onLoad={(event) => loaded(event.currentTarget)} onError={() => !full && thumbnail ? setPreviewFailed(true) : setState('failed')} draggable={false} />}
    {preview && state !== 'ready' && <img className="reader-preview" src={figureAssetUrl(preview)} alt="" aria-hidden="true"
      data-ready={previewReady} decoding="async" draggable={false} onLoad={() => setPreviewReady(true)} onError={() => setPreviewFailed(true)} />}
    {full ? statusHost && status && createPortal(status, statusHost) : status}</>
}

function pageLabel(media: Media) {
  const source = media.source
  return source?.url && !source.pageFile && !/\.pdf$/i.test(new URL(source.url).pathname) ? 'printedPage' : 'pdfPage'
}

function sourceLinkText(media: Media, t: ReturnType<typeof useT>) {
  if (!media.source?.page) return t('originalPhotograph')
  return pageLabel(media) === 'printedPage' ? t('openDocument') : t('openSource') + ' ' + media.source.page
}

function originalPage(media: Media) {
  const source = media.source
  if (source?.pageFile) return figureAssetUrl(source.pageFile)
  if (source?.url && source.page) {
    const link = new URL(source.url)
    if (/\.pdf$/i.test(link.pathname)) {
      const fragment = new URLSearchParams(link.hash.slice(1))
      fragment.set('page', String(source.page))
      link.hash = fragment.toString()
      return link.href
    }
  }
  return source?.url
}

function Source({ media, showLink = true }: { media: Media; showLink?: boolean }) {
  const s = media.source, L = useL(), t = useT()
  if (!s) return null
  const href = showLink ? originalPage(media) : undefined
  return <div className="figure-source">
    <strong>{L(s.applicability)}</strong>
    {media.modelLocation && 'referenceNeeded' in media.modelLocation &&
      <span>{L(media.modelLocation.referenceNeeded)}</span>}
    {s.evidence && <span>{t(s.evidence)}</span>}
    {media.view?.instance && <span>{t('viewInstance')}: {L(media.view.instance)}</span>}
    {media.view?.landmark && <span>{t('viewLandmark')}: {L(media.view.landmark)}</span>}
    {media.view?.direction && <span>{t('viewDirection')}: {L(media.view.direction)}</span>}
    <span><bdi>{s.manual} · {s.revision}</bdi></span>
    <span>{s.page && <>{t(pageLabel(media))} <bdi>{s.page}</bdi> · </>}<bdi>{s.figure}</bdi></span>
    {media.width && media.height && <span>{media.enlargedFrom ? <>{t('enlargedFrom')} <bdi>{media.enlargedFrom[0]} × {media.enlargedFrom[1]} px</bdi></> : media.embeddedArtwork ? t('mixedPlate') : media.src.endsWith('.svg') ? t('scalablePlate') : <>{t('nativeImage')} <bdi>{media.width} × {media.height} px</bdi></>}</span>}
    {media.resolutionNote && <span>{L(media.resolutionNote)}</span>}
    <small dir="auto">{s.credit}{s.license && <> · <a href={s.license.url} target="_blank" rel="noreferrer">{s.license.label}</a></>}</small>
    {href && <a href={href}
      target="_blank" rel="noreferrer">{sourceLinkText(media, t)}<Icon name="external" size={13} /></a>}
  </div>
}

function calloutIndex(target: EventTarget | null) {
  const button = target instanceof Element ? target.closest<HTMLButtonElement>('button[data-callout]') : null
  return button ? Number(button.dataset.callout) : null
}

/** How busy each small cell of a picture is: 0 on plain paper or metal, up to 1 on lettering and fine lines. */
interface BusyMap { width: number; height: number; sums: Uint32Array }
const busyMaps = new Map<string, Promise<BusyMap | null>>()
function busyMap(media: Media) {
  const src = figureAssetUrl(media.preview || media.src)
  const known = busyMaps.get(src)
  if (known) {
    busyMaps.delete(src)
    busyMaps.set(src, known)
    return known
  }
  // The small preview is enough, and it is already loaded: it was on screen before the viewer opened.
  const made = new Promise<BusyMap | null>((resolve) => {
    const image = new Image()
    image.onerror = () => resolve(null)
    image.onload = () => {
      try {
        const scale = Math.min(1, 360 / Math.max(image.naturalWidth, image.naturalHeight))
        const width = Math.max(1, Math.round(image.naturalWidth * scale))
        const height = Math.max(1, Math.round(image.naturalHeight * scale))
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const pen = canvas.getContext('2d', { willReadFrequently: true })!
        pen.drawImage(image, 0, 0, width, height)
        const pixels = pen.getImageData(0, 0, width, height).data
        const light = (i: number) => 0.3 * pixels[i * 4] + 0.59 * pixels[i * 4 + 1] + 0.11 * pixels[i * 4 + 2]
        // A summed-area table gives the edge density under any proposed badge in four reads.
        const stride = width + 1
        const sums = new Uint32Array(stride * (height + 1))
        for (let y = 0; y < height; y++) {
          let rowSum = 0
          for (let x = 0; x < width; x++) {
            const i = y * width + x
            if (x + 1 < width && y + 1 < height) {
              const here = light(i)
              const gradient = Math.abs(here - light(i + 1)) + Math.abs(here - light(i + width))
              rowSum += Math.round(255 * Math.min(1, gradient / 160))
            }
            const above = y * stride + x + 1
            sums[above + stride] = sums[above] + rowSum
          }
        }
        resolve({ width, height, sums })
      } catch { resolve(null) } // A picture from another site cannot be read; the numbers are still placed.
    }
    image.src = src
  })
  // Retain at most 1.5 MiB of edge samples across a long aircraft-review session.
  if (busyMaps.size >= 3) busyMaps.delete(busyMaps.keys().next().value!)
  busyMaps.set(src, made)
  void made.then((map) => { if (!map && busyMaps.get(src) === made) busyMaps.delete(src) })
  return made
}

/** How much lettering or fine detail a number would cover, 0 to 1. */
function covered(map: BusyMap, x: number, y: number, width: number, height: number) {
  const sx = map.width / width, sy = map.height / height
  const left = Math.max(0, Math.floor((x - 13) * sx))
  const right = Math.min(map.width, Math.ceil((x + 13) * sx) + 1)
  const top = Math.max(0, Math.floor((y - 13) * sy))
  const bottom = Math.min(map.height, Math.ceil((y + 13) * sy) + 1)
  const stride = map.width + 1
  const total = map.sums[bottom * stride + right] - map.sums[top * stride + right]
    - map.sums[bottom * stride + left] + map.sums[top * stride + left]
  return total / (255 * (right - left) * (bottom - top))
}

/** Where the numbers sit: off every marked feature and off printed words, apart from each other, on the outer side where there is room. */
function placeCallouts(marks: NonNullable<Media['callouts']>, width: number, height: number, map: BusyMap | null) {
  const gap = 44
  const ends = marks.map((mark) => ({ x: width * mark.x / 100, y: height * mark.y / 100 }))
  const middle = { x: ends.reduce((n, e) => n + e.x, 0) / (ends.length || 1), y: ends.reduce((n, e) => n + e.y, 0) / (ends.length || 1) }
  const placed: { x: number; y: number; endX: number; endY: number; index: number }[] = []
  // A number may not cover a feature: its badge is 24 px, so its centre stays this far from every marked point.
  const clear = Math.min(34, Math.max(24, Math.min(width, height) * 0.07))
  ends.forEach((end, index) => {
    let best: { x: number; y: number; cost: number } | undefined
    const outward = Math.atan2(end.y - middle.y, end.x - middle.x)
    for (const radius of [clear, clear + 16, clear + 36, clear + 62, clear + 96, clear + 130]) {
      for (let step = 0; step < 16; step++) {
        const angle = step * Math.PI / 8
        const x = end.x + radius * Math.cos(angle), y = end.y + radius * Math.sin(angle)
        if (x < gap / 2 || y < gap / 2 || x > width - gap / 2 || y > height - gap / 2) continue
        if (placed.some((p) => Math.abs(p.x - x) < gap && Math.abs(p.y - y) < gap)) continue
        // Short leaders first, then pointing away from the other features, then not over or across another point.
        let cost = radius + (marks.length > 1 ? 10 * (1 - Math.cos(angle - outward)) : step === 14 ? 0 : 4)
        for (let i = 0; i < ends.length; i++) {
          if (i === index) continue
          const other = ends[i]
          if (Math.hypot(other.x - x, other.y - y) < clear - 4) cost += 70
          const along = Math.max(0, Math.min(1, ((other.x - end.x) * (x - end.x) + (other.y - end.y) * (y - end.y)) / (radius * radius)))
          if (Math.hypot(end.x + along * (x - end.x) - other.x, end.y + along * (y - end.y) - other.y) < 9) cost += 45
        }
        if (map) cost += 280 * covered(map, x, y, width, height)
        for (const p of placed) if (crosses(end.x, end.y, x, y, p.endX, p.endY, p.x, p.y)) cost += 40
        if (!best || cost < best.cost) best = { x, y, cost }
      }
      if (best && best.cost < radius + 14) break
    }
    // A very small picture can still show every feature through the full-size list beside it.
    if (best) placed.push({ x: best.x, y: best.y, endX: end.x, endY: end.y, index })
  })
  return placed
}

function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => (qx - px) * (ry - py) - (qy - py) * (rx - px)
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0
}

/** Fetches a full picture a moment early, once, unless the reader is saving data. */
const warmed = new Set<string>()
function warmFigure(media: Media | undefined) {
  const network = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
  if (!media || media.type !== 'image' || warmed.has(media.src) || network?.saveData || ['slow-2g', '2g'].includes(network?.effectiveType ?? '')) return
  warmed.add(media.src)
  const image = new Image()
  image.decoding = 'async'
  image.onerror = () => warmed.delete(media.src)
  image.src = figureAssetUrl(media.src)
}

/** Zoom and place of pictures looked at since the viewer was opened, so stepping away and back keeps them. */
const places = new Map<string, { zoom: number; center: { x: number; y: number } }>()

/** A wheel with notches (a mouse) rather than a trackpad, which sends small steps and pans. */
function isMouseWheel(event: WheelEvent) {
  const notch = (event as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY ?? 0
  return event.deltaMode === 1 || (event.deltaX === 0 && Math.abs(notch) >= 120 && notch % 120 === 0 && notch !== -3 * event.deltaY)
}

/** Keep numbered targets apart at the current magnification. Their leaders
 * always end on the physical point in the original, unmirrored source. */
function FigurePins({ media, marks, active, locate }: { media: Media; active: number | null; marks: NonNullable<Media['callouts']>; locate: (id: string, system?: string, seatPoint?: V3, callout?: number, origin?: 'pin' | 'legend') => void }) {
  const layer = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [map, setMap] = useState<BusyMap | null>(null)
  const L = useL(), t = useT()
  useLayoutEffect(() => {
    const el = layer.current!
    const resize = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    let live = true
    setMap(null)
    void busyMap(media).then((found) => { if (live) setMap(found) })
    return () => { live = false }
  }, [media])
  const { width, height } = size
  const restoredPin = useRef(false)
  useLayoutEffect(() => {
    const callout = useUi.getState().figure?.returnCallout
    if (restoredPin.current || !width || !height || callout?.origin !== 'pin') return
    const pin = layer.current?.querySelector<HTMLButtonElement>(`button[data-callout="${callout.index}"]`)
    if (!pin?.getClientRects().length) return
    restoredPin.current = true
    // The figure can finish decoding after the dialog restores its legend.
    // Return to the pin once placed, unless the reader has already tabbed on.
    const entry = layer.current?.closest('dialog')?.querySelector(`.legend-locate[data-callout="${callout.index}"]`)
    if (document.activeElement === entry) pin.focus({ preventScroll: true })
  }, [width, height])
  const placed = useMemo(() => placeCallouts(marks, width, height, map), [marks, width, height, map])
  return <div className="figure-pins" ref={layer}>
    <svg aria-hidden="true" width="100%" height="100%">{placed.map(({ x, y, endX, endY, index }) =>
      <g key={index} data-active={active === index}><line x1={x} y1={y} x2={endX} y2={endY} stroke="white" strokeWidth="3.5" />
        <line x1={x} y1={y} x2={endX} y2={endY} stroke="#193652" strokeWidth="1.5" />
        <circle cx={endX} cy={endY} r="2.3" fill="#193652" stroke="white" /></g>)}</svg>
    {placed.map(({ index, x, y }) => {
      const c = marks[index]
      return <button key={index} data-callout={index} data-active={active === index} className="figure-pin" style={{ left: x, top: y }} title={L(c.label)}
        aria-label={String(index + 1) + ' · ' + L(c.label) + ' · ' + t('locateFigure')}
        onClick={() => locate(c.partId, c.system, c.seatPoint, index, 'pin')}><span>{index + 1}</span></button>
    })}
  </div>
}

interface FigureSequence {
  index: number
  items: Media[]
  choose: (index: number) => void
}

function FigureChoice({ index, items, choose, compact = false }: FigureSequence & { compact?: boolean }) {
  const L = useL(), t = useT()
  const labels = items.map((item) => L(item.title) || L(item.caption).split(/(?<=[.!?؟])\s/u)[0])
  const seen = new Set<string>(), repeated = new Set<string>()
  for (const label of labels) {
    if (seen.has(label)) repeated.add(label)
    seen.add(label)
  }
  return <label className={'gallery-jump' + (compact ? ' gallery-page-count' : '')} title={t('chooseView')}>
    {compact ? <bdi aria-hidden="true">{index + 1} / {items.length}</bdi> : <span aria-hidden="true">{L(items[index].title) || t('referenceViews')}</span>}
    <Icon name="chevronDown" size={compact ? 11 : 14} />
    <select aria-label={t('chooseView')} value={index} onChange={(event) => choose(Number(event.currentTarget.value))}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || (event.key !== 'Home' && event.key !== 'End')) return
        event.preventDefault()
        choose(event.key === 'Home' ? 0 : items.length - 1)
      }}>
      {items.map((item, i) => {
        const page = item.source?.page ? t(pageLabel(item)) + ' ' + item.source.page : ''
        const detail = repeated.has(labels[i]) ? item.source?.figure : ''
        return <option key={item.src} value={i}>{[i + 1, page, detail, labels[i]].filter(Boolean).join(' · ')}</option>
      })}
    </select>
  </label>
}

function FigureStepper({ index, items, choose, jump = false }: FigureSequence & { jump?: boolean }) {
  const t = useT()
  return <div className="gallery-stepper" role="group" aria-label={t('chooseView')}>
    <button aria-label={t('previousFigure')} title={t('previousFigure')} disabled={index === 0} onClick={() => choose(index - 1)}><Icon name="chevronLeft" size={16}/></button>
    {jump && <FigureChoice index={index} items={items} choose={choose} compact />}
    <bdi className={jump ? 'visually-hidden' : undefined} aria-live="polite" aria-atomic="true">{index + 1} / {items.length}</bdi>
    <button aria-label={t('nextFigure')} title={t('nextFigure')} disabled={index === items.length - 1} onClick={() => choose(index + 1)}><Icon name="chevronRight" size={16}/></button>
  </div>
}

export function FigureGallery({ items, partId, title }: { items: Media[]; partId: string; title: string }) {
  const active = useUi((s) => s.mediaSource)
  const t = useT(), L = useL()
  const rail = useRef<HTMLDivElement>(null)
  const index = Math.max(0, items.findIndex((m) => m.src === active))
  useLayoutEffect(() => {
    const strip = rail.current
    const thumb = strip?.children[index]
    if (!strip || !thumb) return
    const view = strip.getBoundingClientRect(), item = thumb.getBoundingClientRect()
    if (item.left < view.left) strip.scrollBy({ left: item.left - view.left - 2 })
    else if (item.right > view.right) strip.scrollBy({ left: item.right - view.right + 2 })
  }, [items, index])
  if (items.length < 2 || items.some((m) => m.type !== 'image'))
    return items.map((m) => <MediaView key={m.src} media={m} partId={partId} title={title} />)
  const choose = (next: number) => {
    const src = items[next].src
    const place = places.get(src)
    useUi.setState((s) => ({
      mediaSource: src,
      figure: s.figure ? { src, zoom: place?.zoom ?? 1, left: 0, top: 0, center: place && { ...place.center }, hideLabels: s.figure.hideLabels, returnToHeader: s.figure.returnToHeader } : null,
    }))
  }
  const sequence = { index, items, choose }
  return <section className="figure-gallery" aria-label={t('referenceViews')}>
    <div className="gallery-heading">
      <FigureChoice {...sequence} />
      <FigureStepper {...sequence} />
    </div>
    <div ref={rail} className="gallery-rail" role="group" aria-label={t('chooseView')} onKeyDown={(event) => {
      const forward = document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
      let next = index
      if (event.key === 'Home') next = 0
      else if (event.key === 'End') next = items.length - 1
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') next = Math.max(0, Math.min(items.length - 1, index + (event.key === forward ? 1 : -1)))
      else return
      event.preventDefault()
      choose(next)
      const thumb = rail.current?.children[next] as HTMLButtonElement | undefined
      thumb?.focus({ preventScroll: true })
    }}>
      {items.map((m, i) => <button key={m.src} type="button" aria-pressed={index === i} tabIndex={index === i ? 0 : -1}
        aria-label={String(i + 1) + ' · ' + L(m.title ?? m.caption)} title={L(m.title ?? m.caption)}
        onClick={() => choose(i)}>
        <img src={figureAssetUrl(m.preview || m.src)} decoding="async" loading="lazy" alt="" />
      </button>)}
    </div>
    <MediaView media={items[index]} partId={partId} title={title} sequence={sequence} />
  </section>
}

export function MediaView({ media, partId, title, sequence }: { media: Media; partId: string; title: string; sequence?: FigureSequence }) {
  const L = useL(), t = useT()
  const open = useUi((s) => s.figure?.src === media.src)
  const trigger = useRef<HTMLButtonElement>(null)
  const intent = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(intent.current), [])
  return <figure className="media">
    {media.type === 'image' && <>
      <div className="figure-preview" style={{ aspectRatio: (media.width ?? 16) / (media.height ?? 9) }}>
        <FigureImage key={media.src} media={media} />
        <button className="figure-open" ref={trigger} aria-haspopup="dialog" aria-label={t('openFigure') + ' · ' + L(media.title ?? media.caption)}
          onPointerDown={() => warmFigure(media)} onPointerEnter={(e) => { if (e.pointerType === 'mouse') intent.current = window.setTimeout(() => warmFigure(media), 160) }}
          onPointerLeave={() => window.clearTimeout(intent.current)}
          onClick={() => useUi.setState({ figure: { src: media.src, zoom: 1, left: 0, top: 0 } })}>
          <Icon name="zoom" size={17} />{t('openFigure')}
        </button>
      </div>
      {open && createPortal(<FigureDialog media={media} partId={partId} title={title} sequence={sequence} returnFocus={(toHeader) => {
        const full = trigger.current
        const header = full?.closest('.panel')?.querySelector<HTMLButtonElement>('.panel-figure-shortcut')
        const button = toHeader && header ? header : full?.getClientRects().length ? full : header
        button?.focus({ preventScroll: true })
      }} />, document.body)}
    </>}
    {media.type === 'video' && <video src={figureAssetUrl(media.src)} poster={media.poster} controls playsInline preload="none" />}
    {media.type === 'youtube' && <iframe src={'https://www.youtube-nocookie.com/embed/' + media.src} title={L(media.caption) || title} loading="lazy" allowFullScreen />}
    <figcaption>{L(media.caption)}<Source media={media} /></figcaption>
  </figure>
}

function FigureDialog({ media, title, partId, sequence, returnFocus }: { media: Media; title: string; partId: string; sequence?: FigureSequence; returnFocus: (toHeader: boolean) => void }) {
  const L = useL(), t = useT(), heading = useId()
  const location = media.modelLocation
  const sourcePage = originalPage(media)
  const hasLocationGap = !!location && 'referenceNeeded' in location
  const target = location && 'partId' in location ? location : undefined
  const dialog = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [plateFrame, setPlateFrame] = useState<HTMLDivElement | null>(null)
  const plate = useRef<HTMLDivElement>(null)
  const legend = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const drag = useRef({ x: 0, y: 0, moved: false })
  const magnification = useUi((s) => s.figure?.zoom ?? 1)
  const hideLabels = useUi((s) => !!s.figure?.hideLabels)
  const inspected = useUi((s) => s.figure?.inspectedCallout)
  const inspectedMark = inspected === undefined ? undefined : media.callouts?.[inspected]
  const locateLabel = inspectedMark
    ? t('locateFigureShort') + ' · ' + ((inspected ?? 0) + 1) + ' · ' + L(inspectedMark.label)
    : t(hasLocationGap ? 'showSelectedPart' : 'locateFigure')
  const sourceWidth = media.enlargedFrom?.[0] ?? media.width
  const raster = !!sourceWidth && !!media.height && !media.src.endsWith('.svg') && !media.embeddedArtwork
  const [nativeZoom, setNativeZoom] = useState(1)
  const maximumZoom = Math.max(6, nativeZoom)
  const [hoveredCallout, setHoveredCallout] = useState<number | null>(null)
  const [focusedCallout, setFocusedCallout] = useState<number | null>(null)
  const activeCallout = hoveredCallout ?? focusedCallout ?? inspected ?? null
  const pending = useRef<{ x: number; y: number; clientX: number; clientY: number; previousWidth: number; expectedWidth: number } | null>(null)
  // Fractional source coordinates survive both orientation changes and a trip to the model.
  const center = useRef({ x: 0.5, y: 0.5 })
  const layout = useRef({ width: 0, height: 0, plateWidth: 0, plateHeight: 0, left: 0, top: 0 })
  const rememberLayout = useCallback((restoreCenter: boolean) => {
    const view = scroll.current!, box = plate.current!.getBoundingClientRect()
    const width = view.clientWidth, height = view.clientHeight
    if (!width || !height || !box.width || !box.height) return
    if (media.width && media.height) {
      const fittedWidth = Math.min(width, height * media.width / media.height)
      setNativeZoom((sourceWidth ?? media.width) / fittedWidth)
    } else setNativeZoom(1)
    if (restoreCenter) view.scrollTo(center.current.x * box.width - width / 2, center.current.y * box.height - height / 2)
    else center.current = {
      x: box.width > width ? (view.scrollLeft + width / 2) / box.width : 0.5,
      y: box.height > height ? (view.scrollTop + height / 2) / box.height : 0.5,
    }
    layout.current = { width, height, plateWidth: box.width, plateHeight: box.height, left: view.scrollLeft, top: view.scrollTop }
  }, [media.width, media.height, sourceWidth])
  const rememberPan = () => {
    const view = scroll.current!, last = layout.current
    // A resize can clamp scroll offsets before its observer runs. Only a pan
    // within the same layout should replace the pilot's chosen source point.
    const box = plate.current!.getBoundingClientRect()
    if (!last.plateWidth || !last.plateHeight || view.clientWidth !== last.width || view.clientHeight !== last.height ||
        box.width !== last.plateWidth || box.height !== last.plateHeight) return
    if (view.scrollLeft !== last.left) center.current.x = (view.scrollLeft + last.width / 2) / last.plateWidth
    if (view.scrollTop !== last.top) center.current.y = (view.scrollTop + last.height / 2) / last.plateHeight
    last.left = view.scrollLeft
    last.top = view.scrollTop
  }
  useLayoutEffect(() => {
    const d = dialog.current!
    d.showModal()
    // The picture takes the keys (zoom, move, next), not the link to the PDF that comes first in the header.
    scroll.current?.focus({ preventScroll: true })
    return () => { d.close() }
  }, [])
  useLayoutEffect(() => {
    const initial = useUi.getState().figure
    const saved = initial?.src === media.src ? initial : null
    if (saved?.center) center.current = { ...saved.center }
    else scroll.current?.scrollTo(saved?.left ?? 0, saved?.top ?? 0)
    rememberLayout(!!saved?.center)
    legend.current?.scrollTo(0, saved?.legendTop ?? 0)
    setHoveredCallout(null)
    setFocusedCallout(null)
    pointers.current.clear()
    pending.current = null
    const callout = saved?.returnCallout
    if (!callout) return
    const entry = legend.current?.querySelector<HTMLButtonElement>(`.legend-locate[data-callout="${callout.index}"]`)
    entry?.focus({ preventScroll: true })

  }, [media.src, rememberLayout])
  const applyZoomAnchor = useCallback(() => {
    const anchor = pending.current, el = plate.current, view = scroll.current
    if (!anchor || !el || !view) return
    const box = el.getBoundingClientRect()
    // A browser can resolve container units after React's layout effect.
    // Keep the source point until the drawing has actually changed size.
    if (Math.abs(box.width - anchor.previousWidth) < 0.01 && Math.abs(box.width - anchor.expectedWidth) > 0.02) return
    view.scrollBy(box.left + anchor.x * box.width - anchor.clientX, box.top + anchor.y * box.height - anchor.clientY)
    pending.current = null
    rememberLayout(false)
  }, [rememberLayout])
  useLayoutEffect(() => {
    const view = scroll.current!, artwork = plate.current!
    const observer = new ResizeObserver(() => {
      if (pending.current) { applyZoomAnchor(); return }
      const box = artwork.getBoundingClientRect(), last = layout.current
      if (view.clientWidth !== last.width || view.clientHeight !== last.height ||
          box.width !== last.plateWidth || box.height !== last.plateHeight) rememberLayout(true)
    })
    observer.observe(view)
    observer.observe(artwork)
    return () => observer.disconnect()
  }, [applyZoomAnchor, rememberLayout])
  useLayoutEffect(applyZoomAnchor, [magnification, applyZoomAnchor])
  const zoom = useCallback((value: number, cx?: number, cy?: number, previousX?: number, previousY?: number) => {
    const figure = useUi.getState().figure
    const next = Math.max(1, Math.min(maximumZoom, value))
    if (!figure) return
    const el = plate.current!, box = el.getBoundingClientRect(), viewport = scroll.current!.getBoundingClientRect()
    const clientX = cx ?? viewport.left + viewport.width / 2, clientY = cy ?? viewport.top + viewport.height / 2
    const anchorX = previousX ?? clientX, anchorY = previousY ?? clientY
    if (next === figure.zoom) {
      scroll.current?.scrollBy(anchorX - clientX, anchorY - clientY)
      return
    }
    pending.current = { x: (anchorX - box.left) / box.width, y: (anchorY - box.top) / box.height, clientX, clientY,
      previousWidth: box.width, expectedWidth: box.width * next / figure.zoom }
    useUi.setState({ figure: { ...figure, zoom: next, inspectedCallout: next === 1 ? undefined : figure.inspectedCallout } })
  }, [maximumZoom])
  const magnifyMark = (index: number) => {
    const mark = media.callouts?.[index], view = scroll.current, artwork = plate.current
    if (!mark || !view || !artwork) return
    const box = artwork.getBoundingClientRect(), viewport = view.getBoundingClientRect()
    useUi.setState((s) => ({ figure: s.figure && { ...s.figure, inspectedCallout: index, hideLabels: false } }))
    zoom(Math.max(magnification, 2.5, nativeZoom),
      viewport.left + view.clientWidth / 2, viewport.top + view.clientHeight / 2,
      box.left + box.width * mark.x / 100, box.top + box.height * mark.y / 100)
  }
  useEffect(() => {
    const view = scroll.current!
    // A mouse wheel zooms at the pointer. A trackpad pans a zoomed picture and pinches to zoom;
    // on a fitted picture there is nothing to pan, so scrolling zooms in. One gesture keeps one meaning.
    let mode: 'zoom' | 'pan' = 'zoom', until = 0
    const onWheel = (event: WheelEvent) => {
      const now = performance.now()
      if (now > until) mode = event.ctrlKey || isMouseWheel(event) || (useUi.getState().figure?.zoom ?? 1) <= 1 ? 'zoom' : 'pan'
      until = now + 220
      if (mode === 'pan' && !event.ctrlKey) return
      event.preventDefault()
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.clientHeight : 1
      const factor = Math.exp(-Math.max(-100, Math.min(100, event.deltaY * units)) * 0.0025)
      zoom((useUi.getState().figure?.zoom ?? 1) * factor, event.clientX, event.clientY)
    }
    view.addEventListener('wheel', onWheel, { passive: false })
    return () => view.removeEventListener('wheel', onWheel)
  }, [zoom])
  const locate = (id: string, system?: string, seatPoint?: V3, callout?: number, origin: 'pin' | 'legend' = 'legend') => {
    const figure = useUi.getState().figure
    if (figure && scroll.current) {
      rememberPan()
      useUi.setState({ figure: { ...figure, left: scroll.current.scrollLeft, top: scroll.current.scrollTop,
        center: { ...center.current }, legendTop: legend.current?.scrollTop ?? 0,
        returnCallout: callout === undefined ? undefined : { index: callout, origin } } })
    }
    const s = useStore.getState()
    const data = peekAircraftData(s.aircraftId)
    const current = s.level === 'systems' && data?.systemsById.get(s.activeSystem ?? '')
    const mark = callout === undefined ? undefined : media.callouts?.[callout]
    const layer = mark?.exterior ? null : system ?? (current && drawnPartIds(current).includes(id) ? current.id :
      data?.partsById.get(id)?.kind === 'component' ? data.partsById.get(id)?.system : null)
    const destination = mark?.destinationFigure
    s.locate(id, layer ?? null, true, seatPoint, destination ? data?.figures[destination]?.src : undefined)
  }
  const move = (e: PointerEvent) => {
    const pts = pointers.current, old = pts.get(e.pointerId)
    if (!old) return
    if (!drag.current.moved) {
      if (Math.hypot(e.clientX - drag.current.x, e.clientY - drag.current.y) <= 6) return
      drag.current.moved = true
    }
    const other = [...pts.entries()].find(([id]) => id !== e.pointerId)?.[1]
    if (other) {
      const start = Math.hypot(old.x - other.x, old.y - other.y)
      if (start > 1) zoom((useUi.getState().figure?.zoom ?? 1) * Math.hypot(e.clientX - other.x, e.clientY - other.y) / start,
        (e.clientX + other.x) / 2, (e.clientY + other.y) / 2, (old.x + other.x) / 2, (old.y + other.y) / 2)
    } else scroll.current?.scrollBy(old.x - e.clientX, old.y - e.clientY)
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  const shownZoom = useRef(magnification)
  // A layout effect, so this reads the old picture's place before the next one resets it.
  useLayoutEffect(() => {
    const view = center
    return () => {
      const figure = useUi.getState().figure
      const zoomed = shownZoom.current
      if (figure && zoomed > 1) places.set(media.src, { zoom: zoomed, center: { ...view.current } })
      else places.delete(media.src)
    }
  }, [media.src])
  useEffect(() => { shownZoom.current = magnification }, [magnification])
  const step = (by: 1 | -1) => {
    const next = sequence && sequence.index + by
    if (sequence && next !== undefined && next >= 0 && next < sequence.items.length) sequence.choose(next)
  }
  const pan = (x: number, y: number) => scroll.current?.scrollBy({ left: x, top: y })
  const close = () => {
    places.clear()
    const toHeader = !!useUi.getState().figure?.returnToHeader
    useUi.setState({ figure: null })
    requestAnimationFrame(() => returnFocus(toHeader))
  }
  return <dialog ref={dialog} className="figure-dialog" aria-labelledby={heading} aria-keyshortcuts="+ - 0 PageUp PageDown L"
    onKeyDown={(e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLSelectElement) return
      const key = shortcutKey(e)
      const inLegend = !!legend.current?.contains(e.target as Node)
      const rtl = document.documentElement.dir === 'rtl'
      if (key === '+' || key === '=') zoom(magnification * 1.5)
      else if (key === '-') zoom(magnification / 1.5)
      else if (key === '0') zoom(1)
      else if (e.key === 'PageDown') step(1)
      else if (e.key === 'PageUp') step(-1)
      else if (key === 'l' && media.callouts?.length) useUi.setState((s) => ({ figure: s.figure && { ...s.figure, hideLabels: !s.figure.hideLabels } }))
      else if (key === '?') useUi.setState({ help: true })
      else if (e.key.startsWith('Arrow') && (!inLegend || magnification === 1)) {
        // Zoomed in, the arrows move the picture. Fitted, left and right change picture.
        const x = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, y = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (magnification > 1) pan(x * 80, y * 80)
        else if (x) step((x > 0) !== rtl ? 1 : -1)
        else return
      } else return
      e.preventDefault()
    }}
    onCancel={(e) => { e.preventDefault(); close() }} onClick={(e) => { if (e.target === e.currentTarget) close() }}>
    <div className="figure-reader" data-side-legend={(media.width ?? 16) / (media.height ?? 9) <= 1.7}
      onFocus={(e) => setFocusedCallout(calloutIndex(e.target))}
      onBlur={(e) => setFocusedCallout(calloutIndex(e.relatedTarget))}
      onPointerOver={(e) => { if (e.pointerType !== 'touch') setHoveredCallout(calloutIndex(e.target)) }}
      onPointerLeave={() => setHoveredCallout(null)}>
      <header><div className="figure-heading">
        {sourcePage && media.source ? <a className="figure-page-link" href={sourcePage} target="_blank" rel="noreferrer"
          aria-label={sourceLinkText(media, t)}>
          {media.source.page ? <>{t(pageLabel(media))} <bdi>{media.source.page}</bdi></> : t('originalPhotograph')}<Icon name="external" size={13} />
        </a> : <span className="eyebrow">{t('sourcePlate')}</span>}
        {media.source?.comparison && <span className="system-chip comparison-chip reader-configuration" title={L(media.source.applicability)}><bdi>{L(media.source.comparison)}</bdi></span>}
        <h2 id={heading}>{L(media.title) || title}</h2>
        {media.title && L(media.title) !== title && <p className="figure-component">{title}</p>}</div>
        {sequence && <FigureStepper {...sequence} jump />}
        <button className="icon-btn" aria-label={t('close')} title={t('close')} onClick={close}><Icon name="close" /></button></header>
      <div className="plate-frame" ref={setPlateFrame}>
      <div className="plate-scroll" dir="ltr" ref={scroll} tabIndex={0} aria-label={L(media.caption)}
        title={t('inspectFigure')}
        onDoubleClick={(e) => {
          if (!drag.current.moved && !(e.target as Element).closest('button')) zoom(magnification > 1 ? 1 : 2, e.clientX, e.clientY)
        }}
        onScroll={rememberPan}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          const button = (e.target as Element).closest('button')
          if (button && !button.classList.contains('figure-pin')) return
          if (pointers.current.size) drag.current.moved = true
          else drag.current = { x: e.clientX, y: e.clientY, moved: false }
          // Keep a tap on the numbered pin, while its drag and pinch events bubble to the drawing.
          const capture = button ?? e.currentTarget
          capture.setPointerCapture(e.pointerId)
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }} onPointerMove={move} onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
        onClickCapture={(e) => {
          if (e.detail && drag.current.moved && (e.target as Element).closest('.figure-pin')) {
            e.preventDefault(); e.stopPropagation()
          }
        }}>
        <div className="plate-canvas" ref={plate} style={{ '--aspect': (media.width ?? 16) / (media.height ?? 9), '--zoom': magnification } as CSSProperties}>
          <FigureImage key={media.src} media={media} full statusHost={plateFrame} />
          {inspectedMark && !hideLabels && <span className="figure-detail-ring" aria-hidden="true"
            style={{ left: inspectedMark.x + '%', top: inspectedMark.y + '%' }} />}
          {!!media.callouts?.length && !hideLabels && <FigurePins media={media} marks={media.callouts} active={activeCallout} locate={locate} />}
        </div>
      </div>
      </div>
      <div className="figure-controls">
        <button className="chip" disabled={magnification <= 1} aria-label={t('zoomOut')} title={t('zoomOut')} onClick={() => zoom(magnification / 1.5)}>−</button>
        <button className="chip" title={t('fitFigure')} aria-label={t('fitFigure')} onClick={() => zoom(1)}><bdi>{Math.round(magnification * 100)}%</bdi></button>
        <button className="chip" disabled={magnification >= maximumZoom - 0.001} aria-label={t('zoomIn')} title={t('zoomIn')} onClick={() => zoom(magnification * 1.5)}>+</button>
        {nativeZoom > 1.02 && <button className="chip full-detail" aria-pressed={Math.abs(magnification - nativeZoom) < 0.01}
          title={t('fullDetailHint')} aria-label={t('fullDetail')}
          onClick={() => zoom(Math.abs(magnification - nativeZoom) < 0.01 ? 1 : nativeZoom)}><Icon name="zoom" size={16} />
          <span className="figure-control-long">{t('fullDetail')}</span>
          <span className="figure-control-short" dir="ltr">{raster ? '1:1' : '↔'}</span></button>}
        {!!media.callouts?.length && <button className="chip label-toggle" aria-pressed={!hideLabels} aria-label={t('figureLabels')} title={t('figureLabels')}
          onClick={() => useUi.setState((s) => ({ figure: s.figure && { ...s.figure, hideLabels: !s.figure.hideLabels } }))}><span className="callout-key" aria-hidden="true">1</span><span className="figure-control-long">{t('figureLabels')}</span></button>}
        <button className="chip locate" aria-label={locateLabel} title={locateLabel} onClick={() => inspectedMark
          ? locate(inspectedMark.partId, inspectedMark.system, inspectedMark.seatPoint, inspected)
          : locate(target?.partId ?? partId, target?.system)}>
          <Icon name="focus" size={16}/>
          {inspectedMark && inspected !== undefined
            ? <><bdi className="callout-key">{inspected + 1}</bdi><span className="figure-control-long">{t('locateFigureShort')}</span></>
            : <><span className="figure-control-long">{locateLabel}</span>
              <span className="figure-control-short">{t(hasLocationGap ? 'showSelectedPartShort' : 'locateFigureShort')}</span></>}
        </button>
      </div>
      <div className="figure-legend" ref={legend}><p className="legend-caption">{L(media.caption)}</p>
        {raster && <small className="source-scale">
          <bdi>{sourceWidth} × {media.enlargedFrom?.[1] ?? media.height} px</bdi>
          {' · '}{L({ en: 'Source scale', ar: 'مقياس الأصل' })} <bdi>{Math.round(magnification / nativeZoom * 100)}%</bdi>
          {magnification > nativeZoom * 1.01 && <> · {L({ en: 'Enlarged', ar: 'مكبّرة' })}</>}
        </small>}
        {media.callouts?.length ? <ol>{media.callouts.map((c, i) => <li key={i}>
          <button className="legend-locate" data-callout={i} data-active={activeCallout === i}
            aria-label={String(i + 1) + ' · ' + L(c.label) + ' · ' + t('locateFigure')}
            title={t('locateFigure')} onClick={() => locate(c.partId, c.system, c.seatPoint, i)}>
            <b>{i + 1}</b><span>{L(c.label)}</span><Icon name="focus" size={15} />
          </button>
          <button className="legend-magnify" data-callout={i} data-active={inspected === i}
            aria-label={t('magnifyCallout') + ' · ' + (i + 1) + ' · ' + L(c.label)} title={t('magnifyCallout')}
            onClick={() => magnifyMark(i)}><Icon name="zoom" size={17} /></button>
        </li>)}</ol> : null}
        <Source media={media} showLink={false} />
      </div>
    </div>
  </dialog>
}
