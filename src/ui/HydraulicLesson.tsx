import type { Media } from '../data/schema'
import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState, useUi } from './uiStore'

// PIA 777 FCOM Rev 47 §§13.10.3–5. These are separate operator-manual examples.
export function HydraulicLesson({ partId, media }: { partId: string; media: Media[] }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [answer, select] = useLessonState('hydraulic', 'reading')
  const display = media.find(m => m.src.endsWith('/pia-hyd-indications.webp'))
  const choices = [
    ['pump', { en: 'R ENG pump', ar: 'مضخة المحرك الأيمن' }],
    ['system', { en: 'Whole right system', ar: 'النظام الأيمن بالكامل' }],
  ] as const
  const destinations = [
    ['deck-hyd-r-eng', 'R ENG'], ['deck-hyd-r-elec', 'R ELEC'],
    ['deck-hydraulic-synoptic', 'HYD'], ['deck-hydraulic-status', 'STAT'],
  ]
  return <div className="exterior-light-lesson" data-lesson="hydraulic">
    {display && <button className="chip" type="button" onClick={() => useUi.setState({
      mediaSource: display.src, figure: { src: display.src, zoom: 1, left: 0, top: 0 },
    })}>{L({ en: 'Inspect the HYD example', ar: 'افحص مثال صفحة HYD' })}</button>}
    <fieldset>
      <legend>{L({ en: 'What does the amber X in the R ENG box refer to?',
        ar: 'إلامَ تشير علامة × الكهرمانية في مربع R ENG؟' })}</legend>
      <div className="circuit-options">
        {choices.map(([id, label]) => <button type="button" key={id} className="chip" aria-pressed={answer === id}
          onClick={() => select(id)}>{L(label)}</button>)}
      </div>
    </fieldset>
    <p role="status" className="circuit-result">{answer === 'reading'
      ? L({ en: 'Compare the two right pump boxes, then read the pressure below the right reservoir.',
        ar: 'قارن مربّعَي المضختين اليمنيين ثم اقرأ الضغط أسفل الخزان الأيمن.' })
      : answer === 'pump'
        ? L({ en: 'Correct. The commanded engine pump reports low output. The right electric pump has a green flow line. The right system still reads 3,000 psi.',
          ar: 'صحيح. ضغط خرج مضخة المحرك منخفض رغم أمر التشغيل. يظهر خط أخضر عبر المضخة الكهربائية اليمنى وتظل قراءة النظام الأيمن 3000 رطل لكل بوصة مربعة.' })
        : L({ en: 'Look at the number below the reservoir. It reads 3,000 psi. A pump box describes one pump, while STAT shows the highest pump pressure in each system.',
          ar: 'اقرأ الرقم أسفل الخزان، وهو 3000 رطل لكل بوصة مربعة. يصف المربع مضخة واحدة وتعرض صفحة STAT أعلى ضغط مضخة في كل نظام.' })}</p>
    <div className="circuit-options">
      {destinations.map(([id, label]) => id !== partId && <button key={id} type="button" className="chip"
        onClick={() => locate(id, 'hydraulic', true)}><bdi>{label}</bdi></button>)}
      {answer !== 'reading' && <button type="button" className="chip" onClick={() => select('reading')}>
        {L({ en: 'Try again', ar: 'حاول مجدداً' })}
      </button>}
    </div>
  </div>
}
