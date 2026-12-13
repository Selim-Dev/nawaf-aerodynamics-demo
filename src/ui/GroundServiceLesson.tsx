import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// AC330 pp.413, 429–431, 472–473 and the MSN 1844 cockpit photograph.
// A and B identify the controls and lamps. Socket positions are physical only.
const services = {
  start: {
    label: { en: 'Engine start', ar: 'بدء المحرك' },
    access: '193CB',
    explanation: { en: 'Two 3-inch high-pressure couplings are arranged fore and aft. A ground cart supplies starting air.',
      ar: 'توجد وصلتان للضغط العالي بقطر ٣ بوصات، إحداهما أمام الأخرى. تغذيهما عربة هواء بدء المحركات.' },
    fittings: [
      ['air-193cb-forward', 'Forward', 'الأمامية'], ['air-193cb-aft', 'Aft', 'الخلفية'],
    ],
  },
  cabin: {
    label: { en: 'Cabin cooling', ar: 'تبريد المقصورة' },
    access: '191EB',
    explanation: { en: 'The two 8-inch low-pressure connections sit side by side. The ground unit supplies pre-conditioned air for the cabin.',
      ar: 'تقع وصلتا الضغط المنخفض بقطر ٨ بوصات جنباً إلى جنب. توفّر الوحدة الأرضية هواءً مكيّفاً للمقصورة.' },
    fittings: [
      ['air-191eb-inboard', 'Inboard', 'الداخلية'], ['air-191eb-outboard', 'Outboard', 'الخارجية'],
    ],
  },
  power: {
    label: { en: 'External power', ar: 'الطاقة الخارجية' },
    access: '121EL',
    explanation: { en: 'Two receptacles sit beside 925VU. Its lights identify sources A and B. The drawing does not assign those letters to the forward and aft sockets.',
      ar: 'يوجد مقبسان بجوار 925VU. تحدد مؤشرات اللوحة المصدرين A وB. لا يحدد الرسم أي الحرفين يخص المقبس الأمامي أو الخلفي.' },
    fittings: [
      ['elec-ext-receptacle-forward', 'Forward', 'الأمامي'], ['elec-ext-receptacle-aft', 'Aft', 'الخلفي'],
    ],
  },
} as const

const choices = Object.keys(services) as Array<keyof typeof services>

export function GroundServiceLesson({ initial }: { initial: keyof typeof services }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [{ task, answer, source }, update] = useLessonState('service', { task: initial, answer: null, source: 'a' })
  const station = services[task]
  const correct = answer === task
  return <div className="exterior-light-lesson" data-lesson="service">
    <div className="circuit-options">
      {choices.map((key) => <button type="button" className="chip" key={key} aria-pressed={key === task}
        onClick={() => update({ task: key, answer: null, source })}>{L(services[key].label)}</button>)}
    </div>
    <fieldset>
      <legend>{L({ en: 'Which access door?', ar: 'أي باب يتيح الوصول؟' })}</legend>
      <div className="circuit-options" dir="ltr">
        {choices.map((key) => <button className="chip" type="button" key={key} aria-pressed={key === answer}
          onClick={() => update({ task, answer: key, source })}>{services[key].access}</button>)}
      </div>
    </fieldset>
    {answer && <p role="status" className="circuit-result">{correct ? L(station.explanation)
      : L({ en: `${services[answer].access} serves a different function. Try again.`, ar: `الباب ${services[answer].access} يخدم وظيفة أخرى. حاول مجدداً.` })}</p>}
    {correct && <>
      <div className="circuit-options">
        <button type="button" className="chip" onClick={() => locate('access-' + station.access.toLowerCase(), null, true)}>
          {L({ en: 'Closed door', ar: 'الباب المغلق' })}</button>
        {station.fittings.map(([id, en, ar]) => <button type="button" className="chip" key={id}
          onClick={() => locate(id, task === 'power' ? 'electrical' : 'air', true)}>{L({ en, ar })}</button>)}
      </div>
      {task === 'power' && <fieldset>
        <legend>{L({ en: 'Compare the overhead and 925VU', ar: 'قارن اللوحة العلوية مع 925VU' })}</legend>
        <div className="circuit-options" dir="ltr">
          {(['a', 'b'] as const).map((id) => <button type="button" className="chip" key={id}
            aria-pressed={source === id} onClick={() => update({ task, answer, source: id })}>
            EXT {id.toUpperCase()}</button>)}
        </div>
        <p>{L({ en: 'MSN 1844 · blue overhead legend', ar: 'الطائرة 1844 · البيان الأزرق في اللوحة العلوية' })}</p>
        <div className="circuit-options">
          <button type="button" className="chip" onClick={() => locate('deck-ext-power-' + source, 'cabin', true)}>
            {source === 'a' ? 'EXT A · ON' : 'EXT B · AUTO'}</button>
        </div>
        <small>{L({ en: '925VU · local lights', ar: '925VU · المؤشرات المحلية' })}</small>
        <div className="circuit-options" dir="ltr">
          <button type="button" className="chip" onClick={() => locate('elec-ext-' + source + '-unused', 'electrical', true)}>NOT IN USE</button>
          <button type="button" className="chip" onClick={() => locate('elec-ext-' + source + '-avail', 'electrical', true)}>AVAIL</button>
        </div>
      </fieldset>}
    </>}
  </div>
}
