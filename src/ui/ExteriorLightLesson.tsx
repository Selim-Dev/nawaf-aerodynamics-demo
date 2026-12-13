import { useLessonState } from './uiStore'
import { useL } from '../i18n/useT'
import { useStore } from '../store'

export type ExteriorLightCircuit = 'nav' | 'strobe' | 'beacon' | 'scan'

const controls = {
  nav: ['OFF', '1', '2'],
  strobe: ['OFF', 'AUTO', 'ON'],
} as const

export function ExteriorLightLesson({ circuit }: { circuit: ExteriorLightCircuit }) {
  if (circuit === 'beacon' || circuit === 'scan') return <SwitchedLights key={circuit} circuit={circuit} />
  return <PositionLights key={circuit} circuit={circuit} />
}

function PositionLights({ circuit }: { circuit: keyof typeof controls }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const navigation = circuit === 'nav'
  const [switches, update] = useLessonState(circuit, {
    mode: navigation ? '1' : 'AUTO', compressed: true, flapsAtLeast15: false,
  })
  const { mode, compressed, flapsAtLeast15 } = switches
  const strobeFlashing = mode === 'ON' || (mode === 'AUTO' && !compressed)
  const result = navigation
    ? mode === 'OFF'
      ? L({ en: 'Both navigation sets are off.', ar: 'مجموعتا أضواء الملاحة مطفأتان.' })
      : L({
        en: `NAV ${mode} powers left red, right green and tail white at the same time.`,
        ar: `تشغّل مجموعة NAV ${mode} الضوء الأحمر يسارًا والأخضر يمينًا والأبيض عند الذيل في الوقت نفسه.`,
      })
    : strobeFlashing
      ? L({ en: 'Both wingtip strobes and the tail strobe flash together.', ar: 'تومض أضواء طرفي الجناحين والذيل معًا.' })
      : L({ en: 'Both wingtip strobes and the tail strobe are off.', ar: 'أضواء الوميض عند طرفي الجناحين والذيل مطفأة.' })
  return <div className="exterior-light-lesson">
    <fieldset>
      <legend><bdi>{navigation ? 'NAV & LOGO' : 'STROBE'}</bdi></legend>
      <div className="circuit-options" dir="ltr">
        {controls[circuit].map((position) => <button type="button" className="chip" key={position}
          aria-pressed={mode === position} onClick={() => update({ ...switches, mode: position })}>{position}</button>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>{L({ en: 'Main gear strut', ar: 'دعامة عجلات الهبوط الرئيسية' })}</legend>
      <div className="circuit-options">
        <button type="button" className="chip" aria-pressed={compressed} onClick={() => update({ ...switches, compressed: true })}>
          {L({ en: 'Compressed', ar: 'مضغوطة' })}
        </button>
        <button type="button" className="chip" aria-pressed={!compressed} onClick={() => update({ ...switches, compressed: false })}>
          {L({ en: 'Uncompressed', ar: 'غير مضغوطة' })}
        </button>
      </div>
      {!navigation && <small>{compressed
        ? L({ en: 'LGCIU 2 sends 28 V DC.', ar: 'يرسل LGCIU 2 إشارة 28 فولت تيار مستمر.' })
        : L({ en: 'The LGCIU 2 compression signal is absent.', ar: 'إشارة انضغاط الدعامة من LGCIU 2 غائبة.' })}</small>}
    </fieldset>
    {navigation && <fieldset>
      <legend>{L({ en: 'Flap extension', ar: 'زاوية امتداد القلابات' })}</legend>
      <div className="circuit-options">
        <button type="button" className="chip" aria-pressed={!flapsAtLeast15} onClick={() => update({ ...switches, flapsAtLeast15: false })}>
          {L({ en: 'Below 15°', ar: 'أقل من 15°' })}
        </button>
        <button type="button" className="chip" aria-pressed={flapsAtLeast15} onClick={() => update({ ...switches, flapsAtLeast15: true })}>
          {L({ en: '15° or more', ar: '15° أو أكثر' })}
        </button>
      </div>
    </fieldset>}
    <p className="circuit-result" role="status" aria-atomic="true">{result}</p>
    {navigation && <>
      <p className="circuit-result" role="status" aria-atomic="true">{mode !== 'OFF' && (compressed || flapsAtLeast15)
        ? L({ en: 'Both tailplane logo lamps illuminate the fin.', ar: 'يضيء مصباحا الشعار على الموازن الأفقي الزعنفة.' })
        : L({ en: 'Both tailplane logo lamps are off.', ar: 'مصباحا الشعار على الموازن الأفقي مطفآن.' })}</p>
      <div className="circuit-options">
        <button type="button" className="chip" onClick={() => locate('light-logo-left', null, true)}>
          {L({ en: 'Left logo lamp', ar: 'مصباح الشعار الأيسر' })}
        </button>
        <button type="button" className="chip" onClick={() => locate('light-logo-right', null, true)}>
          {L({ en: 'Right logo lamp', ar: 'مصباح الشعار الأيمن' })}
        </button>
      </div>
    </>}
  </div>
}

const switchedLights = {
  beacon: {
    name: 'BEACON',
    on: {
      en: 'The separate 103VU relays feed the upper and lower power supply units. Their synchronization link times the red beacons with the white strobes when the strobes are enabled.',
      ar: 'تغذّي مرحّلات 103VU المنفصلة وحدتي التغذية للمنارتين العلوية والسفلية. وتنسّق وصلة التزامن الوميض الأحمر مع الأضواء البيضاء عندما تكون مفعّلة.',
    },
    off: {
      en: 'Both red beacons are off. The white strobes retain their own STROBE switch and logic.',
      ar: 'المنارتان الحمراوان مطفأتان. وتظل أضواء الوميض البيضاء خاضعة لمفتاح STROBE ومنطق تشغيلها المستقل.',
    },
    outputs: [
      ['light-beacon-upper', { en: 'Crown beacon', ar: 'منارة أعلى البدن' }],
      ['light-beacon-lower', { en: 'Belly beacon', ar: 'منارة أسفل البدن' }],
    ],
  },
  scan: {
    name: 'WING',
    on: {
      en: 'Relay 2LX connects AC BUS 1 to the left lamp and AC BUS 2 to the right lamp. Each lights its own wing leading edge and engine intake for a visual ice check.',
      ar: 'يوصّل المرحّل 2LX قضيب AC BUS 1 بالمصباح الأيسر وقضيب AC BUS 2 بالمصباح الأيمن. ويضيء كل مصباح الحافة الأمامية لجناحه ومدخل محركه لمعاينة تراكم الجليد.',
    },
    off: { en: 'Both wing and engine scan lamps are off.', ar: 'مصباحا فحص الجناحين والمحركين مطفآن.' },
    outputs: [
      ['light-scan-left', { en: 'Left scan lamp', ar: 'مصباح الفحص الأيسر' }],
      ['light-scan-right', { en: 'Right scan lamp', ar: 'مصباح الفحص الأيمن' }],
    ],
  },
} as const

function SwitchedLights({ circuit }: { circuit: keyof typeof switchedLights }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [on, setOn] = useLessonState(circuit, false)
  const lights = switchedLights[circuit]

  return <div className="exterior-light-lesson" data-lesson={circuit}>
    <fieldset>
      <legend><bdi>{lights.name}</bdi></legend>
      <div className="circuit-options" dir="ltr">
        <button type="button" className="chip" aria-pressed={!on} onClick={() => setOn(false)}>OFF</button>
        <button type="button" className="chip" aria-pressed={on} onClick={() => setOn(true)}>ON</button>
      </div>
    </fieldset>
    <p className="circuit-result" role="status" aria-atomic="true">{L(on ? lights.on : lights.off)}</p>
    <div className="circuit-options">
      {lights.outputs.map(([id, label]) => <button type="button" className="chip" key={id}
        onClick={() => locate(id, null, true)}>{L(label)}</button>)}
    </div>
  </div>
}
