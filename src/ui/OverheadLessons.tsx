import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// PIA 777 FCOM §§1.30.9–10. Model the downlock condition with both lamp pairs serviceable.
export function NoseLightLesson() {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [state, set] = useLessonState('nose', { landing: false, taxi: true, locked: true })
  const pairs = [
    ['landing', 'LANDING NOSE', 'nose-landing', 'nose'],
    ['taxi', 'TAXI', 'taxi', 'taxi'],
  ] as const
  return <div className="exterior-light-lesson" data-lesson="nose">
    <fieldset>
      <legend>{L({ en: 'Nose gear', ar: 'العجلات الأمامية' })}</legend>
      <div className="circuit-options">
        {[true, false].map((locked) => <button key={String(locked)} type="button" className="chip"
          aria-pressed={state.locked === locked} onClick={() => set({ ...state, locked })}>
          {locked ? L({ en: 'Down and locked', ar: 'ممددة ومقفلة' }) : L({ en: 'No downlock', ar: 'دون قفل التمديد' })}
        </button>)}
      </div>
    </fieldset>
    <div className="circuit-options" dir="ltr">
      {pairs.map(([key, label]) => <button key={key} type="button" className="chip"
        aria-pressed={state[key]} onClick={() => set({ ...state, [key]: !state[key] })}>
        {label} · {state[key] ? 'ON' : 'OFF'}
      </button>)}
    </div>
    <small>{L({ en: 'Looking aft from in front of the aircraft. Select a lens to see its mount.', ar: 'من أمام الطائرة باتجاه الذيل. اختر عدسة لرؤية حاملها.' })}</small>
    <div className="nose-lamps" dir="ltr">
      {pairs.map(([key, label, fixture, control]) => <div key={key} className="nose-row">
        {(['right', 'left'] as const).map((side) => <button className="chip" key={side} type="button"
          aria-label={label + ' · ' + (side === 'right' ? 'R' : 'L')}
          onClick={() => locate(`light-${fixture}-${side}`, null, true)}>
          <span className="nose-lens" data-lit={state.locked && state[key]} />{side === 'right' ? 'R' : 'L'}
        </button>)}
        <button type="button" className="chip" onClick={() => locate('deck-light-' + control, 'cabin', true)}>{label} ↗</button>
      </div>)}
    </div>
    <p role="status" className="circuit-result">{!state.locked
      ? L({ en: 'Neither pair can illuminate until the nose gear is down and locked.', ar: 'لا يضيء أي من الزوجين حتى تتمدد العجلات الأمامية وتُقفل.' })
      : state.landing && state.taxi
        ? L({ en: 'All four lamps illuminate. Each switch commands its own pair.', ar: 'تضيء المصابيح الأربعة. لكل زوج مفتاح مستقل.' })
        : state.landing
          ? L({ en: 'Only the upper landing lamps illuminate the runway.', ar: 'يضيء مصباحا الهبوط العلويان المدرج وحدهما.' })
          : state.taxi
            ? L({ en: 'Only the lower taxi lamps light the ground ahead.', ar: 'يضيء مصباحا السير السفليان وحدهما الأرض أمام الطائرة.' })
            : L({ en: 'Both switches are off. All four lamps are dark.', ar: 'المفتاحان مغلقان والمصابيح الأربعة مطفأة.' })}</p>
  </div>
}

const modes = {
  OFF: { en: 'Stopped and stowed', ar: 'متوقفة في موضع الركن' },
  INT: { en: 'Intermittent at low speed', ar: 'متقطعة بسرعة منخفضة' },
  LOW: { en: 'Continuous at low speed', ar: 'مستمرة بسرعة منخفضة' },
  HIGH: { en: 'Continuous at high speed', ar: 'مستمرة بسرعة عالية' },
}

// PIA 777 FCOM §§3.10.3–4. Each drive has its own selector.
export function WiperLesson({ side }: { side: 'left' | 'right' }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [state, set] = useLessonState('wipers', { left: 'OFF', right: 'OFF' })
  return <div className="exterior-light-lesson" data-lesson="wipers">
    {([side, side === 'left' ? 'right' : 'left'] as const).map((id) => <fieldset key={id}>
      <legend><bdi>{id === 'left' ? 'L WIPER' : 'R WIPER'}</bdi></legend>
      <div className="circuit-options" dir="ltr">
        {(['OFF', 'INT', 'LOW', 'HIGH'] as const).map((mode) =>
          <button key={mode} type="button" className="chip" aria-pressed={state[id] === mode}
            onClick={() => set({ ...state, [id]: mode })}>{mode}</button>)}
      </div>
      <p className="circuit-result" role="status">{L(modes[state[id]])}</p>
      <div className="circuit-options">
        <button type="button" className="chip" onClick={() => locate('deck-wiper-' + id, 'cabin', true)}>
          {L({ en: 'Selector', ar: 'المفتاح' })}</button>
        <button type="button" className="chip" onClick={() => locate(`wiper-${id}-arm`, null, true)}>
          {L({ en: 'Parked arm', ar: 'الذراع المتوقفة' })}</button>
      </div>
    </fieldset>)}
  </div>
}
