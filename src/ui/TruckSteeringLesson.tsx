import { useStore } from '../store'
import { useL } from '../i18n/useT'
import { useLessonState } from './uiStore'

export function TruckSteeringLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [mode, choose] = useLessonState('steeringInput', 'pedals')
  const right = id.includes('-right-')
  const side = right ? 'right' : 'left'
  const active = mode === 'left' || mode === 'right'
  const nose = mode === 'left' ? -70 : mode === 'right' ? 70 : mode === 'pedals' ? 7 : 0
  const aft = active ? (nose > 0 ? -6.5 : 6.5) : 0
  return <div data-lesson="truck-steering" className="exterior-light-lesson">
    <small>{L({en:'Ground steering · PIA 14.20.3. Axle angles and valve sequence use the 777 training example, ATA 32-53 p.428.',
      ar:'التوجيه الأرضي · PIA 14.20.3. زوايا المحاور وتسلسل الصمامات من مثال تدريب 777، الفصل 32-53 ص428.'})}</small>
    <fieldset>
      <legend>{L({en:'Which input turns the aft axles?',ar:'أيّ أمر يدير المحورين الخلفيين؟'})}</legend>
      <div className="circuit-options">
        {([
          ['pedals','Pedals · 7°','الدواسات · 7°'],
          ['left','Left tiller input','توجيه لليسار'],
          ['right','Right tiller input','توجيه لليمين'],
          ['return','Return to centre','عودة للمنتصف'],
        ] as const).map(([k,en,ar]) => <button key={k} type="button" className="chip" aria-pressed={mode === k}
          onClick={() => choose(k)}>{L({en,ar})}</button>)}
      </div>
    </fieldset>
    <svg width="100%" viewBox="0 0 260 158" direction="ltr" aria-hidden="true">
      <g stroke="#8da6b5" strokeWidth="2" fill="none">
        <path d="M130 34V103M55 98H205M40 44V14L31 23M40 14L49 23"/>
        <path d="M55 68V127M205 68V127" strokeWidth="5"/>
      </g>
      <g fill="#cbdce6">
        {[[130,34,nose],[55,68,0],[205,68,0],[55,98,0],[205,98,0],[55,127,aft],[205,127,aft]].map(([x,y,angle]) =>
          <g key={x + '-' + y} transform={`translate(${x} ${y}) rotate(${angle})`} fill={angle ? '#6de7bf' : undefined}>
            <rect x="-19" y="-2" width="38" height="4"/>
            {[-20,20].map(cx => <rect key={cx} x={cx-6} y="-11" width="12" height="22" rx="4"/>)}
          </g>)}
      </g>
      <g fontSize="13" textAnchor="middle" fill="currentColor">
        <text x="195" y="39">{Math.abs(nose)}°</text>
        <text x="130" y="130">{Math.abs(aft)}°</text>
        <text x="130" y="151" fill={active ? '#6de7bf' : '#ffcb81'}>{active ? 'EHSV' : L({en:'Centred',ar:'في المنتصف'})}</text>
      </g>
    </svg>
    <p className="circuit-result" role="status">{L(active
      ? {en:`At 70° ${mode} nose steering, both aft axles turn 6.5° ${mode === 'left' ? 'right' : 'left'}. Above 13°, the controller releases the locks and enables the servo valves. Centre hydraulic pressure moves the pistons.`,
        ar:`عند توجيه المقدمة 70° ${mode === 'left' ? 'يساراً' : 'يميناً'} يدور المحوران الخلفيان 6.5° بالعكس. فوق 13° تحرّر وحدة التحكم الأقفال وتمكّن صمامات التحكم. يحرّك ضغط النظام الأوسط المكابس.`}
      : mode === 'return'
        ? {en:'Back below 9° in the training example, the servo supply closes. Pressure centres each piston and the collar locks. Separate sensors report travel and lock position.',
          ar:'عند العودة إلى أقل من 9° في المثال تنقطع تغذية صمام التحكم. يعيد الضغط كل مكبس إلى المنتصف وتثبت حلقة القفل. ترصد حساسات مستقلة موضع المكبس والقفل.'}
        : {en:'Pedal steering reaches only 7°. The aft axles stay centred and locked. The controller reads the tiller transducers, and the centre hydraulic system supplies power.',
          ar:'تصل زاوية التوجيه بالدواسات إلى 7° فقط. يبقى المحوران الخلفيان مقفلين في المنتصف. تقرأ وحدة التحكم حساسات مقود التوجيه ويوفّر النظام الهيدروليكي الأوسط القدرة.'})}</p>
    <div className="circuit-options">
      {([
        ['left-pca','Left actuator','المشغّل الأيسر'], ['right-pca','Right actuator','المشغّل الأيمن'],
        [side+'-unlock','Lock collar','حلقة القفل'], [side+'-metering','Servo valve','صمام التحكم'],
        [side+'-lvdt','Feedback','حساسات الموضع'], [side+'-crank','Reaction link','وصلة رد الفعل'],
      ] as const).map(([key,en,ar]) => id !== 'hyd-truck-'+key && <button key={key} type="button" className="chip"
        onClick={() => locate('hyd-truck-'+key,'hydraulic',true)}>{L({en,ar})}</button>)}
    </div>
  </div>
}
