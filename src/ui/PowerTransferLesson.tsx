import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// PIA 777 FCOM Rev 47 §§6.20.3–4. Limit this exercise to ground power
// with no IDG or APU. Both supplies are already within the acceptance limits.
const sources = ['primary', 'secondary'] as const
export const externalPowerParts = new Set([
  'elec-ext-power', 'deck-elec-indications', 'deck-electrical-panel',
  ...sources.flatMap(s => ['elec-external-' + s, 'deck-ext-' + s, 'deck-ext-' + s + '-symbol']),
])

export function PowerTransferLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [state, change] = useLessonState('externalBus', { primary: false, secondary: false })
  const { primary, secondary } = state
  const left = secondary ? 'SEC' : primary ? 'PRI' : '—'
  const right = primary ? 'PRI' : secondary ? 'SEC' : '—'
  return <div className="exterior-light-lesson" data-lesson="external-buses">
    <small>{L({ en: 'Ground example · BATTERY ON. Both sources available. No engine or APU generation.',
      ar: 'مثال أرضي · البطارية موصولة وكلا المصدرين متاح. لا توليد من المحركات أو وحدة الطاقة المساعدة.' })}</small>
    <fieldset>
      <legend>{L({ en: 'Which source feeds each main bus?', ar: 'أي مصدر يغذّي كل قضيب رئيسي؟' })}</legend>
      <div className="circuit-options" dir="ltr">
        {(['secondary', 'primary'] as const).map(s => <button type="button" key={s} className="chip"
          aria-pressed={state[s]} onClick={() => change({ ...state, [s]: !state[s] })}>
          {s === 'primary' ? 'PRI' : 'SEC'} · {state[s] ? 'ON' : 'AVAIL'}</button>)}
      </div>
    </fieldset>
    <svg viewBox="0 0 280 104" direction="ltr" width="100%" aria-hidden="true">
      <g strokeWidth="2.5" fill="none">
        <path d="M73 25V45" stroke={secondary ? '#62e1b3' : '#61758b'}/>
        <path d="M207 25V45" stroke={primary ? '#62e1b3' : '#61758b'}/>
        <path d="M73 65V45H140M207 45V65" stroke={primary || secondary ? '#62e1b3' : '#61758b'}/>
        <path d={primary && secondary ? 'M140 45H149M175 45H207M175 45L153 34' : 'M140 45H207'}
          stroke={primary || secondary ? '#62e1b3' : '#61758b'}/>
      </g>
      {(['SEC', 'PRI'] as const).map((src, i) => <g key={src} transform={'translate(' + (i ? 207 : 73) + ' 0)'}>
        <rect x="-26" y="3" width="52" height="22" rx="3" stroke={state[i ? 'primary' : 'secondary'] ? '#62e1b3' : '#8b9db0'} fill="none"/>
        <rect x="-52" y="65" width="104" height="31" rx="7" fill={left === '—' ? '#283545' : '#164b42'}/>
        <g fontSize="13" fill="currentColor" textAnchor="middle">
          <text y="19">{src}</text><text y="85">{i ? 'R MAIN' : 'L MAIN'} · {i ? right : left}</text>
        </g>
      </g>)}
    </svg>
    <p role="status" className="circuit-result">{primary && secondary
      ? L({ en: 'Secondary supplies left. Primary supplies right. The two sources stay separate.', ar: 'يغذّي المصدر الثانوي القضيب الأيسر والأساسي القضيب الأيمن. يظل المصدران منفصلين.' })
      : primary || secondary
        ? L(primary ? { en: 'Primary supplies both buses through the ties.', ar: 'المصدر الأساسي يغذّي القضيبين عبر وصلات الربط.' }
          : { en: 'Secondary supplies both buses through the tie link.', ar: 'المصدر الثانوي يغذّي القضيبين عبر خط الربط.' })
        : L({ en: 'Both show AVAIL. Neither source is connected to a main bus.', ar: 'تظهر AVAIL للمصدرين. لا يتصل أي منهما بقضيب رئيسي.' })}</p>
    <small>{L({ en: 'Follow the circuit · schematic, PIA §§6.20.3–4', ar: 'تتبّع الدائرة · مخطط مبسّط، دليل PIA، القسمان 6.20.3–4' })}</small>
    {sources.map(s => <div key={s} className="circuit-options">
      <bdi>{s === 'primary' ? 'PRI' : 'SEC'}</bdi>
      {([
        ['elec-external-' + s, { en: 'Source', ar: 'المصدر' }],
        ['deck-ext-' + s, { en: 'Switch', ar: 'المفتاح' }],
        ['deck-ext-' + s + '-symbol', { en: 'ELEC', ar: 'ELEC' }],
      ] as const).map(([part, label]) => <button key={part} type="button" className="chip" disabled={part === id}
        aria-label={(s === 'primary' ? 'PRI' : 'SEC') + ' · ' + L(label)}
        onClick={() => locate(part, 'electrical', true)}>{L(label)}</button>)}
    </div>)}
  </div>
}
