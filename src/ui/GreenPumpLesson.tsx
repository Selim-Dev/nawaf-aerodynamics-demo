import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

export const greenPumpParts = new Set([
  'deck-hyd-245vu', 'deck-pump-green-engine-1', 'deck-pump-green-engine-2', 'hyd-green-engine-1',
  'hyd-green-pressure-manifold', 'deck-classic-hyd-page', 'deck-hyd-green-output', 'deck-hyd-green-psi',
  'hyd-green-197cb-gauge', 'hyd-green-197cb', 'hyd-green-6js1', 'hyd-green-19ce1',
])

// NT29 pp.82–83, 102–103. Pump status and manifold indications are independent.
// The other Green pump is maintaining system pressure in all three examples.
export function GreenPumpLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [mode, choose] = useLessonState('greenPump', 'normal')
  const low = mode === 'low', off = mode === 'off'
  const color = low || off ? '#ffbf6d' : '#69e2b3'
  return <div className="exterior-light-lesson" data-lesson="green-edp">
    <small>{L({ en: 'A330-200/300 comparison · NT29 pp.82–83, 102–103. Both engines running. Green 2 maintains system pressure.',
      ar: 'مقارنة A330-200/300 · الصفحات 82–83 و102–103 من NT29. المحركان يعملان وتحافظ المضخة الخضراء 2 على ضغط النظام.' })}</small>
    <fieldset>
      <legend>{L({ en: 'Green 1 pump output', ar: 'خرج المضخة الخضراء 1' })}</legend>
      <div className="circuit-options">
        {([
          ['normal', { en: 'Pressurized', ar: 'مضغوطة' }],
          ['low', { en: 'Low output', ar: 'خرج منخفض' }],
          ['off', { en: 'Selected OFF', ar: 'اختيار OFF' }],
        ] as const).map(([k, label]) => <button key={k} type="button" className="chip"
          aria-pressed={k === mode} onClick={() => choose(k)}>{L(label)}</button>)}
      </div>
    </fieldset>
    <svg width="100%" viewBox="0 0 260 98" aria-hidden="true" direction="ltr">
      <rect x="1" y="1" width="258" height="96" rx="8" fill="#08121a"/>
      <g textAnchor="middle" fill="#eff6ff" fontSize="12">
        <text x="60" y="23">ENG 1</text><text x="156" y="23">GREEN</text>
        <text x="156" y="40" fill="#69e2b3">3000</text><text x="197" y="40" fill="#80c5fb">PSI</text>
        <rect x="27" y="32" width="66" height="51" fill="#202c39" stroke="#a0b2c3"/>
        <text x="60" y="53" fill={low ? '#ffbf6d' : '#738396'}>FAULT</text>
        <text x="60" y="73" fill={off ? 'white' : '#738396'}>OFF</text>
        <rect x="142" y="55" width="28" height="28" stroke={color} strokeWidth="2" fill="none"/>
        <path d="M156 45V55M156 83V91" stroke={color} strokeWidth="2"/>
        {low ? <text x="156" y="74" fill={color}>LO</text> :
          <path d={off ? 'M145 69H167' : 'M156 55V83'} stroke={color} strokeWidth="2"/>}
      </g>
    </svg>
    <p role="status" className="circuit-result">{low
      ? L({ en: 'Below 1,750 psi at this pump, the pump switch reports low output. With the engine running and its signal present, FAULT and LO appear.',
        ar: 'عند هبوط خرج المضخة دون 1750 رطلاً لكل بوصة مربعة يرصد مفتاحها انخفاض الضغط. تظهر FAULT وLO عندما يعمل المحرك وتصل إشارته.' })
      : off ? L({ en: 'OFF commands depressurization. The horizontal bar distinguishes that command from a low-output fault.',
        ar: 'يأمر OFF بتفريغ الضغط. يميّز الخط الأفقي هذا الأمر عن عطل انخفاض الخرج.' })
        : L({ en: 'The vertical line shows a pressurized pump. The separate 3,000 psi reading comes from system transducer 6JS1.',
          ar: 'يدل الخط العمودي على مضخة مضغوطة. تأتي قراءة 3000 رطل لكل بوصة مربعة من محوّل ضغط النظام 6JS1.' })}</p>
    <p>{L({ en: '197CB shows local accumulator pressure. Compare its gauge with the system reading from 6JS1 on the classic HYD page. The two readings need not agree.',
      ar: 'يعرض مقياس 197CB ضغط المراكم المحلي. قارنه بقراءة ضغط النظام من 6JS1 في صفحة HYD الكلاسيكية. قد تختلف القراءتان.' })}</p>
    <small>{L({ en: 'The separate system switch 19CE1 signals below 1,450 psi. In this example the system stays at 3,000 psi.',
      ar: 'يرسل مفتاح النظام المستقل 19CE1 إشارة تحت 1450 رطلاً لكل بوصة مربعة. في المثال يظل ضغط النظام عند 3000.' })}</small>
    <div className="circuit-options">
      {([
        ['deck-pump-green-engine-1','ENG 1','ENG 1'], ['hyd-green-engine-1','Pump','المضخة'],
        ['deck-hyd-green-output','Pump symbol','رمز المضخة'], ['deck-hyd-green-psi','System reading','قراءة النظام'],
        ['hyd-green-197cb-gauge','Accumulator gauge','مقياس المراكم'], ['hyd-green-197cb','197CB fittings','وصلات 197CB'],
        ['hyd-green-pressure-manifold','Manifold','المجمّع'], ['hyd-green-main-gear-feed','Main gear','العجلات الرئيسية'],
      ] as const).map(([k,en,ar]) => id !== k && <button type="button" className="chip" key={k}
        onClick={() => locate(k,'hydraulic',true)}>{L({en,ar})}</button>)}
    </div>
  </div>
}
