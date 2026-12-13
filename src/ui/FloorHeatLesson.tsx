import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// Airbus SA25 pp.72–80. The test example has two lamp outputs with no
// assumed left/right assignment to panel A or B.
export function FloorHeatLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [mode, choose] = useLessonState('floorHeat', 'cold')
  const heating = mode === 'cold'
  const testing = mode === 'ok' || mode === 'fault'
  const door = id.includes('-right-') || id.endsWith('1r') ? 'right' : 'left'
  const key = 'door-floor-heat'
  return <div className="exterior-light-lesson" data-lesson="floor-heat">
    <small>{L({ en: 'Door 1 option · SA25 pp.72–80. Installation on the selected aircraft is unconfirmed.',
      ar: 'تجهيز اختياري للباب 1 · الصفحات 72–80 من SA25. لم يتأكد تركيبه على الطائرة المختارة.' })}</small>
    <fieldset>
      <legend>{L({ en: 'What changes at the threshold?', ar: 'ما الذي يتغيّر عند عتبة الباب؟' })}</legend>
      <div className="circuit-options">
        {([
          ['cold', 'Below 29 °C', 'أقل من 29 °م'],
          ['warm', 'Above 32 °C', 'أعلى من 32 °م'],
          ['ok', 'TEST · both good', 'اختبار · سليمتان'],
          ['fault', 'TEST · one fault', 'اختبار · عطل واحد'],
        ] as const).map(([k,en,ar]) => <button key={k} type="button" className="chip"
          aria-pressed={k === mode} onClick={() => choose(k)}>{L({ en, ar })}</button>)}
      </div>
    </fieldset>
    <svg width="100%" viewBox="0 0 264 94" direction="ltr" aria-hidden="true">
      <g textAnchor="middle" fill="currentColor" fontSize="12">
        <text x="48" y="16">{testing ? '602PP' : '212 / 214 XP'}</text>
        <text x="48" y="32">{testing ? '28 V DC' : '115 V AC'}</text>
        <rect x="8" y="43" width="78" height="40" rx="6" fill="#223448" stroke="#adc6df"/>
        <text x="47" y="68">{testing ? 'TEST' : 'CTRL'}</text>
        {testing && [19,75].map((x,i) => <circle key={x} cx={x} cy="63" r="5" stroke="#b3bfca"
          fill={i === 0 || mode === 'ok' ? '#56e19f' : '#07121e'}/>)}
        {!testing && <path d="M86 63H118V23H141M118 63H141" fill="none" strokeWidth="2"
          stroke={heating ? '#ffae55' : '#7a8895'} strokeDasharray={heating ? undefined : '4 4'}/>}
        {['A','B'].map((letter,i) => <g key={letter} transform={'translate(142 ' + (i ? 49 : 8) + ')'}>
          <rect width="110" height="33" rx="4" stroke="#9daec2" fill={heating ? '#965222' : '#233748'}/>
          <text x="55" y="21" fill="white">{letter} · {L(i ? { en: 'INNER', ar: 'داخلي' } : { en: 'OUTER', ar: 'خارجي' })}</text>
        </g>)}
      </g>
    </svg>
    <p role="status" className="circuit-result">{L({
      cold: { en: 'Below the lower limit the controller energizes the foil with 115 V AC. The heat comes from the panel itself.',
        ar: 'دون الحد الأدنى توصل وحدة التحكم 115 فولت متردداً إلى الرقيقة. يصدر الدفء من اللوح نفسه.' },
      warm: { en: 'Above the upper limit the relay removes heater power. The trim valve controls warm air in the cabin duct separately.',
        ar: 'فوق الحد الأعلى يفصل المرحّل تغذية السخان. ويتحكم صمام ضبط الحرارة بصورة مستقلة في الهواء الدافئ داخل قناة المقصورة.' },
      ok: { en: 'Both test lamps light. Each represents a good heater circuit on one controller. The test supply is 28 V DC.',
        ar: 'يضيء مصباحا الاختبار. يؤكد كل منهما سلامة دائرة تسخين على وحدة التحكم نفسها. جهد الاختبار 28 فولت مستمر.' },
      fault: { en: 'One lamp stays dark. The check detects a fault in that circuit without identifying the failed component.',
        ar: 'يبقى أحد المصباحين مطفأً. يكشف الاختبار خللاً في دائرته دون تحديد المكوّن المعطّل.' },
    }[mode])}</p>
    <div className="circuit-options">
      {([
        [key + '-pair-1l','1L','1L'], [key + '-pair-1r','1R','1R'],
        [key + '-' + door + '-outer','Outer A','الخارجي A'], [key + '-' + door + '-inner','Inner B','الداخلي B'],
        [key + '-foil','1L cutaway','مقطع 1L'], [key + '-unit','Controller','وحدة التحكم'],
        ['trim-valve-forward','Compare trim air','قارن بهواء ضبط الحرارة'],
      ] as const).map(([target,en,ar]) => target !== id && <button className="chip" key={target} type="button"
        onClick={() => locate(target, target === 'trim-valve-forward' ? 'air' : 'cabin', true)}>{L({en,ar})}</button>)}
    </div>
  </div>
}
