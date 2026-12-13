import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

export function CabinBrightnessLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [level, setLevel] = useLessonState('cabinBrightness', 30)
  const strips = id === 'classic-light-ceiling' || id === 'classic-light-wall'
  return <div className="exterior-light-lesson" data-lesson="business-lighting">
    <small>{L({ en: 'A330-200/300 · NT33 pp.66–71. The MSN 1844 photo shows the Lights key. Its operator settings are unknown.',
      ar: 'A330-200/300 · مرجع NT33 ص66–71. تظهر صورة MSN 1844 مفتاح الإضاءة. إعدادات المشغّل غير معروفة.' })}</small>
    <fieldset>
      <legend>{L({en:'Business class · Video',ar:'درجة رجال الأعمال · فيديو'})}</legend>
      <label>
        {L({ en:'Zone brightness', ar:'سطوع المنطقة' })} <output dir="ltr">{level}%</output>
        <input type="range" min={5} max={100} value={level} style={{width:'100%', accentColor:'#69debb'}}
          onChange={e => setLevel(e.currentTarget.valueAsNumber)} />
      </label>
      <div className="circuit-options">
        <button type="button" className="chip" onClick={() => setLevel(30)}>
          {L({en:'Restore Video · 30%',ar:'استعادة الفيديو · 30%'})}
        </button>
      </div>
    </fieldset>
    <p>{strips
      ? L({en:'Move the slider to change both ceiling strips and both sidewall strips in this sample.',
        ar:'حرّك المؤشر لتغيير سطوع شريطي السقف وشريطي الجدار في هذا المثال.'})
      : L({en:'The reference stays at 30%. Open a strip below to see the adjusted level. Commands pass through the CIDS directors and DEUs A.',
        ar:'تظل صورة المرجع عند 30%. افتح أحد الأشرطة لرؤية المستوى المعدّل. تمر الأوامر عبر وحدات التحكم CIDS ووحدات DEU A.'})}</p>
    <div className="circuit-options">
      {([
        ['classic-light-screen','Class selection','اختيار الدرجة'],
        ['classic-light-video','Video key','مفتاح الفيديو'],
        ['classic-light-brightness','Brightness control','التحكم في السطوع'],
        ['classic-light-ceiling','Ceiling strips','شريطا السقف'],
        ['classic-light-wall','Sidewall strips','شريطا الجدار'],
        ['attendant-lights-key','MSN 1844','MSN 1844'],
      ] as const).map(([k,en,ar]) => k !== id && <button type="button" key={k} className="chip"
        onClick={() => locate(k,'cabin',true)}>{L({en,ar})}</button>)}
    </div>
  </div>
}
