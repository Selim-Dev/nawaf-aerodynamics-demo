import { useLessonState } from './uiStore'
import { useL } from '../i18n/useT'
import { useStore } from '../store'

type Side = 'left' | 'right'
const positions = ['ON', 'OFF', 'RETRACT'] as const

// Settled examples from SA33 pp.24–25. OFF shows a lamp already extended by ON.
const examples = {
  ON: {
    part: 'illuminated',
    feedback: { en: 'Fully extended. The extension contact enables the lamp.', ar: 'ممتد بالكامل. تتيح ملامسة نهاية الامتداد تشغيل المصباح.' },
  },
  OFF: {
    part: 'extended',
    feedback: { en: 'Extended and dark after moving from ON to OFF.', ar: 'يبقى المصباح ممتدًا ومطفأً بعد الانتقال من ON إلى OFF.' },
  },
  RETRACT: {
    part: 'stowed',
    feedback: { en: 'Stowed and dark at the end of retraction.', ar: 'مسحوب ومطفأ عند اكتمال السحب.' },
  },
} as const

export function LandingLightLesson({ firstSide }: { firstSide: Side }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [settings, setSettings] = useLessonState('landing', { left: 'RETRACT', right: 'RETRACT' })
  const sides: Side[] = firstSide === 'left' ? ['left', 'right'] : ['right', 'left']
  const memo = settings.left !== 'RETRACT' || settings.right !== 'RETRACT'

  return <div className="exterior-light-lesson" data-lesson="landing-light">
    {sides.map((side) => {
      const example = examples[settings[side]]
      return <fieldset key={side}>
        <legend><bdi>{side === 'left' ? 'LAND L · AC BUS 1' : 'LAND R · AC BUS 2'}</bdi></legend>
        <div className="circuit-options" dir="ltr">
          {positions.map((position) => <button type="button" className="chip" key={position}
            aria-pressed={settings[side] === position} onClick={() => setSettings({ ...settings, [side]: position })}>
            {position}
          </button>)}
        </div>
        <div className="lesson-output">
          <small role="status">{L(example.feedback)}</small>
          <button type="button" className="chip" onClick={() => locate(`landing-${side}-${example.part}`, 'electrical', true)}>
            {side === 'left'
              ? L({ en: 'Inspect left lamp', ar: 'افحص المصباح الأيسر' })
              : L({ en: 'Inspect right lamp', ar: 'افحص المصباح الأيمن' })}
          </button>
        </div>
      </fieldset>
    })}
    <div className="lesson-output">
      <p className="circuit-result" role="status" aria-atomic="true">
        {memo ? <><bdi className="landing-memo">LDG LT</bdi> · {L({ en: 'at least one lamp is extended', ar: 'مصباح واحد على الأقل ممتد' })}</>
          : L({ en: 'EWD memo clear. Both lamps are stowed.', ar: 'رسالة شاشة EWD غير ظاهرة لأن المصباحين مسحوبان.' })}
      </p>
    </div>
  </div>
}
