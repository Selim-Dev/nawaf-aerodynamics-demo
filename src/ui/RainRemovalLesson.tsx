import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useUi, type RainExercise } from './uiStore'

const sides = {
  left: { en: 'Captain', ar: 'القائد' },
  right: { en: 'First officer', ar: 'الضابط الأول' },
} as const

const sprayConditions = {
  enabled: { en: 'Enabled in flight', ar: 'مفعّل في الطيران' },
  inhibited: { en: 'On ground, both engines stopped', ar: 'على الأرض والمحركان متوقفان' },
  deactivated: { en: 'Deactivated installation', ar: 'تركيب معطّل' },
} as const

const wiperResult = {
  OFF: { en: 'The arm returns to its parked position.', ar: 'يعود ذراع الماسحة إلى وضع التوقف.' },
  SLOW: { en: 'The drive sweeps the arm at low speed.', ar: 'تحرّك وحدة الدفع ذراع الماسحة بسرعة منخفضة.' },
  FAST: { en: 'The drive sweeps the arm at high speed.', ar: 'تحرّك وحدة الدفع ذراع الماسحة بسرعة عالية.' },
} as const

const sideOptions = ['left', 'right'] as const
const conditionOptions = ['enabled', 'inhibited', 'deactivated'] as const
const wiperOptions = ['OFF', 'SLOW', 'FAST'] as const

export function RainRemovalLesson({ partId, firstSide }: { partId: string; firstSide: RainExercise['side'] }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const current = useUi((s) => s.rainExercises[partId])
  const exercise: RainExercise = current ?? { side: firstSide, condition: 'enabled', presses: 0, wipers: { left: 'OFF', right: 'OFF' } }
  const { side, condition, presses, wipers } = exercise
  const update = (changes: Partial<RainExercise>) => useUi.setState((s) => ({
    rainExercises: { ...s.rainExercises, [partId]: { ...exercise, ...changes } },
  }))
  const wiper = wipers[side]
  const selectedSide = L(sides[side])
  const sprayResult = presses === 0
    ? L({ en: 'Press to trace one timed dose.', ar: 'اضغط لتتبّع جرعة واحدة محددة المدة.' })
    : condition === 'enabled'
      ? L({
        en: `${selectedSide}: the timed valve sends one dose to the onside nozzle for each press. Doses in this example: ${presses}.`,
        ar: `${selectedSide}: يرسل الصمام المؤقت جرعة واحدة إلى الفوهة على الجهة نفسها عند كل ضغطة. عدد الجرعات في هذا المثال: ${presses}.`,
      })
      : condition === 'inhibited'
        ? L({ en: 'The ground inhibit keeps the timed valve closed.', ar: 'يُبقي منع التشغيل على الأرض الصمام المؤقت مغلقًا.' })
        : L({ en: 'The bottle is removed and the circuit is isolated. The wipers are still available.', ar: 'العبوة منزوعة والدائرة معزولة. تظل الماسحتان متاحتين.' })

  return <div className="exterior-light-lesson" data-lesson="rain-removal">
    <fieldset>
      <legend>{L({ en: 'Windshield', ar: 'الزجاج الأمامي' })}</legend>
      <div className="circuit-options">
        {sideOptions.map((option) => <button type="button" className="chip" key={option}
          aria-pressed={side === option} onClick={() => update({ side: option, presses: 0 })}>{L(sides[option])}</button>)}
      </div>
    </fieldset>
    <fieldset>
      <legend><bdi>WIPER</bdi></legend>
      <div className="circuit-options" dir="ltr">
        {wiperOptions.map((option) => <button type="button" className="chip" key={option}
          aria-pressed={wiper === option} onClick={() => update({ wipers: { ...wipers, [side]: option } })}>{option}</button>)}
      </div>
      <div className="lesson-output">
        <p className="circuit-result" data-result="wiper" role="status" aria-atomic="true">{L(wiperResult[wiper])}</p>
        <div className="circuit-options">
          <button type="button" className="chip" onClick={() => locate(`wiper-${side}`, null, true)}>
            {L({ en: 'Wiper arm', ar: 'ذراع الماسحة' })}
          </button>
          <button type="button" className="chip" onClick={() => locate(`wiper-drive-${side}`, 'cabin', true)}>
            {L({ en: 'Motor converter', ar: 'محرك الماسحة ومحوّل الحركة' })}
          </button>
        </div>
      </div>
    </fieldset>
    <fieldset>
      <legend>{L({ en: 'Spray system condition', ar: 'حالة نظام الرش' })}</legend>
      <div className="circuit-options">
        {conditionOptions.map((option) => <button type="button" className="chip" key={option}
          aria-pressed={condition === option} onClick={() => update({ condition: option, presses: 0 })}>
          {L(sprayConditions[option])}
        </button>)}
      </div>
      <div className="lesson-output">
        <button type="button" className="chip" onClick={() => update({ presses: presses + 1 })}><bdi>RAIN RPLNT</bdi></button>
        <p className="circuit-result" data-result="spray" role="status" aria-atomic="true">{sprayResult}</p>
        <div className="circuit-options">
          <button type="button" className="chip" onClick={() => locate(`rain-valve-${side}`, 'cabin', true)}>
            {L({ en: 'Timed valve', ar: 'الصمام المؤقت' })}
          </button>
          <button type="button" className="chip" onClick={() => locate(`rain-nozzle-${side}`, 'cabin', true)}>
            {L({ en: 'Spray nozzle', ar: 'فوهة الرش' })}
          </button>
        </div>
      </div>
    </fieldset>
  </div>
}
