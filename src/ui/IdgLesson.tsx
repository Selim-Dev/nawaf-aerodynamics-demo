import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

export function IdgLesson({ engine }: { engine: '1' | '2' }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [temperature, setTemperature] = useLessonState('idg', 'regulating')
  const cold = temperature === 'cold'
  const targets = [
    [`idg-drive-${engine}`, L({ en: 'Gearbox drive', ar: 'إدارة علبة التروس' })],
    [`idg-output-${engine}`, L({ en: 'Output box', ar: 'علبة الخرج' })],
    [`rear-cb-glc-${engine}`, `GLC ${engine}`],
  ] as const

  return <div className="exterior-light-lesson" data-lesson="idg">
    <fieldset>
      <legend>{L({ en: `IDG ${engine} oil temperature`, ar: `حرارة زيت IDG ${engine}` })}</legend>
      <div className="circuit-options" dir="ltr">
        <button type="button" className="chip" aria-pressed={cold} onClick={() => setTemperature('cold')}>30 °C</button>
        <button type="button" className="chip" aria-pressed={!cold} onClick={() => setTemperature('regulating')}>55 °C</button>
      </div>
    </fieldset>
    <p className="circuit-result" role="status">{cold
      ? L({ en: 'Cold oil bypasses the cooler. The bypass valve opens as the pressure of the viscous oil rises.',
        ar: 'يتجاوز الزيت البارد المبرّد. يفتح صمام التجاوز مع ارتفاع ضغط الزيت بسبب لزوجته.' })
      : L({ en: 'The bypass valve mixes cooled and uncooled oil. Engine fuel absorbs heat from the oil flowing through the cooler.',
        ar: 'يمزج صمام التجاوز الزيت المبرّد بالزيت غير المبرّد. ويمتص وقود المحرك الحرارة من الزيت المار عبر المبرّد.' })}</p>
    <div className="circuit-options">
      <button type="button" className="chip" onClick={() => locate(`idg-cooling-${engine}`, 'electrical', true)}>
        {L({ en: 'Follow the oil circuit', ar: 'تتبّع دائرة الزيت' })}
      </button>
    </div>
    <fieldset>
      <legend>{L({ en: `Drive to AC BUS ${engine}`, ar: `من الإدارة إلى AC BUS ${engine}` })}</legend>
      <div className="circuit-options">
        {targets.map(([id, label]) => <button type="button" key={id} className="chip"
          onClick={() => locate(id, 'electrical', true)}><bdi>{label}</bdi></button>)}
      </div>
    </fieldset>
  </div>
}
