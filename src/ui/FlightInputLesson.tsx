import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

export function FlightInputLesson({ kind }: { kind: 'column' | 'pedals' }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [column, setColumn] = useLessonState('column', 'neutral')
  const [pedals, setPedals] = useLessonState('pedals', 'neutral')
  const wheel = kind === 'column'
  const mode = wheel ? column : pedals
  const choose = wheel ? setColumn : setPedals
  const roll = wheel && (mode === 'left' || mode === 'right')
  const effect = !wheel
    ? L({ en: 'Pedal travel commands rudder deflection. Pressing the top of a pedal is a separate brake input.',
      ar: 'تحرّك الدواسة يوجّه دفة الاتجاه. الضغط على أعلاها يعطي أمراً منفصلاً للفرامل.' })
    : roll
      ? L({ en: 'Wheel rotation commands roll through the ailerons, flaperons and spoilers.',
        ar: 'يوجّه دوران المقود حركة التدحرج عبر الجنيحات والجنيحات المدمجة بالقلابات ومفسدات الرفع.' })
      : L({ en: 'Fore-and-aft column travel commands pitch. In normal mode the elevator and stabilizer respond.',
        ar: 'تتحكم حركة العمود للأمام والخلف في ميل المقدمة. في النمط العادي يستجيب المصعد والموازن الأفقي.' })
  return <div className="exterior-light-lesson" data-lesson="flight-input">
    <fieldset>
      <legend>{wheel ? L({ en: 'Column and wheel', ar: 'العمود والمقود' }) : L({ en: 'Rudder pedals', ar: 'دواستا الاتجاه' })}</legend>
      <div className="circuit-options">
        {wheel && <>
          <button className="chip" type="button" aria-pressed={column === 'push'} onClick={() => setColumn('push')}>
            {L({ en: 'Push', ar: 'دفع' })}</button>
          <button className="chip" type="button" aria-pressed={column === 'pull'} onClick={() => setColumn('pull')}>
            {L({ en: 'Pull', ar: 'سحب' })}</button>
        </>}
        <button className="chip" type="button" aria-pressed={mode === 'left'} onClick={() => choose('left')}>
          {L({ en: 'Left', ar: 'يسار' })}</button>
        <button className="chip" type="button" aria-pressed={mode === 'right'} onClick={() => choose('right')}>
          {L({ en: 'Right', ar: 'يمين' })}</button>
        <button className="chip" type="button" aria-pressed={mode === 'neutral'} onClick={() => choose('neutral')}>
          {L({ en: 'Neutral', ar: 'محايد' })}</button>
      </div>
      <small>{L({ en: 'The motion illustrates direction. Travel is schematic.', ar: 'توضح الحركة الاتجاه ومقدارها تقريبي.' })}</small>
    </fieldset>
    <p className="circuit-result" role="status">{effect}</p>
    <div className="circuit-options">
      <button className="chip" type="button" onClick={() => locate('fc-aces', 'flight-controls', true)}>ACE</button>
      <button className="chip" type="button" onClick={() => locate('fc-pfcs', 'flight-controls', true)}>PFC</button>
      <button className="chip" type="button" onClick={() => locate(!wheel ? 'rudder' : roll ? 'ailerons' : 'elevators', null, true)}>
        {!wheel ? L({ en: 'Rudder', ar: 'دفة الاتجاه' }) : roll ? L({ en: 'Ailerons', ar: 'الجنيحات' }) : L({ en: 'Elevators', ar: 'المصاعد' })}
      </button>
      <button className="chip" type="button" onClick={() => locate('deck-fctl-synoptic', 'flight-controls', true)}>FCTL</button>
    </div>
  </div>
}
