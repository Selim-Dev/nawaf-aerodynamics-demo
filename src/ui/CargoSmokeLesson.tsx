import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

const holds = [
  ['forward', 'Forward', 'الأمامي'],
  ['aft', 'Aft', 'الخلفي'],
  ['bulk', 'Bulk', 'الأمتعة السائبة'],
] as const

export function cargoSmokeHold(aircraft: string, id: string) {
  if (aircraft !== 'a330' && aircraft !== 'b777') return
  if (id === 'fire-cargo-detectors') return 'forward'
  const prefix = aircraft === 'a330' ? 'neo-fire-cargo-' : 'fire-cargo-smoke-'
  return holds.find(([hold]) => id === prefix + hold)?.[0]
}

type Hold = typeof holds[number][0]

export function CargoSmokeLesson({ airbus, hold }: { airbus: boolean; hold: Hold }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [pair, setPair] = useLessonState('cargoPair', 'both')
  const [state, setState] = useLessonState('cargoZone', 'smoke')
  const group = hold === 'forward' ? 'forward' : 'aft'
  const end = group === 'forward' ? 'FWD' : 'AFT'
  const choices = airbus ? [
    ['both', 'Pair above threshold > 5 s', 'الكاشفان فوق العتبة لأكثر من 5 ثوانٍ'],
    ['single', 'One signal, partner passes', 'إشارة واحدة والثاني سليم'],
    ['failed', 'One signal, partner fails', 'إشارة واحدة والثاني معطّل'],
  ] as const : [
    ['smoke', 'Smoke detected', 'اكتشاف دخان'],
    ['inop', 'Detection inoperative', 'تعطّل الكشف'],
  ] as const
  const signal = airbus ? pair !== 'single' : state === 'smoke'
  const indication = airbus
    ? signal ? end + ' · SMOKE' : '—'
    : (signal ? 'FIRE CARGO ' : 'DET FIRE CARGO ') + end
  const links = airbus ? [
    ['neo-fire-sdcu', 'SDCU', 'SDCU'],
    [group === 'forward' ? 'neo-fire-fwd-smoke' : 'neo-fire-aft-smoke', end + ' · SMOKE', end + ' · SMOKE'],
    ['neo-fire-' + hold + '-nozzle', 'Compare nozzle', 'قارن بالفوهة'],
  ] : [
    ['fire-sampling-module-' + group, 'Sampling module', 'وحدة أخذ العينات'],
    ['fire-cargo-eicas', 'EICAS messages', 'رسائل EICAS'],
  ]
  return <div className="exterior-light-lesson" data-lesson="cargo-smoke">
    <small>{L(airbus
      ? { en:'A330-200/300 · NT26 pp.64, 70–71, 76–77. Classic comparison. The -941 panel is a separate reference.',
        ar:'مقارنة بطراز A330-200/300 · NT26 ص64 و70–71 و76–77. لوحة ‎-941 مرجع منفصل.' }
      : { en:'777-300ER · AP-BMS · FCOM §8.20.5. Four detection zones in each main hold. A warning can originate in any one zone.',
        ar:'777-300ER · AP-BMS · دليل FCOM §8.20.5. أربع مناطق كشف في كل عنبر رئيسي. يمكن أن يصدر التحذير من أي منطقة منها.' })}</small>
    <fieldset>
      <legend>{L({en:'Where is the smoke sensed?',ar:'أين يُستشعر الدخان؟'})}</legend>
      <div className="circuit-options">
        {holds.map(([key,en,ar]) => <button type="button" key={key} className="chip" aria-pressed={key === hold}
          onClick={() => locate((airbus ? 'neo-fire-cargo-' : 'fire-cargo-smoke-') + key,'fire',true)}>{L({en,ar})}</button>)}
      </div>
    </fieldset>
    <div className="circuit-options">
      {choices.map(([key,en,ar]) => <button type="button" key={key} className="chip" aria-pressed={key === (airbus ? pair : state)}
        onClick={() => key === 'smoke' || key === 'inop' ? setState(key) : setPair(key)}>{L({en,ar})}</button>)}
    </div>
    <p className="circuit-result" role="status">
      <strong dir="ltr" style={{color: signal ? '#ff998a' : '#ffd282'}}>{indication}</strong><br />
      {hold === 'bulk' && L({en:'The bulk hold shares the aft indication. ',ar:'يشترك عنبر الأمتعة السائبة مع العنبر الخلفي في المؤشر. '})}
      {airbus ? L(pair === 'both'
        ? { en:'Both detectors agree. The SDCU sends a warning signal to the flight warning computer and ventilation controller.',
          ar:'تتفق إشارتا الكاشفين. ترسل وحدة SDCU تحذيراً إلى حاسوب التحذير ومتحكم التهوية.' }
        : pair === 'failed'
          ? { en:'The second detector fails its check. The SDCU passes the first signal to the warning system.',
            ar:'يفشل الكاشف الثاني في الاختبار. تمرّر وحدة SDCU الإشارة الأولى إلى نظام التحذير.' }
          : { en:'The second detector passes its check. The SDCU ignores the single smoke signal.',
            ar:'يجتاز الكاشف الثاني الاختبار. تتجاهل وحدة SDCU إشارة الدخان المنفردة.' })
        : L(signal ? { en:'The affected hold has a fire warning on EICAS, a panel light, master warning lights and a fire bell.',
          ar:'يظهر تحذير حريق العنبر على EICAS ويضيء مؤشر اللوحة ومصابيح التحذير الرئيسية ويُسمع جرس الحريق.' }
          : { en:'The EICAS advisory identifies an unavailable detection system.',ar:'تشير رسالة EICAS الاستشارية إلى تعطل نظام الكشف.' })}
    </p>
    <div className="circuit-options">
      {links.map(([key,en,ar]) => <button type="button" key={key} className="chip"
        onClick={() => locate(key,'fire',true)}>{L({en,ar})}</button>)}
    </div>
  </div>
}
