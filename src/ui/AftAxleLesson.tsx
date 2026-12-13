import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

const choices = [
  ['pedals', { en: 'Pedals · 7°', ar: 'الدواسات · 7°' }],
  ['threshold', { en: 'Tiller · 13°', ar: 'مقبض التوجيه · 13°' }],
  ['left', { en: 'Left · 45°', ar: 'يسار · 45°' }],
  ['right', { en: 'Right · 45°', ar: 'يمين · 45°' }],
  ['locked', { en: 'Takeoff or landing', ar: 'الإقلاع أو الهبوط' }],
] as const

// Boeing 777-300ER ACAP §§4.1–4.2 and PIA FCOM Rev 47 §14.20.3.
// Arrows convey direction only. The published angle is the nose angle.
export function AftAxleLesson({ partId }: { partId: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [mode, choose] = useLessonState('steering', 'right')
  const turning = mode === 'left' || mode === 'right'
  const feedback = {
    pedals: { en: 'Pedals steer the nose wheels up to 7° each way. Neither aft axle steers.',
      ar: 'توجّه الدواسات عجلتي المقدمة حتى 7 درجات في كل اتجاه. لا ينعطف أي من المحورين الخلفيين.' },
    threshold: { en: 'At 13° the aft axles remain centred. Steering starts when the nose angle exceeds 13°.',
      ar: 'عند 13 درجة يبقى المحوران الخلفيان في المنتصف. يبدأ توجيههما عندما تتجاوز زاوية المقدمة 13 درجة.' },
    left: { en: 'The nose wheels turn left. Centre hydraulic pressure turns both aft axles proportionally to the right.',
      ar: 'تنعطف عجلتا المقدمة إلى اليسار. يوجّه ضغط النظام الهيدروليكي الأوسط المحورين الخلفيين نحو اليمين بالتناسب.' },
    right: { en: 'The nose wheels turn right. Centre hydraulic pressure turns both aft axles proportionally to the left.',
      ar: 'تنعطف عجلتا المقدمة إلى اليمين. يوجّه ضغط النظام الهيدروليكي الأوسط المحورين الخلفيين نحو اليسار بالتناسب.' },
    locked: { en: 'Both aft axles are centred, mechanically locked and depressurized. The separate forward semi-lever actuator locks during takeoff and damps landing loads.',
      ar: 'يتمركز المحوران الخلفيان ويُقفلان ميكانيكياً ويُفرّغ ضغط التوجيه. يُقفل مشغّل الرافعة الأمامي المستقل أثناء الإقلاع ويخمّد أحمال الهبوط.' },
  }
  const destinations = [
    ['gear-left-aft', null, { en: 'Left aft axle', ar: 'المحور الخلفي الأيسر' }],
    ['gear-right-aft', null, { en: 'Right aft axle', ar: 'المحور الخلفي الأيمن' }],
    ['hyd-aft-axle-steering', 'hydraulic', { en: 'Hydraulic branches', ar: 'فرعا التغذية الهيدروليكية' }],
    ['turn-geometry-45', 'landing-gear', { en: '45° turn plan', ar: 'مخطط دوران 45 درجة' }],
  ] as const
  return <div className="exterior-light-lesson" data-lesson="aft-axle">
    <fieldset>
      <legend>{L({ en: 'Nose steering and flight phase', ar: 'توجيه المقدمة ومرحلة الرحلة' })}</legend>
      <div className="circuit-options">
        {choices.map(([key, label]) => <button key={key} className="chip" type="button"
          aria-pressed={mode === key} onClick={() => choose(key)}>{L(label)}</button>)}
      </div>
    </fieldset>
    <svg viewBox="0 0 264 148" width="100%" direction="ltr" aria-hidden="true">
      <path d="M132 42V75M71 75H193" stroke="#758ca2" strokeDasharray="3 3" fill="none"/>
      <path d="M125 26H139" stroke="#8ba6c2" strokeWidth="4"/>
      {[120, 135].map(x => <rect key={x} x={x} y="16" width="9" height="20" rx="4" fill="#bacada"/>)}
      {turning && <path d="M150 27H185L177 20M185 27L177 34" transform={mode === 'left' ? 'translate(264 0) scale(-1 1)' : undefined}
        fill="none" stroke="#f7b66d" strokeWidth="3" />}
      {[71, 193].map((x, index) => <g key={x} transform={`translate(${x},0)`}>
        <text y="44" textAnchor="middle" fill="currentColor" fontSize="12">{index ? 'R' : 'L'}</text>
        <path d="M0 60V116" stroke="#8ba6c2" strokeWidth="5"/>
        {[60, 88, 116].map(y => <g key={y} fill={y === 116 ? '#5ed6bc' : '#bacada'}>
          <rect x="-16" y={y - 2} width="32" height="4"/>
          {[-21, 11].map(u => <rect key={u} x={u} y={y - 11} width="10" height="22" rx="4"/>)}
        </g>)}
        {turning && <path d="M18 138H-18L-11 131M-18 138L-11 145" transform={mode === 'left' ? 'scale(-1 1)' : undefined}
          fill="none" stroke="#5ed6bc" strokeWidth="3"/>}
      </g>)}
    </svg>
    <small>{L({ en: 'Nose up the page. Arrows show direction only.', ar: 'المقدمة أعلى الرسم. تشير الأسهم إلى الاتجاه فقط.' })}</small>
    <p className="circuit-result" role="status">{L(feedback[mode])}</p>
    <div className="circuit-options">
      {destinations.map(([id, system, label]) => id !== partId && <button key={id} className="chip" type="button"
        onClick={() => locate(id, system, true)}>{L(label)}</button>)}
    </div>
  </div>
}
