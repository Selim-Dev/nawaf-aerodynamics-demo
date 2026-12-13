import { trimLinks } from './trimFeed'
import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

type Link = readonly [string, string, string, 'fuel' | 'electrical' | 'ground' | 'cabin']
type Scenario = [string, string, string, string, string, string]
interface Exercise {
  source: string
  prompt: { en: string; ar: string }
  examples: Scenario[]
  links: readonly Link[]
}

const exercises = {
  request: {
    source: 'A330-800/900 · SCG 28.25.121 · 232–233',
    prompt: {
      en: 'With the cockpit option fitted, which station requested fuel? The 198DB drawing stays fixed.',
      ar: 'مع تجهيز خيار قمرة القيادة، أي محطة طلبت الوقود؟ يبقى رسم لوحة 198DB ثابتاً.',
    },
    examples: [
      ['External panel','اللوحة الخارجية','CKPT dark','CKPT مطفأ',
        'The ground panel sets the target. PRESELECTED shows the requested total and ACTUAL shows fuel on board.',
        'تحدّد اللوحة الأرضية الكمية المطلوبة في نافذة PRESELECTED. وتعرض ACTUAL الوقود الموجود على الطائرة.'],
      ['Cockpit + FMS','القمرة مع إشارة FMS','CKPT illuminated','CKPT مضاء',
        'The cockpit request uses the FMS block fuel signal. The upper light identifies where the request began. END is separate.',
        'يستخدم طلب القمرة إشارة إجمالي وقود الرحلة من FMS. يحدّد الضوء العلوي مصدر الطلب. أما END فمؤشر مستقل.'],
      ['Cockpit without FMS signal','القمرة دون إشارة FMS','Cockpit request unavailable','يتعذّر الطلب من القمرة',
        'Without the block fuel signal the cockpit cannot initiate refuelling. The external panel is a separate request source.',
        'لا يمكن بدء التزوّد من القمرة دون إشارة إجمالي الوقود. ويمكن إصدار الطلب من اللوحة الخارجية بصورة مستقلة.'],
    ],
    links: [
      ['fuel-refuel-ckpt','CKPT','CKPT','fuel'],
      ['fuel-refuel-preselected','PRESELECTED','PRESELECTED','fuel'],
      ['fuel-refuel-actual','ACTUAL','ACTUAL','fuel'],
      ['fuel-refuel-panel','198DB','198DB','fuel'],
    ],
  },
  trim: {
    source: 'A330-200 · NT28 · 195–196',
    prompt: {
      en: 'Classic comparison. The trim tank is filling and the aft pump supplies the running APU. What changes when gallery pressure drops?',
      ar: 'مقارنة بالطراز الكلاسيكي. يجري ملء خزان الموازنة والمضخة الخلفية تغذّي وحدة الطاقة المساعدة العاملة. ماذا يحدث عند انخفاض ضغط المجرى؟',
    },
    examples: [
      ['Filling','أثناء الملء','Aft pump supplies the APU','التغذية من المضخة الخلفية',
        'The one-way restrictor limits flow towards the trim tank. The isolation valve downstream is a separate device.',
        'يحدّ المحدّد أحادي الاتجاه من التدفق نحو خزان الموازنة. ويوجد بعده صمام عزل مستقل.'],
      ['Below 6 psi','أقل من 6 psi','Trim filling pauses','تتوقف تعبئة خزان الموازنة مؤقتاً',
        'The low-pressure switch detects the drop. The trim line is isolated and the forward pump supplies the APU while pressure is low.',
        'يرصد مفتاح الضغط المنخفض الهبوط. يُعزل خط الموازنة وتغذّي المضخة الأمامية وحدة الطاقة المساعدة طوال فترة انخفاض الضغط.'],
      ['Pressure restored','استعادة الضغط','Low-pressure condition cleared','زوال حالة الضغط المنخفض',
        'The temporary interruption ends. This event is separate from releasing residual pressure into the right inner tank after refuelling.',
        'ينتهي التوقف المؤقت. وهذه الحالة مستقلة عن تفريغ الضغط المتبقي إلى الخزان الداخلي الأيمن بعد التزوّد.'],
    ],
    links: trimLinks,
  },
  warning: {
    source: 'A330-800/900 · SCG 24.40.107 · 164–165',
    prompt: {
      en: 'Optional battery warning, silent example with fixed panel images. External A has just been disconnected. Compare the conditions for the mechanical horn.',
      ar: 'تحذير البطارية الاختياري في عرض صامت بصور ثابتة. فُصلت التغذية الخارجية A للتو. قارن شروط تشغيل البوق الميكانيكي.',
    },
    examples: [
      ['Batteries only','البطاريات فقط','Horn sounds','يعمل البوق',
        'With no generator running and the batteries connected, removing external A triggers the warning.',
        'عند توقف جميع المولدات وبقاء البطاريات موصولة يؤدي فصل المصدر الخارجي A إلى تشغيل التحذير.'],
      ['Generator running','مولّد يعمل','No discharge warning','لا تحذير من التفريغ',
        'A running generator excludes this particular warning when external A is removed.',
        'وجود مولّد يعمل يمنع هذا التحذير عند فصل التغذية الخارجية A.'],
      ['Batteries off','البطاريات مفصولة','No discharge warning','لا تحذير من التفريغ',
        'With batteries disconnected, the condition for this horn is absent.',
        'عندما تكون البطاريات مفصولة لا يتحقق شرط تشغيل البوق.'],
      ['After 5 minutes','بعد ٥ دقائق','Horn stops automatically','يتوقف البوق تلقائياً',
        'In the battery-only example the warning times out even if the batteries are still connected. Silence alone cannot establish battery state.',
        'في مثال البطاريات وحدها يتوقف التحذير ولو بقيت موصولة. لا يكفي الصمت لمعرفة حالة البطاريات.'],
    ],
    links: [
      ['elec-ext-power','121EL','121EL','electrical'],
      ['elec-ext-a-avail','925VU · A AVAIL','925VU · A AVAIL','ground'],
      ['deck-ext-power-a','EXT A','EXT A','cabin'],
      ['elec-batteries','Batteries','البطاريات','electrical'],
      ['battery-1-forward-avionics','BAT 1','BAT 1','electrical'],
      ['battery-2-forward-avionics','BAT 2','BAT 2','electrical'],
    ],
  },
} satisfies Record<string, Exercise>

type ExerciseId = keyof typeof exercises
const byPart = new Map<string, ExerciseId>()
for (const key of Object.keys(exercises) as ExerciseId[]) {
  for (const [id] of exercises[key].links) byPart.set(id, key)
}

export function serviceExercise(id: string) {
  return byPart.get(id)
}

export function A330ServiceLesson({ id, exercise }: { id: string; exercise: ExerciseId }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [choices, setChoices] = useLessonState('a330Service', { request: 0, trim: 0, warning: 0 })
  const { source, prompt, examples, links } = exercises[exercise]
  const index = choices[exercise]
  const [, , title, titleAr, body, bodyAr] = examples[index]
  return <div className="exterior-light-lesson" data-lesson={exercise}>
    <small dir="ltr">{source}</small>
    <fieldset>
      <legend>{L(prompt)}</legend>
      <div className="circuit-options">
        {examples.map(([en, ar], i) => <button type="button" key={en} className="chip"
          aria-pressed={index === i} onClick={() => setChoices({ ...choices, [exercise]: i })}>{L({ en, ar })}</button>)}
      </div>
    </fieldset>
    <div role="status" className="circuit-result">
      <strong>{L({ en: title, ar: titleAr })}</strong>
      <p>{L({ en: body, ar: bodyAr })}</p>
    </div>
    <div className="circuit-options">
      {links.map(([key, en, ar, system]) => key !== id && <button type="button" className="chip" key={key}
        onClick={() => locate(key, system, true)}>{L({ en, ar })}</button>)}
    </div>
  </div>
}
