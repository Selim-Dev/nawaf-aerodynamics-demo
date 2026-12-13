import type { AircraftData } from '../data/aircraft'
import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState, useUi } from './uiStore'

// AC777 p.26. Keep the AP-BMS door 5 example out of this walk.
const cabin = [
  ['cabin-door-1-aisle', 'Aisle 1', 'ممر 1'],
  ['rest-entry-flight', 'Pilot stairs', 'درج الطيارين'],
  ['int-crew-rest-flight', 'Pilot rest', 'استراحة الطيارين'],
  ['galley-door-2-centre-fwd', 'Galley 2', 'مطبخ الباب 2'],
  ['cabin-door-3-aisle', 'Aisle 3', 'ممر 3'],
  ['galley-door-4-centre-fwd', 'Galley 4', 'مطبخ الباب 4'],
  ['cabin-door-4-aisle', 'Aisle 4', 'ممر 4'],
  ['rest-entry-cabin', 'Attendant ladder', 'سلّم المضيفين'],
  ['int-crew-rest-cabin', 'Attendant rest', 'استراحة المضيفين'],
] as const
// AC330 pp.186,188–189. Avoid inferring the -941 switch logic from the classic circuit.
const scan = [
  ['light-scan-left', 'Left · 8', 'يسار · 8'],
  ['light-engine-scan-left', 'Left · 7', 'يسار · 7'],
  ['light-scan-right', 'Right · 8', 'يمين · 8'],
  ['light-engine-scan-right', 'Right · 7', 'يمين · 7'],
] as const
const walks = { cabinWalk: cabin, scanWalk: scan }

export function landmarkWalk(aircraft: string, id: string) {
  if (aircraft === 'b777' && cabin.some(([target]) => id === target)) return 'cabinWalk'
  if (aircraft === 'a330' && scan.some(([target]) => id === target)) return 'scanWalk'
}

export function LandmarkLesson({ data, partId, walk }: {
  data: AircraftData; partId: string; walk: keyof typeof walks
}) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [response, choose] = useLessonState(walk, null)
  const rest = walk === 'cabinWalk'
  const wing = partId.startsWith('light-scan-')
  const key = rest ? '4' : wing ? '8' : '7'
  const answer = response?.key === key ? response.value : null
  const media = data.partsById.get(partId)?.media
  const plan = media?.find(m => m.src.endsWith(rest ? '/cabin-370-plan.svg' : '/ac330-light-scans.svg'))
  const detail = media?.find(m => m.src.includes(rest ? '/rest-entry-plan-' : wing ? '/ac330-light-wing-beams.' : '/ac330-light-sectors.'))
  const open = (src: string) => useUi.setState({ mediaSource: src, figure: { src, zoom: 1, left: 0, top: 0 } })
  return <div className="exterior-light-lesson" data-lesson={walk}>
    <fieldset>
      <legend>{rest
        ? L({ en: 'Which door leads to the attendant rest on the 370-seat plan?', ar: 'عند أي باب يقع مدخل استراحة المضيفين في مخطط 370 مقعداً؟' })
        : wing
          ? L({ en: 'Which lamp lights the wing leading edge?', ar: 'أي مصباح يضيء الحافة الأمامية للجناح؟' })
          : L({ en: 'Which lamp lights the nacelle?', ar: 'أي مصباح يضيء غلاف المحرك؟' })}</legend>
      <div className="circuit-options">
        {(rest ? ['1','4','5'] : ['7','8']).map(value =>
          <button type="button" key={value} className="chip" aria-pressed={answer === value}
            onClick={() => choose({ key, value })}>{rest ? L({ en: 'Door ', ar: 'الباب ' }) : ''}{value}</button>)}
      </div>
    </fieldset>
    <p role="status" className="circuit-result">{answer === null
      ? rest ? L({ en: 'Follow the centre monuments past the 12 first, 42 business and 316 economy seats.', ar: 'تتبّع التجهيزات الوسطى في مخطط 12 مقعداً للأولى و42 للأعمال و316 للسياحية.' })
        : L({ en: 'Compare the two windows near door 2 on the side view.', ar: 'قارن فتحتي المصباحين قرب الباب 2 في المسقط الجانبي.' })
      : rest ? answer === '5'
        ? L({ en: 'The entrance opposite 5L belongs to the separate PIA AP-BMS example. Find the ladder on Boeing’s 370-seat plan.', ar: 'المدخل المقابل للباب 5L يخص مثال طائرة PIA AP-BMS. ابحث عن السلّم في مخطط بوينغ ذي 370 مقعداً.' })
        : answer === '1'
          ? L({ en: 'The stairs by door 1 lead to the pilot rest. Follow the aisle aft to the ladder.', ar: 'درج الباب 1 يؤدي إلى استراحة الطيارين. اتبع الممر إلى الخلف نحو السلّم.' })
          : L({ en: 'Correct. The ladder at door 4 leads to the attendant rest. The pilot stairs are at door 1.', ar: 'صحيح. يقود سلّم الباب 4 إلى استراحة المضيفين ودرج الباب 1 إلى استراحة الطيارين.' })
        : <>{answer === key ? L({ en: 'Correct. ', ar: 'صحيح. ' }) : L({ en: 'Try the other lamp. ', ar: 'جرّب المصباح الآخر. ' })}
          {L({ en: 'The forward lamp (8) covers the leading edge. The aft lamp (7) covers the engine.', ar: 'يضيء المصباح الأمامي (8) الحافة الأمامية، ويضيء المصباح الخلفي (7) المحرك.' })}</>}
    </p>
    <div className="circuit-options">
      {plan && <button className="chip" type="button" onClick={() => open(plan.src)}>
        {rest ? L({ en: '370-seat plan', ar: 'مخطط 370 مقعداً' }) : L({ en: 'Compare 7 and 8', ar: 'قارن 7 و8' })}</button>}
      {detail && <button className="chip" type="button" onClick={() => open(detail.src)}>
        {rest ? L({ en: 'Entrance plan', ar: 'مخطط المدخل' }) : L({ en: 'Beam coverage', ar: 'نطاق الإضاءة' })}</button>}
      {answer !== null && <button type="button" className="chip" onClick={() => choose(null)}>{L({ en: 'Try again', ar: 'حاول مجدداً' })}</button>}
    </div>
    <div className="circuit-options">
      {walks[walk].map(([id, en, ar]) => data.partsById.has(id) &&
        <button key={id} type="button" className="chip" aria-current={id === partId ? 'step' : undefined}
          disabled={id === partId} onClick={() => locate(id, rest ? 'cabin' : null, true)}>{L({ en, ar })}</button>)}
    </div>
  </div>
}
