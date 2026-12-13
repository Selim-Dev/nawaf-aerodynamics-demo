import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// Boeing 777 PIA FCOM 13.10.4, 13.20.3 and 13.30.1.
// Each box below is a separate example, not a prediction of which pump AUTO schedules.
export function demandPumpSide(id: string) {
  for (const side of ['c1', 'c2'] as const) {
    if (['deck-' + side + '-air-output', 'deck-hyd-' + side + '-air', 'hyd-' + side + '-adp',
      'hyd-' + side + '-adp-msov', 'air-' + side + '-pump-bleed-feed'].includes(id)) return side
  }
}

export function DemandPumpLesson({ id, side }: { id: string; side: 'c1' | 'c2' }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [mode, setMode] = useLessonState('demandPump', 'standby')
  const label = side.toUpperCase()
  const faulty = mode === 'low'
  const on = mode === 'called' || (mode === 'both' && side === 'c1')
  const color = faulty ? '#ffba62' : on ? '#60dfaa' : '#d7e5ed'
  const pump = 'hyd-' + side + '-adp'
  return <div className="exterior-light-lesson" data-lesson="demand-pump">
    <fieldset>
      <legend><bdi>AIR {label}</bdi> · {L({ en: 'Read the demand pump box', ar: 'اقرأ مربع مضخة الطلب' })}</legend>
      <div className="circuit-options">
        {([
          ['standby', 'Standby', 'استعداد'], ['called', 'AUTO demand', 'طلب تلقائي'],
          ['both', 'Both ON', 'كلاهما ON'], ['low', 'Commanded · low', 'أمر تشغيل · ضغط منخفض'],
        ] as const).map(([k,en,ar]) => <button className="chip" type="button" key={k} aria-pressed={mode === k}
          onClick={() => setMode(k)}>{L({en,ar})}</button>)}
      </div>
    </fieldset>
    <svg width="100%" viewBox="0 0 260 84" aria-hidden="true" direction="ltr">
      <rect x="1" y="1" width="258" height="82" rx="7" fill="#07111a"/>
      <text fill="#75d8ef" x="20" y="46" fontSize="13">AIR {label}</text>
      <path d={on ? 'M88 8V76' : 'M88 8V25M88 59V76'} stroke={on ? color : 'white'} strokeWidth={on ? 4 : 1} />
      <rect x="73" y="25" width="30" height="34" fill="none" stroke={color} strokeWidth={on ? 4 : 1.5}/>
      {faulty && <path d="M73 25L103 59M103 25L73 59" stroke={color} strokeWidth="2"/>}
      {faulty && <text fill={color} x="110" y="46" fontSize="13">HYD PRESS DEM {label}</text>}
    </svg>
    <p className="circuit-result" role="status">{L({
      standby: { en: 'The thin white path is unpressurized. An idle pump can have this appearance without a fault.',
        ar: 'الخط الأبيض الرفيع يعني غياب الضغط. قد يظهر هكذا عندما تكون المضخة في وضع الاستعداد دون وجود عطل.' },
      called: { en: 'AUTO can call for a pump when pressure falls or a large demand is anticipated. This example shows the selected pump delivering pressure.',
        ar: 'قد يطلب الوضع التلقائي تشغيل مضخة عند انخفاض الضغط أو توقّع طلب كبير. يبيّن هذا المثال المضخة المختارة وهي تولّد الضغط.' },
      both: { en: 'With both centre demand selectors ON, only C1 runs. Compare the two AIR boxes.',
        ar: 'عند ضبط مفتاحي مضختي الطلب الوسطيتين على ON تعمل C1 وحدها. قارن مربّعَي AIR.' },
      low: { en: 'The amber X in the pump box and the advisory both identify low output from this commanded pump. Check system pressure separately.',
        ar: 'تشير علامة × الكهرمانية في مربع المضخة والرسالة إلى انخفاض خرج هذه المضخة عند طلب تشغيلها. لضغط النظام مؤشر مستقل.' },
    }[mode])}</p>
    <div className="circuit-options">
      {[
        ['deck-' + (side === 'c1' ? 'c2' : 'c1') + '-air-output', 'Other AIR box', 'مربع AIR الآخر'],
        ['deck-hyd-' + side + '-air','Selector','المفتاح'], ['air-' + side + '-pump-bleed-feed','Bleed feed','تغذية الهواء'],
        [pump + '-msov','Air valve','صمام الهواء'], [pump,'Pump','المضخة'], [pump + '-filters','Filters','المرشحات'],
        ['hyd-centre-lines','Fluid path','مسار السائل'], ['deck-hydraulic-status','STAT','STAT'],
      ].map(([k,en,ar]) => id !== k && <button type="button" className="chip" key={k}
        onClick={() => locate(k, k.startsWith('air-') ? 'air' : 'hydraulic', true)}>{L({en,ar})}</button>)}
    </div>
    <small>{L({ en: 'Illustrative states · PIA §§13.10.4, 13.20.3, 13.30.1. The manual picture stays fixed.',
      ar: 'حالات توضيحية · دليل PIA، الأقسام 13.10.4 و13.20.3 و13.30.1. تظل صورة الدليل ثابتة.' })}</small>
  </div>
}
