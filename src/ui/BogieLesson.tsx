import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

// NT32 pp.68–71. The diagram shows relative positions, not rigging angles.
export function BogieLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [mode, setMode] = useLessonState('bogie', 'loaded')
  const base = id.includes('-right') ? 'hyd-mlg-pitch-right' : 'hyd-mlg-pitch-left'
  const tilted = mode === 'unloaded'
  const pivot = tilted ? 109 : mode === 'loaded' ? 94 : 79
  const x = tilted ? 156 : 187
  return <div className="exterior-light-lesson" data-lesson="bogie">
    <small>{L({ en: 'A330-200/300 · NT32 pp.68–71. Green pressure available. The 3D model stays in the loaded position.',
      ar: 'A330-200/300 · الصفحات 68–71 من NT32. ضغط النظام الأخضر متاح. يبقى النموذج المجسم في وضع الحمل.' })}</small>
    <fieldset>
      <legend>{L({ en: 'What tilts the bogie?', ar: 'ما الذي يميل بعربة العجلات؟' })}</legend>
      <div className="circuit-options">
        {([
          ['loaded', 'On the ground', 'على الأرض'],
          ['unloaded', 'Load removed', 'زوال الحمل'],
          ['stowing', 'Entering the bay', 'دخول الحجرة'],
        ] as const).map(([k,en,ar]) => <button key={k} type="button" className="chip"
          aria-pressed={k === mode} onClick={() => setMode(k)}>{L({en,ar})}</button>)}
      </div>
    </fieldset>
    <svg width="100%" viewBox="0 0 260 164" direction="ltr" aria-hidden="true">
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d={`M119 18V${pivot}`} stroke="#a3bfd6" strokeWidth="10"/>
        <path d="M119 18V58" stroke="#728da7" strokeWidth="21"/>
        <path d={`M119 39H${x}`} stroke="#e5eff9" strokeWidth="6"/>
        <path d="M119 39H146" stroke="#66dfa6" strokeWidth="14"/>
        <path d={`M119 57L${x} 39L${tilted ? 172 : 177} ${tilted ? 134 : pivot}`} fill="none" stroke="#f5bb78" strokeWidth="5"/>
        <g transform={`translate(119 ${pivot}) rotate(${tilted ? 25 : 0})`}>
          <path d="M-58 0H58" stroke="#c9d5df" strokeWidth="11"/>
          {[-58,58].map(cx => <circle key={cx} cx={cx} cy="0" r="18" stroke="#8c9bab" strokeWidth="4" fill="#172433"/>)}
          <circle r="6" fill="#becddd" stroke="#415568" strokeWidth="3"/>
        </g>
        <path d="M68 33H26L34 26M26 33L34 40" stroke="currentColor" fill="none" strokeWidth="2"/>
        <text x="48" y="19" textAnchor="middle" fill="currentColor" fontSize="12">{L({en:'FWD',ar:'الأمام'})}</text>
        {mode === 'loaded' && <path d="M27 115H212" stroke="#8c9bab" strokeWidth="2"/>}
      </g>
    </svg>
    <p className="circuit-result" role="status">{L(tilted
      ? { en:'As the strut extends, Green pressure retracts the rod. The links rotate the beam and raise the front wheels.',
        ar:'عند تمدد الدعامة يسحب الضغط الأخضر القضيب. تدير الوصلات العارضة فترتفع العجلتان الأماميتان.' }
      : mode === 'loaded' ? { en:'The load holds the trimmer extended. Follow the rod to the links at the aft end of the beam.',
        ar:'يبقي الحمل الأسطوانة ممدّدة. تتبّع القضيب حتى الوصلات عند الطرف الخلفي للعارضة.' }
        : { en:'The shortening mechanism pulls the shock absorber up. The links return the beam to its alignment for entry into the bay.',
          ar:'تسحب آلية التقصير ممتص الصدمات لأعلى. تعيد الوصلات العارضة إلى وضع دخول الحجرة.' })}</p>
    <div className="circuit-options">
      {([['', 'Trimmer', 'الأسطوانة'], ['-fixed','Body pin','محور الجسم'], ['-links','Rod and links','القضيب والوصلات']] as const)
        .map(([suffix,en,ar]) => id !== base + suffix && <button key={suffix} type="button" className="chip"
          onClick={() => locate(base + suffix, 'hydraulic', true)}>{L({en,ar})}</button>)}
    </div>
  </div>
}
