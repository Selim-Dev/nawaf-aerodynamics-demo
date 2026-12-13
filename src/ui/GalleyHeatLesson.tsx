import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

export function GalleyHeatLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [state, set] = useLessonState('galleyHeat', { pack: true, power: true, loading: false, setting: 'OFF' })
  const { pack, power, loading, setting } = state
  const available = pack && power && !loading
  const count = !available || setting === 'OFF' ? 0 : setting === 'LOW' ? 1 : 3
  return <div className="exterior-light-lesson" data-lesson="galley-heat">
    <small>{L({ en: 'A330-200/300 option · NT21 pp.110–115. Fit on the selected -941 is unconfirmed. The source photograph is static.',
      ar: 'خيار A330-200/300 · مرجع NT21 ص110–115. لم يتأكد تركيبه على ‎-941 المختارة. صورة المرجع ثابتة.' })}</small>
    <fieldset>
      <legend>{L({ en: 'When is the heater available?', ar: 'متى يتاح السخان؟' })}</legend>
      <div className="circuit-options">
        {([
          ['pack','Pack running','وحدة تكييف تعمل'],
          ['power','Galley power','كهرباء المطبخ'],
          ['loading','Cargo loading','تحميل الشحن'],
        ] as const).map(([k,en,ar]) => <button key={k} type="button" className="chip"
          aria-pressed={state[k]} onClick={() => set({...state, [k]: !state[k]})}>{L({en,ar})}</button>)}
      </div>
    </fieldset>
    <div className="circuit-options">
      {(['OFF','LOW','HIGH'] as const).map(k => <button key={k} type="button" className="chip"
        aria-pressed={setting === k} onClick={() => set({...state, setting:k})}>{k}</button>)}
    </div>
    <svg width="100%" viewBox="0 0 264 97" aria-hidden="true" direction="ltr">
      <rect x="2" y="4" width="260" height="86" rx="8" fill="#101d29"/>
      <text x="54" y="28" fontSize="13" textAnchor="middle" fill="#c3ddee">115 V AC</text>
      <text x="54" y="59" textAnchor="middle" fontSize="15" fill={available ? '#ffd382' : '#86919c'}>AVAIL</text>
      <path d="M97 49H120M120 25V71" fill="none" stroke={available ? '#69dfa5' : '#768699'} strokeWidth="3"/>
      {[0,1,2].map(n => <path key={n} d="M120 0H146L151 -8L159 8L167 -8L175 8L183 -8L191 8L196 0H238"
        transform={`translate(0 ${25+23*n})`} fill="none" strokeWidth="3" stroke={n < count ? '#ffad62' : '#526171'}/>)}
    </svg>
    <p className="circuit-result" role="status">{L(!available
      ? { en:'AVAIL is dark. The heater needs at least one operating pack, galley power and no cargo loading. All elements are off.',
        ar:'مؤشر AVAIL مطفأ. يلزم تشغيل وحدة تكييف واحدة على الأقل وتغذية المطبخ وتوقف تحميل الشحن. كل العناصر متوقفة.' }
      : count === 0 ? { en:'AVAIL is lit. OFF leaves all three elements unpowered.', ar:'مؤشر AVAIL مضاء. يبقي OFF العناصر الثلاثة بلا تغذية.' }
        : count === 1 ? { en:'LOW powers one of three elements in the local air stream.',ar:'يشغّل LOW عنصراً واحداً من ثلاثة في مجرى الهواء المحلي.' }
          : { en:'HIGH powers all three elements. Zone trim adds hot air upstream through a separate valve.', ar:'يشغّل HIGH العناصر الثلاثة. يضيف صمام ضبط المنطقة هواء ساخناً في مرحلة سابقة.' })}</p>
    <div className="circuit-options">
      {([['core','Heater','السخان'],['switch','Selector','المفتاح'],['avail','AVAIL','AVAIL'],['grilles','Outlets','المخارج']] as const)
        .map(([k,en,ar]) => id !== 'galley-heat-'+k && <button type="button" className="chip" key={k}
          onClick={() => locate('galley-heat-'+k,'cabin',true)}>{L({en,ar})}</button>)}
      <button type="button" className="chip" onClick={() => locate('air-area-6-trim-valve','air',true)}>
        {L({en:'Compare zone trim',ar:'قارن بضبط المنطقة'})}
      </button>
    </div>
  </div>
}
