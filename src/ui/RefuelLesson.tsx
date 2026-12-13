import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'
import { pairOpen, refuelTanks, valveTank } from './refuel'

export function RefuelLesson({ id }: { id: string }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const flow = useStore(s => s.flow)
  const [state, change] = useLessonState('refuel', { tank: 'left', example: 'filling' })
  const { tank, example } = state
  const count = refuelTanks.filter(([key]) => pairOpen(state, key)).length * 2
  const pair = valveTank(id)
  const links = [
    ['fuel-refuel-receptacles-left-inboard', 'Left inboard', 'اليسرى الداخلية'],
    ['fuel-refuel-receptacles-left-outboard', 'Left outboard', 'اليسرى الخارجية'],
    ['fuel-refuel-panel-valve','P28','P28'],
    ['fuel-refuel-manifold','Manifold','المجمّع'],
    ['fuel-quantity-processor','Processor','المعالج'],
    ['fuel-refuel-elms','ELMS','ELMS'],
    ['fuel-refuel-feedback','Feedback','إشارة الموضع'],
    ['fuel-surge-overfill','Float switches','مفاتيح العوامات'],
  ]
  return <div className="exterior-light-lesson" data-lesson="refuel">
    <small>{L({ en:'777 family exercise · GF 777 pp.10-4–6. Start with three pairs admitting fuel. Pressure and electrical power are available.',
      ar:'تمرين من عائلة 777 · GF 777 ص10-4 إلى 10-6. في البداية تسمح الأزواج الثلاثة بدخول الوقود مع توفر الضغط والكهرباء.' })}</small>
    <fieldset>
      <legend>{L({ en:'Which tank reaches its limit?', ar:'أي خزان يبلغ حدّه؟' })}</legend>
      <div className="circuit-options">
        {refuelTanks.map(([key,en,ar]) => <button type="button" key={key} className="chip"
          disabled={example === 'overfill'} aria-pressed={tank === key && example !== 'overfill'}
          onClick={() => change({ ...state, tank:key })}>{L({en,ar})}</button>)}
      </div>
    </fieldset>
    <div className="circuit-options">
      {([
        ['filling', 'Filling', 'تعبئة'],
        ['weight', 'Selected quantity reached','بلوغ الكمية المحددة'],
        ['volume','Volume limit reached','بلوغ حد الحجم'],
        ['overfill','Surge tank overfill','امتلاء زائد في خزان التمدد'],
      ] as const).map(([key,en,ar]) => <button type="button" className="chip" key={key} aria-pressed={example === key}
        onClick={() => change({ ...state, example:key })}>{L({en,ar})}</button>)}
    </div>
    <svg viewBox="0 0 282 102" width="100%" aria-hidden="true" direction="ltr">
      <rect width="282" height="102" rx="8" fill="#101d29" />
      <path d="M16 14H266" stroke="#e3b453" strokeWidth="4" />
      {refuelTanks.map(([key],i) => {
        const active = pairOpen(state,key)
        const color = active ? '#70dcbd' : '#ffab78'
        return <g key={key} transform={'translate('+(49+92*i)+' 0)'}>
          {[-16,16].map(x => <g key={x} transform={'translate('+x+' 0)'}>
            <path d="M0 14V32" stroke="#e3b453" strokeWidth="3"/>
            <path d="M0 52V68" stroke={active ? color : '#475564'} strokeWidth="3"/>
            <circle cy="42" r="10" fill="none" stroke={color} strokeWidth="2"/>
            <path d={active ? 'M0 32V52' : 'M-10 42H10'} stroke={color} strokeWidth="3"/>
          </g>)}
          <text x="0" y="89" textAnchor="middle" fill={color} fontSize="13">{['L MAIN','CTR','R MAIN'][i]}</text>
        </g>
      })}
    </svg>
    <div role="status" className="circuit-result">
      <strong>{L({ en:count+' of 6 open', ar:'عدد الصمامات المفتوحة '+count+' من 6' })}</strong>
      <p>{L(example === 'overfill'
        ? { en:'Either surge float can signal through P28 to ELMS. Power is removed from all six valves and all close.',
            ar:'ترسل أي من عوامتَي التمدد إشارة عبر P28 إلى ELMS. تنقطع التغذية عن الصمامات الستة فتُغلق جميعاً.' }
        : example === 'weight' ? { en:'The measured fuel reaches the selected load for one tank. Its two valves close.', ar:'تبلغ كمية الوقود المقاسة القيمة المطلوبة لخزان واحد فيُغلق صماماه.' }
          : example === 'volume' ? { en:'A tank can reach its volume limit before its selected weight. Both valves for that tank close.', ar:'قد يبلغ الخزان حد الحجم قبل بلوغ الوزن المحدد. يُغلق كلا صماميه.' }
            : { en:'P28 sends the request to the processor. ELMS powers the valves and returns their positions through the processor.', ar:'ترسل P28 الطلب إلى المعالج. يغذّي ELMS الصمامات ويعيد إشارات مواضعها عبر المعالج.' })}</p>
      {pair && L(!flow ? {en:'3D flow is switched off.',ar:'عرض التدفق ثلاثي الأبعاد متوقف.'}
        : pairOpen(state,pair) ? {en:'Flow continues through the displayed pair.',ar:'يستمر التدفق عبر الزوج المعروض.'}
          : {en:'Flow stops through the displayed pair.',ar:'يتوقف التدفق عبر الزوج المعروض.'})}
    </div>
    <div className="circuit-options">
      {refuelTanks.map(([key,en,ar]) => <button type="button" key={key} className="chip" aria-pressed={pair === key}
        onClick={() => locate('fuel-refuel-valves-'+key,'fuel',true)}>{L({en:'Inspect '+en,ar:'عرض صمامَي الخزان '+ar})}</button>)}
      {links.map(([key,en,ar]) => key !== id && <button type="button" className="chip" key={key}
        onClick={() => locate(key,'fuel',true)}>{L({en,ar})}</button>)}
    </div>
  </div>
}
