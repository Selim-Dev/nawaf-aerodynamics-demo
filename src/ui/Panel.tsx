import { useRef, type CSSProperties } from 'react'
import type { AircraftData } from '../data/aircraft'
import { FigureGallery, figureAssetUrl } from './FigureViewer'
import { Breadcrumb } from './Breadcrumb'
import { useUi } from './uiStore'
import { isolateLatin, useL, useT } from '../i18n/useT'
import { prefersReducedMotion } from '../motion'
import { deviceIsTouch, useStore } from '../store'
import { Icon } from './icons'
import { orderedPartIds, stepPart } from './partOrder'
import { LandmarkLesson, landmarkWalk } from './LandmarkLesson'
import { ExteriorLightLesson } from './ExteriorLightLesson'
import { LandingLightLesson } from './LandingLightLesson'
import { TrimAirLesson } from './TrimAirLesson'
import { RainRemovalLesson } from './RainRemovalLesson'
import { HighLiftLesson } from './HighLiftLesson'
import { IdgLesson } from './IdgLesson'
import { PackLesson } from './PackLesson'
import { NoseLightLesson, WiperLesson } from './OverheadLessons'
import { AntiIceLesson } from './AntiIceLesson'
import { GroundServiceLesson } from './GroundServiceLesson'
import { SupplyLesson } from './SupplyLesson'
import { WingHeatLesson } from './WingHeatLesson'
import { CabinAirLesson } from './CabinAirLesson'
import { BatteryLesson } from './BatteryLesson'
import { AftAxleLesson } from './AftAxleLesson'
import { DemandPumpLesson, demandPumpSide } from './DemandPumpLesson'
import { FloorHeatLesson } from './FloorHeatLesson'
import { GreenPumpLesson, greenPumpParts } from './GreenPumpLesson'
import { BogieLesson } from './BogieLesson'
import { TruckSteeringLesson } from './TruckSteeringLesson'
import { A330ServiceLesson, serviceExercise } from './A330ServiceLesson'
import { RefuelLesson } from './RefuelLesson'
import { onRefuelTrace } from './refuel'
import { CargoSmokeLesson, cargoSmokeHold } from './CargoSmokeLesson'
import { GalleyHeatLesson } from './GalleyHeatLesson'
import { CabinBrightnessLesson } from './CabinBrightnessLesson'
import { PowerTransferLesson, externalPowerParts } from './PowerTransferLesson'
import { TruckLesson } from './TruckLesson'
import { RectifierLesson } from './RectifierLesson'
import { HydraulicLesson } from './HydraulicLesson'
import { FlightInputLesson } from './FlightInputLesson'

/**
 * Part details. On desktop it is a column beside the 3D view; on narrow screens
 * CSS turns it into a bottom sheet that peeks with the name and summary and
 * expands for the rest.
 *
 * With nothing selected it shows the aircraft's data sheet instead.
 */
export function Panel({ data }: { data: AircraftData }) {
  const selected = useStore((s) => s.selected)
  const L = useL()
  const part = selected ? data.partsById.get(selected) : undefined
  return <>
    <span className="visually-hidden" role="status" aria-atomic="true">{part && L(part.name)}</span>
    {part ? <PartDetails key={part.id} data={data} partId={part.id} /> : <DataSheet data={data} />}
  </>
}

function DataSheet({ data }: { data: AircraftData }) {
  const t = useT()
  const L = useL()
  const level = useStore((s) => s.level)
  const open = useUi((s) => s.dataSheetOpen)
  const { specs, sources, highlights } = data.aircraft
  const dimensions = data.aircraft.dimensionsPart && data.partsById.get(data.aircraft.dimensionsPart)
  return (
    <aside className="panel" data-empty="true" data-mobile-open={open}>
      <div className="panel-inner">
        <header className="sheet-head">
          {open && <button className="sheet-close icon-btn" aria-label={t('close')} onClick={() => useUi.setState({ dataSheetOpen: false })}><Icon name="close" /></button>}
          <span className="eyebrow">{t('dataSheet')}</span>
          <h2>
            <bdi>{L(data.aircraft.name)}</bdi>
          </h2>
          {data.aircraft.tagline && <p>{L(data.aircraft.tagline)}</p>}
        </header>

        {highlights && highlights.length > 0 && (
          <dl className="tiles" aria-label={t('keyFigures')}>
            {highlights.map((h, i) => {
              const [value, unit] = splitUnit(L(h.value))
              return (
                <div key={i} className="tile">
                  <dd>
                    <bdi>{value}</bdi>
                    {unit && <small>{unit}</small>}
                  </dd>
                  <dt>{L(h.label)}</dt>
                </div>
              )
            })}
          </dl>
        )}

        {dimensions && dimensions.media?.length ? <section className="sheet-dimensions">
          <h3>{t('dimensionDrawing')}</h3>
          <FigureGallery items={dimensions.media} partId={dimensions.id} title={L(data.aircraft.name)} />
        </section> : null}

        <div className="hint-card">
          <Icon name={deviceIsTouch ? 'hand' : 'mouse'} size={22} />
          <div>
            <strong>{t('emptyTitle')}</strong>
            <p>{level === 'systems' ? t('emptySystems') : deviceIsTouch ? t('emptyBodyTouch') : t('emptyBody')}</p>
          </div>
        </div>

        {specs.length > 0 && (
          <section className="specs">
            {specs.map((group, i) => (
              <div key={i} className="spec-group">
                <h3>{L(group.title)}</h3>
                <dl>
                  {group.rows.map((row, j) => (
                    <div key={j} className="spec-row">
                      <dt>{L(row.label)}</dt>
                      <dd>
                        <bdi>{L(row.value)}</bdi>
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            {sources.length > 0 && (
              <div className="spec-sources">
                <h3>{t('sources')}</h3>
                <ul>
                  {sources.map((s, i) => (
                    <li key={i}>
                      <span dir="ltr">
                        {s.url ? (
                          <a href={s.url} target="_blank" rel="noreferrer">
                            {s.title}
                          </a>
                        ) : (
                          s.title
                        )}
                      </span>
                      {s.note && <p dir="auto">{L(s.note)}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}

/** "37.57 m" becomes ["37.57", "m"], so the number can be set large and the unit small. */
function splitUnit(text: string): [string, string] {
  const i = text.lastIndexOf(' ')
  return i < 0 ? [text, ''] : [text.slice(0, i), text.slice(i + 1)]
}

function PartDetails({ data, partId }: { data: AircraftData; partId: string }) {
  const t = useT()
  const L = useL()
  const level = useStore((s) => s.level)
  const activeSystem = useStore((s) => s.activeSystem)
  const lang = useStore((s) => s.lang)
  const select = useStore((s) => s.select)
  const part = data.partsById.get(partId)!
  const shownLayer = level === 'systems' && activeSystem ? data.systemsById.get(activeSystem) : undefined
  const system = shownLayer ?? data.systemsById.get(part.system)
  const expanded = useUi((s) => s.expanded)
  const mediaSource = useUi((s) => s.mediaSource)
  const figure = part.media?.find((m) => m.type === 'image' && m.src === mediaSource) ?? part.media?.find((m) => m.type === 'image')
  const toggleExpanded = () => useUi.setState({ expanded: !expanded })
  const inner = useRef<HTMLDivElement>(null)
  const pictures = part.media?.filter((m) => m.type === 'image').length ?? 0
  const teaching = part.details[lang].filter((text) => text.trim() !== part.short[lang].trim())
  const typicalShape = shownLayer?.components.some((c) => c.partId === partId && c.model)
  const related = part.related?.filter((r) => data.partsById.has(r.partId)) ?? []
  // Quick jumps inside a long panel. On a phone the sheet opens first, so the section exists to jump to.
  const jump = (section: string) => {
    useUi.setState({ expanded: true })
    requestAnimationFrame(() => {
      const panel = inner.current
      const target = panel?.querySelector<HTMLElement>(`[data-section="${section}"]`)
      if (!panel || !target) return
      const behavior = prefersReducedMotion() ? 'instant' : 'smooth'
      const header = panel.querySelector<HTMLElement>('.panel-head')
      if (header && getComputedStyle(header).position === 'sticky') {
        const top = target.getBoundingClientRect().top - panel.getBoundingClientRect().top
        panel.scrollTo({ top: panel.scrollTop + top - header.offsetHeight - 8, behavior })
      } else {
        target.scrollIntoView({ behavior, block: 'start' })
      }
      target.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true })
    })
  }
  const walk = landmarkWalk(data.aircraft.id, partId)
  const externalPower = data.aircraft.id === 'b777' && externalPowerParts.has(partId)
  const greenPump = data.aircraft.id === 'a330' && greenPumpParts.has(partId)
  const bogie = data.aircraft.id === 'a330' && partId.startsWith('hyd-mlg-pitch-')
  const service = data.aircraft.id === 'a330' && serviceExercise(partId)
  const refuel = data.aircraft.id === 'b777' && onRefuelTrace(partId)
  const smokeHold = cargoSmokeHold(data.aircraft.id, partId)
  const galleyHeat = data.aircraft.id === 'a330' && partId.startsWith('galley-heat-')
  const brightness = data.aircraft.id === 'a330' && (partId === 'attendant-lights-key' || partId.startsWith('classic-light-'))
  const truck = data.aircraft.id === 'b777' && (partId === 'hyd-aft-axle-steering' || partId.startsWith('hyd-truck-'))
  const floorHeat = data.aircraft.id === 'a320' && partId.startsWith('door-floor-heat')
  const demand = data.aircraft.id === 'b777' && demandPumpSide(partId)
  const lesson = !!service || refuel || !!smokeHold || !!demand || floorHeat || externalPower || greenPump || bogie || truck || galleyHeat || brightness ||
    !!walk || teaching.length > 0 || !!(part.exteriorLightCircuit || part.landingLightLesson
    || part.trimAirLesson || part.rainRemovalLesson || part.highLiftLesson || part.idgLesson
    || part.packLesson || part.batteryLesson || part.aftAxleLesson || part.rectifierLesson || part.hydraulicLesson
    || part.flightInputLesson || part.cabinAirLesson || part.wingHeatLesson || part.supplyLesson || part.serviceLesson || part.overheadLesson || part.antiIceLesson)
  const jumps = ([['pictures', 'referenceViews', pictures], ['lesson', 'howItWorks', lesson], ['related', 'relatedParts', related.length]] as const).filter(([, , visible]) => visible)
  const ids = orderedPartIds(data, level, activeSystem)
  const index = ids.indexOf(partId)

  return (
    <aside className="panel" data-empty="false" data-expanded={expanded} aria-labelledby="selected-part-title" style={{ '--chip': system?.color ?? '#4c9bff' } as CSSProperties}>
      <div className="panel-inner" ref={inner}>
        <div className="panel-head">
          <button className="sheet-grip" onClick={toggleExpanded} aria-label={expanded ? t('collapse') : t('expand')} />
          <div className="panel-title">
            <Breadcrumb data={data} className="panel-crumbs" />
            <div className="panel-meta">
              {figure?.source?.comparison ? <span className="system-chip comparison-chip" title={L(figure.source.applicability)}>
                <bdi>{L(figure.source.comparison)}</bdi>
              </span> : system && <span className="system-chip"><bdi>{data.aircraft.designation} · {L(system.name)}</bdi></span>}
              {index >= 0 && <bdi className="step-count" dir="ltr">{index + 1} / {ids.length}</bdi>}
            </div>
            <h2 id="selected-part-title">
              <bdi>{L(part.name)}</bdi>
            </h2>
          </div>
          {figure && <button className="panel-figure-shortcut" aria-label={t('openFigure') + ' · ' + L(figure.title ?? figure.caption)}
            aria-haspopup="dialog" title={t('openFigure')} onClick={() => useUi.setState({
              mediaSource: figure.src, figure: { src: figure.src, zoom: 1, left: 0, top: 0, returnToHeader: true },
            })}>
            <img alt="" loading="lazy" decoding="async" src={figureAssetUrl(figure.preview || figure.src)} />
            <Icon name="zoom" size={14} />
          </button>}
          <button className="icon-btn" onClick={() => select(null)} aria-label={t('close')} title={t('close')}>
            <Icon name="close" />
          </button>
        </div>
        <div className="panel-body">
          {part.location && <dl className="part-location">
            <dt><Icon name="pin" size={15} /><span className="visually-hidden">{t('location')}</span></dt>
            <dd dir="auto">{L(part.location)}</dd>
          </dl>}
          {part.question && <p className="pilot-question">{L(part.question)}</p>}
          <p className="lead" dir="auto">
            {L(part.short)}
          </p>
          <button className="sheet-more" aria-expanded={expanded} onClick={toggleExpanded}>
            <Icon name="chevronDown" size={16} />{expanded ? t('collapse') : t('expand')}
          </button>
          {jumps.length > 1 && <div className="panel-jumps" role="group" aria-label={t('jumpTo')}>
            {jumps.map(([section, label, n]) => <button key={section} className="chip" onClick={() => jump(section)}>{t(label)}{section !== 'lesson' && <span className="jump-count">{n}</span>}</button>)}
          </div>}
          <div className="panel-more">
            <section data-section="pictures">
              {part.media?.length ? <FigureGallery items={part.media} partId={part.id} title={L(part.name)} />
                : <p className="no-picture"><Icon name="shape" size={18} />{t('noPicture')}</p>}
            </section>
            {shownLayer?.applicability && <p className="layer-applicability">{L(shownLayer.applicability)}</p>}
            {lesson && <section data-section="lesson">
              <h3 className="panel-section" tabIndex={-1}>{t('howItWorks')}</h3>
              {demand && <DemandPumpLesson id={partId} side={demand} />}
              {floorHeat && <FloorHeatLesson id={partId} />}
              {externalPower && <PowerTransferLesson id={partId} />}
              {greenPump && <GreenPumpLesson id={partId} />}
              {bogie && <BogieLesson id={partId} />}
              {truck && <TruckSteeringLesson id={partId} />}
              {service && <A330ServiceLesson id={partId} exercise={service} />}
              {refuel && <RefuelLesson id={partId} />}
              {smokeHold && <CargoSmokeLesson hold={smokeHold} airbus={data.aircraft.id === 'a330'} />}
              {galleyHeat && <GalleyHeatLesson id={partId} />}
              {brightness && <CabinBrightnessLesson id={partId} />}
              {walk && <LandmarkLesson data={data} partId={partId} walk={walk} />}
              {part.exteriorLightCircuit && <ExteriorLightLesson circuit={part.exteriorLightCircuit} />}
              {part.landingLightLesson && <LandingLightLesson firstSide={part.landingLightLesson} />}
              {part.trimAirLesson && <TrimAirLesson />}
              {part.rainRemovalLesson && <RainRemovalLesson partId={part.id} firstSide={part.rainRemovalLesson} />}
              {part.highLiftLesson && <HighLiftLesson key={part.id} surface={part.highLiftLesson} />}
              {part.idgLesson && <IdgLesson engine={part.idgLesson} />}
              {part.packLesson && <PackLesson side={part.packLesson} />}
              {part.overheadLesson === 'nose' && <NoseLightLesson />}
              {part.overheadLesson?.startsWith('wiper-') && <WiperLesson side={part.overheadLesson === 'wiper-left' ? 'left' : 'right'} />}
              {part.antiIceLesson && <AntiIceLesson />}
              {part.serviceLesson && <GroundServiceLesson initial={part.serviceLesson} />}
              {part.supplyLesson && <SupplyLesson initial={part.supplyLesson} />}
              {part.wingHeatLesson && <WingHeatLesson initial={part.wingHeatLesson} />}
              {part.cabinAirLesson && <CabinAirLesson aircraft={part.cabinAirLesson} />}
              {part.batteryLesson && <BatteryLesson battery={part.batteryLesson} />}
              {data.aircraft.id === 'b777' && part.id === 'main-gear' && <TruckLesson media={part.media ?? []} />}
              {part.aftAxleLesson && <AftAxleLesson partId={part.id} />}
              {part.rectifierLesson && <RectifierLesson media={part.media ?? []} />}
              {part.hydraulicLesson && <HydraulicLesson partId={part.id} media={part.media ?? []} />}
              {part.flightInputLesson && <FlightInputLesson kind={part.flightInputLesson} />}
              {teaching.map((text, i) => <p key={i} dir="auto">{lang === 'ar' ? isolateLatin(text) : text}</p>)}
            </section>}
            {part.references && <section className="spec-sources">
              <h3 className="panel-section">{t('sources')}</h3>
              <ul>{part.references.map(({ title, url }) => <li key={url}>
                <a href={url} target="_blank" rel="noreferrer"><bdi>{L(title)}</bdi></a>
              </li>)}</ul>
            </section>}
            {related.length > 0 && <section data-section="related">
              <h3 className="panel-section" tabIndex={-1}>{t('relatedParts')} <span className="count">{related.length}</span></h3>
              <ul className="related-list">{related.map((r) => {
                const target = data.partsById.get(r.partId)!
                const image = target.media?.find((m) => m.type === 'image')
                const place = r.system ? data.systemsById.get(r.system) : undefined
                return <li key={r.partId + '/' + (r.system ?? 'exterior')}>
                  <button className="related-part" onClick={() => useStore.getState().locate(r.partId, r.system ?? null, true)}>
                    <span className="row-thumb" aria-hidden="true">{image ? <img src={figureAssetUrl(image.preview || image.src)} alt="" loading="lazy" decoding="async" /> : <Icon name="focus" size={17} />}</span>
                    <span className="row-text"><bdi>{L(target.name)}</bdi><small>{r.system ? L(place?.name) : t('exterior')}</small></span>
                    <Icon name="chevronRight" size={15} className="flip-rtl" />
                  </button>
                </li>
              })}</ul>
            </section>}
            {typicalShape && <p className="typical-shape"><Icon name="shape" size={16} /><span>{t('typicalShape')}{pictures > 0 && <> {t('typicalShapeSee')}</>}</span></p>}
            {part.referenceNeeded && <div className="reference-needed">
              <strong>{t('referenceNeeded')}</strong><p>{L(part.referenceNeeded)}</p>
              {part.sourceToInspect && <small><bdi dir="ltr">{part.sourceToInspect}</bdi></small>}
            </div>}
          </div>
        </div>
      </div>
      <footer className="panel-foot">
        <button className="icon-btn ring" onClick={() => stepPart(data, -1)} aria-label={t('prevPart')} title={t('prevPart')} disabled={ids.length < 2}>
          <Icon name="arrowLeft" className="flip-rtl" />
        </button>
        <button className="btn-primary" onClick={() => useStore.getState().zoomToSelected()}>
          <Icon name="focus" size={17} />
          <span>{t('zoomTo')}</span>
        </button>
        <button className="icon-btn ring" onClick={() => stepPart(data, 1)} aria-label={t('nextPart')} title={t('nextPart')} disabled={ids.length < 2}>
          <Icon name="arrowRight" className="flip-rtl" />
        </button>
      </footer>
    </aside>
  )
}
