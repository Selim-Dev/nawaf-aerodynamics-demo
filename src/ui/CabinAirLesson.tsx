import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

const functions = [
  { en: 'Supply more air through the packs', ar: 'زيادة تدفق الهواء عبر وحدات التكييف' },
  { en: 'Warm one cabin zone', ar: 'تدفئة منطقة واحدة من المقصورة' },
  { en: 'Regulate cabin pressure', ar: 'تنظيم ضغط المقصورة' },
] as const
const equipment = [
  { en: 'Pack flow', ar: 'تدفق وحدة التكييف' },
  { en: 'Zone trim', ar: 'ضبط حرارة المنطقة' },
  { en: 'Outflow', ar: 'تصريف الهواء' },
] as const

type Target = [string, string, string, 'cabin' | 'air']
type Example = { en: string; ar: string; targets: Target[] }

// Source scope on each example keeps the A330 classic system comparison
// separate from the installed A330neo control labels.
const airbus: Example[] = [
  {
    en: 'PACK FLOW on 225VU has LO, AUTO and HI settings. The classic diagram shows flow control upstream of the packs.',
    ar: 'لمفتاح PACK FLOW على 225VU أوضاع LO وAUTO وHI. يبيّن رسم الطراز الكلاسيكي التحكم في التدفق قبل وحدتَي التكييف.',
    targets: [['deck-air-pack-flow', 'PACK FLOW', 'PACK FLOW', 'cabin'], ['air-classic-pack-flow-valves', 'Classic flow valves', 'صمامات التدفق الكلاسيكية', 'air']],
  },
  {
    en: 'CABIN sets the temperature demand. In the classic comparison, the area 1 trim valve adds hot air downstream of the mixer. Follow it to the forward outlet and COND indication.',
    ar: 'يحدد مفتاح CABIN الحرارة المطلوبة. في مقارنة الطراز الكلاسيكي يضيف صمام المنطقة الأولى هواءً ساخناً بعد الخلاط. تتبّع المسار إلى المخرج الأمامي وبيان COND.',
    targets: [['deck-air-cabin-temp', 'CABIN', 'CABIN', 'cabin'], ['air-classic-trim-supply', 'Hot air', 'الهواء الساخن', 'air'], ['air-classic-area-one-trim-valve', 'Area 1 valve', 'صمام المنطقة الأولى', 'air'], ['air-classic-area-one-outlet', 'Outlet', 'المخرج', 'air'], ['air-classic-cond-area-one', 'COND', 'COND', 'air']],
  },
  {
    en: 'The classic CAB PRESS example shows two outflow valves. They regulate air leaving the pressure shell. The positions and drives are shown for comparison.',
    ar: 'يعرض مثال CAB PRESS للطراز الكلاسيكي صمامَي تصريف ينظّمان الهواء الخارج من البدن المضغوط. تُعرض المواضع وآليات التشغيل للمقارنة.',
    targets: [['air-classic-forward-outflow', 'Forward', 'الأمامي', 'air'], ['air-classic-aft-outflow', 'Aft', 'الخلفي', 'air']],
  },
]

const boeing: Example[] = [
  {
    en: 'Pack inlet valves meter supply air. On A6-ECE the lower path passes through an ozone converter. The paths join before the pack.',
    ar: 'تضبط صمامات مدخل وحدة التكييف كمية الهواء. في الطائرة A6-ECE يمرّ المسار السفلي عبر محوّل الأوزون. يلتقي المساران قبل الوحدة.',
    targets: [['deck-pack-left', 'L PACK', 'L PACK', 'air'], ['air-pack-flow-valve-left', 'Upper inlet', 'المدخل العلوي', 'air'], ['air-ozone-left', 'Ozone converter', 'محوّل الأوزون', 'air'], ['air-pack-lower-left', 'Lower inlet', 'المدخل السفلي', 'air'], ['air-pack-left', 'Left pack', 'الوحدة اليسرى', 'air']],
  },
  {
    en: 'The zone valve meters trim air into the supply duct. In the AIR illustration, zone A has a 20 °C target and a 21 °C reading. The master reference is 21 °C.',
    ar: 'يضيف صمام المنطقة هواء الضبط إلى مجرى الإمداد. يعرض مثال AIR للمنطقة A هدفاً قدره ٢٠°م وقراءة ٢١°م. المرجع الرئيسي ٢١°م.',
    targets: [['deck-cabin-temp-master', 'CABIN TEMP', 'CABIN TEMP', 'air'], ['air-zone-valve-a', 'Zone A', 'المنطقة A', 'air'], ['air-forward-supply-port', 'Forward outlet', 'المخرج الأمامي', 'air'], ['deck-air-zone-readout', 'AIR', 'AIR', 'air']],
  },
  {
    en: 'Separate forward and aft outflow valves regulate the air leaving the cabin. Compare their controls with the pack switches on the supply side.',
    ar: 'ينظّم صمامَا التصريف الأمامي والخلفي الهواء الخارج من المقصورة. قارن مفاتيحهما بمفاتيح وحدات التكييف على جهة الإمداد.',
    targets: [['deck-outflow-forward', 'FWD control', 'التحكم الأمامي', 'air'], ['air-outflow-forward', 'FWD valve', 'الصمام الأمامي', 'air'], ['deck-outflow-aft', 'AFT control', 'التحكم الخلفي', 'air'], ['air-outflow-aft', 'AFT valve', 'الصمام الخلفي', 'air']],
  },
]

export function CabinAirLesson({ aircraft }: { aircraft: 'a330' | 'b777' }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [{ question, answer }, set] = useLessonState(aircraft, { question: 1, answer: null })
  const examples = aircraft === 'a330' ? airbus : boeing
  return <div className="exterior-light-lesson" data-lesson="cabin-air">
    <fieldset>
      <legend>{L({ en: 'What needs to change?', ar: 'ما المطلوب تغييره؟' })}</legend>
      <div className="circuit-options">
        {functions.map((item, i) => <button type="button" key={i} className="chip" aria-pressed={question === i}
          onClick={() => set({ question: i, answer: null })}>{L(item)}</button>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>{L({ en: 'Choose the matching function', ar: 'اختر الوظيفة المناسبة' })}</legend>
      <div className="circuit-options">
        {equipment.map((item, i) => <button type="button" key={i} className="chip" aria-pressed={answer === i}
          onClick={() => set({ question, answer: i })}>{L(item)}</button>)}
      </div>
    </fieldset>
    {answer !== null && <p className="circuit-result" role="status">
      <strong>{answer === question ? L({ en: 'Correct. ', ar: 'صحيح. ' }) : L({ en: 'Try again. ', ar: 'حاول مجدداً. ' })}</strong>
      {L(examples[answer])}</p>}
    {answer === question && <div className="circuit-options">
      {examples[question].targets.map(([id, en, ar, layer]) => <button type="button" key={id} className="chip"
        onClick={() => locate(id, layer, true)}>{L({ en, ar })}</button>)}
    </div>}
  </div>
}
