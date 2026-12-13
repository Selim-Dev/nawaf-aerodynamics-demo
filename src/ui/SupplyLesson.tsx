import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

const supplies = {
  left: { unit: 'L', feeds: ['L1'], secondary: 'L MAIN DC', bus: 'elec-left-main-dc' },
  centre: { unit: 'C', feeds: ['L2', 'R2'], secondary: 'CAPT FLT INST', bus: 'elec-capt-instruments' },
  right: { unit: 'R', feeds: ['R1'], secondary: 'R MAIN DC', bus: 'elec-right-main-dc' },
}
type Supply = keyof typeof supplies

/** Boeing 777 FCOM 6.20.11–12. Compare power paths without imposing
 * a transfer order or a battery endurance on the source diagram. */
export function SupplyLesson({ initial }: { initial: Supply | 'batteries' }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [side, choose] = useLessonState('supply', initial === 'batteries' ? 'centre' : initial)
  const [secondary, compare] = useLessonState('secondary', false)
  const [apu, toggle] = useLessonState('apu', false)
  const button = (id: string, label: string) => <button key={id} type="button" className="chip" onClick={() => locate(id, 'electrical', true)}>
    <bdi>{label}</bdi>
  </button>
  const { unit, feeds, bus, secondary: name } = supplies[side]
  if (initial === 'batteries') return <div className="exterior-light-lesson" data-lesson="battery-path">
    <fieldset>
      <legend>{L({ en: 'Follow the DC connection', ar: 'تتبّع وصلة التيار المستمر' })}</legend>
      <div className="circuit-options" dir="ltr">
        <button type="button" className="chip" aria-pressed={!apu} onClick={() => toggle(false)}>MAIN BAT</button>
        <button type="button" className="chip" aria-pressed={apu} onClick={() => toggle(true)}>APU BAT</button>
      </div>
    </fieldset>
    <p className="circuit-result" role="status">{apu
      ? L({ en: 'The APU charger and battery share the APU battery bus. Trace the supply to the APU starter.', ar: 'تتصل بطارية وحدة الطاقة المساعدة وشاحنها بقضيب واحد. تتبّع التغذية حتى بادئ تشغيل الوحدة.' })
      : L({ en: 'The main battery and charger share the hot battery bus. It can back up the left and centre flight-control supplies.', ar: 'تشترك البطارية الرئيسية وشاحنها في قضيب البطارية الدائم التغذية. يوفر القضيب تغذية احتياطية لوحدتَي التحكم اليسرى والوسطى.' })}</p>
    <div className="circuit-options">
      {button(apu ? 'elec-apu-charger' : 'elec-main-charger', L({ en: 'Charger', ar: 'الشاحن' }))}
      {button(apu ? 'elec-apu-battery' : 'elec-main-battery', L({ en: 'Battery', ar: 'البطارية' }))}
      {button(apu ? 'elec-apu-battery-bus' : 'elec-hot-battery-bus', apu ? 'APU BATTERY BUS' : 'HOT BATTERY BUS')}
      {apu ? button('elec-apu-starter', L({ en: 'APU starter', ar: 'بادئ تشغيل الوحدة' })) : button('elec-psas', 'PSA')}
    </div>
  </div>
  return <div className="exterior-light-lesson" data-lesson="psa">
    <fieldset>
      <legend>{L({ en: 'Flight-control supply', ar: 'تغذية التحكم في الطيران' })}</legend>
      <div className="circuit-options" dir="ltr">
        {(Object.keys(supplies) as Supply[]).map((key) => <button className="chip" type="button" key={key}
          aria-pressed={side === key} onClick={() => choose(key)}>{supplies[key].unit} PSA</button>)}
      </div>
    </fieldset>
    <div className="circuit-options">
      <button type="button" className="chip" aria-pressed={!secondary} onClick={() => compare(false)}>PMG</button>
      <button type="button" className="chip" aria-pressed={secondary} onClick={() => compare(true)}>
        {L({ en: 'PMG unavailable', ar: 'انقطاع تغذية PMG' })}</button>
    </div>
    <p className="circuit-result" role="status">{secondary
      ? L({ en: `${name} supplies secondary DC power. A dedicated battery covers brief transfers.`,
          ar: `يوفر ${name} التغذية الثانوية بالتيار المستمر. تتولى بطارية مخصصة التغذية خلال فترات الانتقال القصيرة.` })
      : L({ en: `The ${unit} PSA converts variable-frequency AC from PMG ${feeds.join(' / ')} to DC for its flight-control bus.`,
          ar: `تحوّل وحدة ${unit} PSA التيار المتردد متغير التردد من PMG ${feeds.join(' / ')} إلى تيار مستمر لقضيب التحكم الخاص بها.` })}</p>
    <div className="circuit-options" dir="ltr">
      {secondary ? button(bus, name) : feeds.map((feed) => button('elec-fcdc-feed-' + feed.toLowerCase(), 'PMG ' + feed))}
      {button('elec-fcdc-psa-' + side, unit + ' PSA')}
      {button('elec-bus-fctl-' + side, unit + ' FCTL')}
    </div>
    {secondary && <>
      <small>{side === 'right'
        ? L({ en: 'The right PSA has no hot battery bus backup.', ar: 'لا يتصل قضيب البطارية الدائم التغذية بالوحدة اليمنى.' })
        : L({ en: 'The hot battery bus provides an additional backup.', ar: 'يوفر قضيب البطارية الدائم التغذية مصدراً احتياطياً إضافياً.' })}</small>
      <div className="circuit-options">
        {button('elec-bridge-' + side, L({ en: 'Transfer battery', ar: 'بطارية الانتقال' }))}
        {side !== 'right' && button('elec-hot-battery-bus', 'HOT BATTERY BUS')}
      </div>
    </>}
  </div>
}
