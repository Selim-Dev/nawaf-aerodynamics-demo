import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState } from './uiStore'

export function PackLesson({ side }: { side: 'left' | 'right' }) {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [demand, setDemand] = useLessonState('pack', 'cool')
  const cool = demand === 'cool'
  const number = side === 'left' ? 1 : 2
  const controls = [
    [`ram-${side}-inlet`, L({ en: 'Inlet flap', ar: 'قلاب المدخل' }), cool],
    [`pack-${side}-bypass`, L({ en: 'Bypass valve', ar: 'صمام التجاوز' }), !cool],
  ] as const
  return <div className="exterior-light-lesson" data-lesson="pack">
    <fieldset>
      <legend>{L({ en: `Pack ${number} temperature demand`, ar: `طلب حرارة وحدة التكييف ${number}` })}</legend>
      <div className="circuit-options">
        <button className="chip" type="button" aria-pressed={cool} onClick={() => setDemand('cool')}>
          {L({ en: 'More cooling', ar: 'زيادة التبريد' })}
        </button>
        <button className="chip" type="button" aria-pressed={!cool} onClick={() => setDemand('heat')}>
          {L({ en: 'More heating', ar: 'زيادة التسخين' })}
        </button>
      </div>
    </fieldset>
    <div role="status" aria-atomic="true">
      <p className="circuit-result">{cool
        ? L({ en: 'More outside air cools the exchangers. Less hot air bypasses the air-cycle machine.',
          ar: 'يزداد الهواء الخارجي الذي يبرّد المبادلات وتقلّ كمية الهواء الساخن التي تتجاوز آلة دورة الهواء.' })
        : L({ en: 'Less outside air cools the exchangers. More hot air joins the turbine discharge.',
          ar: 'يقلّ هواء تبريد المبادلات وتزداد كمية الهواء الساخن التي تختلط بالهواء الخارج من التوربين.' })}</p>
      <div className="circuit-options">
        {controls.map(([id, label, opens]) => <button type="button" className="chip" key={id}
          onClick={() => locate(id, 'air', true)}>{label} · {opens
            ? L({ en: 'opens further', ar: 'يفتح أكثر' })
            : L({ en: 'closes further', ar: 'يغلق أكثر' })}</button>)}
        <button type="button" className="chip" onClick={() => locate(`pack-${side}-discharge-temperature`, 'air', true)}>
          {L({ en: 'Outlet temperature sensor', ar: 'حساس حرارة المخرج' })}
        </button>
      </div>
    </div>
  </div>
}
