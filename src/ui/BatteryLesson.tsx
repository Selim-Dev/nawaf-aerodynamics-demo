import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// SA24 pp.221, 242–243 and 248–249. The example compares contactor states,
// independent of the panel selection. AUTO can result in either state.
export function BatteryLesson({ battery }: { battery: '1' | '2' }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [state, setState] = useLessonState('battery', 'isolated')
  const open = state === 'isolated'
  const targets = [
    [`battery-limiter-${battery}`, `BCL ${battery}`],
    [`battery-shunt-${battery}`, L({ en: 'Current shunt', ar: 'مجزّئ التيار' })],
    [`battery-hot-bus-${battery}`, `HOT BUS ${battery}`],
    [`battery-contactor-6pb${battery}`, `6PB${battery}`],
    ['dc-battery-bus-3pp', 'DC BAT BUS'],
  ] as const
  return <div className="exterior-light-lesson" data-lesson="battery">
    <fieldset>
      <legend><bdi>6PB{battery}</bdi> · {L({ en: 'Contactor state', ar: 'حالة قاطع التوصيل' })}</legend>
      <div className="circuit-options">
        <button type="button" className="chip" aria-pressed={open} onClick={() => setState('isolated')}>
          {L({ en: 'Open', ar: 'مفتوح' })}
        </button>
        <button type="button" className="chip" aria-pressed={!open} onClick={() => setState('connected')}>
          {L({ en: 'Closed', ar: 'مغلق' })}
        </button>
      </div>
    </fieldset>
    <svg viewBox="0 0 264 113" width="100%" direction="ltr" aria-hidden="true">
      <g strokeWidth="2.5" fill="none" strokeLinecap="round">
        <path stroke="#ecb465" d="M48 33V59H109 M79 59V20H99" />
        <path stroke={open ? '#93a3b9' : '#ecb465'} d="M149 59H216V74" />
        <path stroke="#ecb465" d={open ? 'M109 59L144 41' : 'M109 59H149'} />
        <path stroke="#a4b8cb" strokeDasharray="3 4" d="M129 82V64" />
        <circle cx="109" cy="59" r="3" stroke="#ecb465" fill="#152033" />
        <circle cx="149" cy="59" r="3" stroke={open ? '#93a3b9' : '#ecb465'} fill="#152033" />
        <circle cx="79" cy="59" r="3" fill="#ecb465" />
      </g>
      <g fontSize="12" textAnchor="middle" fontWeight="600" fill="currentColor">
        <text x="48" y="26">BAT {battery}</text>
        <text x="146" y="24">HOT BUS {battery}</text>
        <text x="129" y="96">BCL {battery}</text>
        <text x="216" y="90" fontSize="11">DC BAT BUS</text>
        <text x="187" y="49">6PB{battery}</text>
      </g>
    </svg>
    <p className="circuit-result" role="status">{open
      ? L({ en: `BAT ${battery} remains connected to HOT BUS ${battery}. Its path through 6PB${battery} to the common DC BAT BUS is open.`,
        ar: `تظل البطارية ${battery} متصلة بقضيب HOT BUS ${battery}. المسار عبر 6PB${battery} إلى قضيب البطاريات المشترك مفتوح.` })
      : L({ en: `BAT ${battery} is connected to both buses. During charging, current flows from the DC BAT BUS through 6PB${battery} to the battery. BCL ${battery} monitors current through the shunt.`,
        ar: `تتصل البطارية ${battery} بالقضيبين. أثناء الشحن يمر التيار من قضيب البطاريات المشترك عبر 6PB${battery} إلى البطارية. تراقب وحدة BCL ${battery} التيار عبر المجزّئ.` })}</p>
    <div className="circuit-options">
      {targets.map(([id, label]) => <button key={id} type="button" className="chip"
        onClick={() => locate(id, 'electrical', true)}><bdi>{label}</bdi></button>)}
    </div>
  </div>
}
