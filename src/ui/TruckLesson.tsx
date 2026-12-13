import type { Media } from '../data/schema'
import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { figureAssetUrl } from './FigureViewer'
import { useLessonState, useUi } from './uiStore'
import './TruckLesson.css'

// The left bogie in HB-JNE is seen from outboard, nose to the left.
// Plan centres follow AC777 Rev G §7.2 and line up with the three hubs in this crop.
const stations = [
  { id: 'forward', x: 20.4, label: { en: 'Forward', ar: 'الأمامي' },
    clue: { en: 'The diagonal semi-lever actuator runs down to the front end of the truck.',
      ar: 'يمتد مشغّل الرافعة المائل إلى أسفل نحو الطرف الأمامي للعربة.' } },
  { id: 'middle', x: 49.9, label: { en: 'Middle', ar: 'الأوسط' },
    clue: { en: 'The middle wheel pair sits below the main leg and marks the wheelbase datum.',
      ar: 'يقع زوج العجلات الأوسط أسفل الساق الرئيسية ويحدّد مرجع قياس قاعدة العجلات.' } },
  { id: 'aft', x: 79.5, label: { en: 'Aft', ar: 'الخلفي' },
    clue: { en: 'The aft pair steers opposite the nose wheels when nose steering exceeds 13°.',
      ar: 'ينعطف الزوج الخلفي عكس عجلتي المقدمة عندما تتجاوز زاوية توجيه المقدمة 13 درجة.' } },
] as const

const questions = [
  { target: 'aft', en: 'Which wheel pair steers in a tight turn?', ar: 'أيّ زوج من العجلات ينعطف في الدوران الحاد؟' },
  { target: 'forward', en: 'Which pair is nearest the lower end of the diagonal actuator?', ar: 'أيّ زوج أقرب إلى الطرف السفلي للمشغّل المائل؟' },
  { target: 'middle', en: 'Which axle sets the wheelbase from the nose gear?', ar: 'أيّ محور يحدّد قاعدة العجلات من عجلات المقدمة؟' },
] as const

export function TruckLesson({ media }: { media: Media[] }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [{ question, answer }, set] = useLessonState('truck', { question: 0, answer: null })
  const photo = media.find(m => m.src.endsWith('/photo-swiss-main-gear.webp'))
  const plan = media.find(m => m.src.endsWith('/gear-footprint.svg'))
  if (!photo || !plan) return null
  const prompt = questions[question]
  const station = answer === null ? null : stations[answer]
  const correct = station?.id === prompt.target
  const open = (m: Media) => useUi.setState({
    mediaSource: m.src, figure: { src: m.src, zoom: 1, left: 0, top: 0 },
  })
  const targets = (view: 'plan' | 'photo') => stations.map(({ id, x, label }, i) =>
    <button key={id} type="button" data-axle={id} aria-pressed={answer === i}
      aria-label={L(label)} style={{ left: x + '%' }} onClick={() => set({ question, answer: i })}>
      {view === 'plan' && <svg viewBox="0 0 72 80" aria-hidden="true">
        <path d="M36 13V67" stroke="currentColor" strokeWidth="5" />
        {[4, 54].map(y => <g key={y}>
          <rect x="10" y={y} width="52" height="22" rx="9" stroke="currentColor" strokeWidth="2" fill="#243447" />
          <path d={'M19 ' + (y + 11) + 'h34'} stroke="#8da2b7" strokeWidth="2"/>
        </g>)}
      </svg>}
      <span aria-hidden="true">{i + 1}</span>
    </button>)
  return <div className="exterior-light-lesson truck-lesson" data-lesson="truck">
    <div className="truck-lesson-heading">
      <strong>{L({ en: 'Left main gear', ar: 'عجلات الهبوط الرئيسية اليسرى' })}</strong>
      <bdi>{question + 1} / {questions.length}</bdi>
    </div>
    <strong aria-live="polite">{L(prompt)}</strong>
    <div className="truck-views">
      <div className="truck-plan" dir="ltr" role="group" aria-label={L({ en: 'Plan view', ar: 'منظر علوي' })}>
        <span className="truck-nose">← <bdi>{L({ en: 'Nose', ar: 'المقدمة' })}</bdi></span>
        <span className="truck-spacing">{L({ en: '2.93 m', ar: '٢٫٩٣ م' })}</span>
        {targets('plan')}
      </div>
      <div className="truck-photo" dir="ltr" role="group" aria-label={L({ en: 'Left side view', ar: 'منظر من اليسار' })}>
        <img loading="lazy" decoding="async" src={figureAssetUrl(photo.src)}
          alt={L({ en: 'HB-JNE, left strut over the middle wheel. The diagonal member slopes forward.',
            ar: 'الساق اليسرى فوق العجلة الوسطى في الطائرة HB-JNE. يميل المشغّل نحو الأمام.' })} />
        {targets('photo')}
      </div>
    </div>
    <p role="status" className="circuit-result">
      {station ? <>
        <strong>{L(station.label)} · {L(correct ? { en: 'Correct', ar: 'صحيح' } : { en: 'Try again', ar: 'حاول مجدداً' })}</strong>
        {' '}{L(station.clue)}
      </> : L({ en: 'Select an axle in the plan or the photo. Its number will light up in both views.',
        ar: 'اختر محوراً من المخطط أو الصورة. سيضيء رقمه في المنظرين.' })}
    </p>
    <div className="circuit-options">
      {station && (['left', 'right'] as const).map(side =>
        <button type="button" className="chip" key={side}
          onClick={() => locate('gear-' + side + '-' + station.id, null, true)}>
          {L(side === 'left' ? { en: 'Left in 3D', ar: 'الأيسر في المجسّم' } : { en: 'Right in 3D', ar: 'الأيمن في المجسّم' })}
        </button>)}
      {correct && <button type="button" className="chip truck-next"
        onClick={() => set({ question: (question + 1) % questions.length, answer: null })}>
        {L(question + 1 === questions.length ? { en: 'Restart', ar: 'ابدأ مجدداً' } : { en: 'Next', ar: 'التالي' })}
      </button>}
      <button type="button" className="chip" onClick={() => open(plan)}>
        {L({ en: 'Boeing plan · p.137', ar: 'مخطط بوينغ · ص 137' })}
      </button>
      <button type="button" className="chip" onClick={() => open(photo)}>
        {L({ en: 'Strut · HB-JNE', ar: 'الساق · HB-JNE' })}
      </button>
    </div>
    <small>
      {L({ en: 'Photo crop', ar: 'جزء من الصورة' })} · <a href={photo.source?.url} target="_blank" rel="noreferrer">Oliver Holzbauer</a>
      {photo.source?.license && <> · <a href={photo.source.license.url} target="_blank" rel="noreferrer">{photo.source.license.label}</a></>}
    </small>
  </div>
}
