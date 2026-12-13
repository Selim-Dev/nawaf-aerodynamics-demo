import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// Boeing D5D pp.72, 74, 80. Each row lists the power cards in A–F order.
// A slat's temperature sensor stays put when comparing other powered zones.
const pairs = [
  { left: 2, right: 11, cards: [22, 23, 24, 19, 20, 21], sensors: ['2D', '11E'] },
  { left: 3, right: 10, cards: [10, 11, 12, 7, 8, 9], sensors: ['3C', '10F'] },
  { left: 4, right: 9, cards: [16, 17, 18, 13, 14, 15], sensors: ['4D', '9A'] },
  { left: 5, right: 8, cards: [4, 5, 6, 1, 2, 3], sensors: ['5C', '8F'] },
]
const zones = ['A', 'B', 'C', 'D', 'E', 'F']

export function WingHeatLesson({ initial }: { initial: number }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [choice, set] = useLessonState('wingHeat', initial)
  const pair = pairs.find((p) => p.cards.includes(choice))!
  const zone = pair.cards.indexOf(choice)
  const mat = Math.floor(zone / 2)
  const station = [
    { en: 'Outboard mat', ar: 'الحصيرة الخارجية' },
    { en: 'Centre mat', ar: 'الحصيرة الوسطى' },
    { en: 'Inboard mat', ar: 'الحصيرة الداخلية' },
  ][mat]
  const jump = (id: string, label: string) =>
    <button type="button" key={id} className="chip" onClick={() => locate(id, 'air', true)}><bdi>{label}</bdi></button>
  return <div className="exterior-light-lesson" data-lesson="wing-heat">
    <fieldset>
      <legend>{L({ en: 'Heated slats · left / right', ar: 'الشرائح المسخّنة · اليسرى / اليمنى' })}</legend>
      <div className="circuit-options" dir="ltr">
        {pairs.map((p) => <button type="button" className="chip" key={p.left}
          aria-pressed={pair === p} onClick={() => set(p.cards[zone])}>{p.left} / {p.right}</button>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>{L({ en: 'Powered zone', ar: 'منطقة التسخين' })}</legend>
      <div className="heat-mats" dir="ltr">
        {zones.map((letter, i) => <button type="button" className="chip" key={letter}
          aria-pressed={i === zone} onClick={() => set(pair.cards[i])}>{letter}</button>)}
      </div>
    </fieldset>
    <p className="circuit-result" role="status">{L(station)} · <bdi>WIPCU {choice} → {pair.left}{zones[zone]} + {pair.right}{zones[zone]}</bdi></p>
    <div className="circuit-options">
      {jump('wips-zone-card-' + choice, L({ en: 'See both heated zones', ar: 'عرض منطقتَي التسخين' }))}
    </div>
    <small>{L({ en: 'Temperature sensors on these two slats stay in the zones below.', ar: 'تبقى مجسّات حرارة هاتين الشريحتين في المنطقتين التاليتين.' })}</small>
    <div className="circuit-options" dir="ltr">
      {pair.sensors.map((sensor, i) => jump(`air-${i ? 'right' : 'left'}-slat-${i ? pair.right : pair.left}-zone-${sensor.toLowerCase()}`, sensor))}
    </div>
    {pair.left === 2 && <div className="circuit-options">
      {jump('wips-slat-2-heater-power', L({ en: '235 V supply', ar: 'تغذية ٢٣٥ فولت' }))}
      {jump('wips-slat-2-temperature-return', L({ en: 'Sensor return', ar: 'إشارة المجسّ' }))}
      {jump('air-left-slat-2-connector', L({ en: 'Cove connector', ar: 'موصل التجويف' }))}
    </div>}
  </div>
}
