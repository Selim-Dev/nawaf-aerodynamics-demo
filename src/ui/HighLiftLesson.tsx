import { useLessonState } from './uiStore'
import { useL } from '../i18n/useT'
import { useStore } from '../store'

type HighLiftSurface = 'slat' | 'flap'

const companionMotor = {
  slat: { en: 'Blue motor', ar: 'محرك الدائرة الزرقاء' },
  flap: { en: 'Yellow motor', ar: 'محرك الدائرة الصفراء' },
}

const singleMotorResult = {
  slat: {
    en: 'The pressure-off brake holds the Green motor shaft. The Blue motor drives both wings at half speed through the differential.',
    ar: 'تُمسك فرامل فقد الضغط عمود محرك الدائرة الخضراء. ويحرّك محرك الدائرة الزرقاء الجناحين بنصف السرعة عبر علبة التروس التفاضلية.',
  },
  flap: {
    en: 'The pressure-off brake holds the Green motor shaft. The Yellow motor drives both wings at half speed through the differential.',
    ar: 'تُمسك فرامل فقد الضغط عمود محرك الدائرة الخضراء. ويحرّك محرك الدائرة الصفراء الجناحين بنصف السرعة عبر علبة التروس التفاضلية.',
  },
}

export function HighLiftLesson({ surface }: { surface: HighLiftSurface }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [green, setGreen] = useLessonState(surface, true)
  const inspect = (component: string) => locate(`fc-${surface}-${component}`, 'flight-controls', true)

  return <div className="exterior-light-lesson" data-lesson="high-lift">
    <fieldset>
      <legend>{L({ en: 'Extension example', ar: 'مثال على مدّ السطح' })}</legend>
      <div className="circuit-options">
        <button type="button" className="chip" aria-pressed={green} onClick={() => setGreen(true)}>
          {L({ en: 'Both feeds available', ar: 'التغذيتان متاحتان' })}
        </button>
        <button type="button" className="chip" aria-pressed={!green} onClick={() => setGreen(false)}>
          {L({ en: 'Green pressure lost', ar: 'فقد ضغط الدائرة الخضراء' })}
        </button>
      </div>
    </fieldset>
    <p className="circuit-result" role="status" aria-atomic="true">{L(green ? {
      en: 'The two hydraulic motors turn the differential together. Its output drives the transmission to both wings.',
      ar: 'يدير المحركان الهيدروليكيان علبة التروس التفاضلية معًا. ويشغّل خرجها منظومة نقل الحركة إلى الجناحين.',
    } : singleMotorResult[surface])}</p>
    <div className="circuit-options">
      <button type="button" className="chip" onClick={() => inspect('green-motor')}>
        {L({ en: 'Green motor', ar: 'محرك الدائرة الخضراء' })}
      </button>
      <button type="button" className="chip" onClick={() => inspect('companion-motor')}>
        {L(companionMotor[surface])}
      </button>
      <button type="button" className="chip" onClick={() => inspect('transmission')}>
        {L({ en: 'Wing transmission', ar: 'منظومة نقل الحركة إلى الجناحين' })}
      </button>
    </div>
  </div>
}
