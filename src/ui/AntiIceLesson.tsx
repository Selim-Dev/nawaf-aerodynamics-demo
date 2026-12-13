import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// Boeing D632W001-PIA Rev 47 §§3.10.1–3 and 3.20.1–4.
// Preset examples assume normal in-flight pressure and no takeoff inhibit.
const examples = {
  clear: {
    name: { en: '0 cycles', ar: 'صفر' },
    result: { en: 'Start in clear air. No ice has been detected and all four valves are closed.', ar: 'البداية في هواء صافٍ. لم يُكتشف جليد والصمامات الأربعة مغلقة.' },
  },
  engine: {
    name: { en: '2 cycles', ar: 'دورتان' },
    result: { en: 'Two cycles of ice accumulation and removal on the probes trigger engine protection. Each inlet receives air from its own engine.', ar: 'تبدأ حماية المحركين بعد دورتين من تراكم الجليد على المجسّات وإزالته. يتلقى كل مدخل الهواء من محركه.' },
  },
  wing: {
    name: { en: '10 cycles', ar: '١٠ دورات' },
    result: { en: 'After ten cycles, the wing valves also open. Follow WAI to the pneumatic duct and EAI to each engine’s separate supply.', ar: 'بعد عشر دورات يفتح صماما الجناحين أيضاً. تتبّع WAI إلى مجرى الهواء وEAI إلى مصدر كل محرك المستقل.' },
  },
  leak: {
    name: { en: 'Left inlet leak', ar: 'تسرّب المدخل الأيسر' },
    result: { en: 'With both systems active, a detected left engine anti-ice duct leak closes its valve. L EAI disappears even though its selector stays in AUTO.', ar: 'عند عمل النظامين يغلق صمام المحرك الأيسر عند كشف تسرّب في مجرى مكافحة الجليد الخاص به. يختفي EAI الأيسر ويبقى مفتاحه على AUTO.' },
  },
  delay: {
    name: { en: '1 min clear', ar: 'دقيقة بلا جليد' },
    result: { en: 'After ten cycles, detection stops. Both systems stay on during the three-minute delay to avoid repeated switching.', ar: 'بعد عشر دورات يتوقف كشف الجليد. يستمر النظامان في العمل خلال مهلة الدقائق الثلاث لتفادي تكرار الفصل والتشغيل.' },
  },
  ended: {
    name: { en: '3 min clear', ar: '٣ دقائق بلا جليد' },
    result: { en: 'Three minutes without further detection have elapsed. The valves close and the green indications disappear.', ar: 'مضت ثلاث دقائق دون كشف جليد جديد. تُغلق الصمامات وتختفي المؤشرات الخضراء.' },
  },
}

const paths = [
  ['L EAI', 'ice-valve-left'], ['R EAI', 'ice-valve-right'],
  ['L WAI', 'wai-valve-left'], ['R WAI', 'wai-valve-right'],
] as const

export function AntiIceLesson() {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [example, set] = useLessonState('icing', 'engine')
  const engine = example !== 'clear' && example !== 'ended'
  const wing = engine && example !== 'engine'
  const open = [engine && example !== 'leak', engine, wing, wing]
  return <div className="exterior-light-lesson" data-lesson="ice">
    <fieldset>
      <legend>{L({ en: 'AUTO in cruise · normal bleed pressure', ar: 'وضع AUTO في الطيران المستوي مع ضغط هواء طبيعي' })}</legend>
      <div className="circuit-options">
        {(Object.keys(examples) as Array<keyof typeof examples>).map((key) =>
          <button className="chip" key={key} type="button" aria-pressed={key === example}
            onClick={() => set(key)}>{L(examples[key].name)}</button>)}
      </div>
    </fieldset>
    <div className="ice-indications" dir="ltr">
      {paths.map(([label, id], i) => <button className="chip" key={id} type="button" data-open={open[i]}
        onClick={() => locate(id, 'air', true)}>
        <bdi>{label}</bdi>
        {open[i] ? L({ en: 'Open', ar: 'مفتوح' }) : L({ en: 'Closed', ar: 'مغلق' })}
      </button>)}
    </div>
    <p className="circuit-result" role="status">{L(examples[example].result)}</p>
    <small>{L({ en: 'Green indicates an open valve. Select a valve to follow its branch. Each example starts independently.', ar: 'يشير اللون الأخضر إلى فتح الصمام. اختر صماماً لتتبّع فرعه. يبدأ كل مثال بشكل مستقل.' })}</small>
  </div>
}
