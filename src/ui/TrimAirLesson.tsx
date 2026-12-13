import { useLessonState } from './uiStore'
import { useL } from '../i18n/useT'
import { useStore } from '../store'

const zones = [
  { id: 'flight-deck', controller: 'ACSC 1', name: { en: 'Flight deck', ar: 'قمرة القيادة' } },
  { id: 'forward', controller: 'ACSC 2', name: { en: 'Forward cabin', ar: 'المقصورة الأمامية' } },
  { id: 'aft', controller: 'ACSC 2', name: { en: 'Aft cabin', ar: 'المقصورة الخلفية' } },
] as const

export function TrimAirLesson() {
  const L = useL()
  const locate = useStore((s) => s.locate)
  const [settings, update] = useLessonState('trim', { hotAir: true, zoneId: 'forward', warmer: false })
  const { hotAir, warmer, zoneId } = settings
  const zone = zones.find((entry) => entry.id === zoneId)!

  // SA21 pp.64–67. The example assumes the packs and mixer are supplying air.
  const feedback = !hotAir
    ? L({
      en: 'The pressure regulating valve closes and all three trim valves close. The selected zone still receives mixed air.',
      ar: 'يغلق صمام تنظيم الضغط وتغلق صمامات الضبط الثلاثة. يستمر وصول الهواء المخلوط إلى المنطقة المختارة.',
    })
    : warmer
      ? L({
        en: `${zone.controller} meters hot air through this valve into the selected zone’s mixed-air duct.`,
        ar: `تضبط وحدة ${zone.controller} كمية الهواء الساخن المضافة عبر هذا الصمام إلى مجرى الهواء المخلوط للمنطقة المختارة.`,
      })
      : L({
        en: 'Mixed air meets the selected demand. This example needs no added hot trim air.',
        ar: 'يلبّي الهواء المخلوط طلب المنطقة المختارة. لا تحتاج هذه الحالة إلى إضافة هواء ساخن للضبط.',
      })

  return <div className="exterior-light-lesson" data-lesson="trim-air">
    <fieldset>
      <legend>{L({ en: 'Zone demand', ar: 'طلب حرارة المنطقة' })}</legend>
      <div className="circuit-options">
        {zones.map((item) => <button type="button" className="chip" key={item.id}
          aria-pressed={zone === item} onClick={() => update({ ...settings, zoneId: item.id })}>{L(item.name)}</button>)}
        <button type="button" className="chip" aria-pressed={warmer} onClick={() => update({ ...settings, warmer: !warmer })}>
          {L({ en: 'Request warmer air', ar: 'طلب هواء أدفأ' })}
        </button>
      </div>
    </fieldset>
    <fieldset>
      <legend><bdi>HOT AIR</bdi></legend>
      <div className="circuit-options" dir="ltr">
        <button type="button" className="chip" aria-pressed={hotAir} onClick={() => update({ ...settings, hotAir: true })}>ON</button>
        <button type="button" className="chip" aria-pressed={!hotAir} onClick={() => update({ ...settings, hotAir: false })}>OFF</button>
      </div>
    </fieldset>
    <p className="circuit-result" role="status" aria-atomic="true">{feedback}</p>
    <div className="circuit-options">
      <button type="button" className="chip" onClick={() => locate('trim-air-prv', 'air', true)}>
        {L({ en: 'Pressure regulator', ar: 'منظّم الضغط' })}
      </button>
      <button type="button" className="chip" onClick={() => locate(`trim-valve-${zone.id}`, 'air', true)}>
        {L({ en: 'Zone valve', ar: 'صمام المنطقة' })}
      </button>
      <button type="button" className="chip" onClick={() => locate(`trim-hot-branch-${zone.id}`, 'air', true)}>
        {L({ en: 'Mixing junction', ar: 'نقطة خلط الهواء' })}
      </button>
      <button type="button" className="chip" onClick={() => locate('deck-pack-flow', 'air', true)}>
        {L({ en: 'Compare pack flow', ar: 'قارن بتدفق وحدة التكييف' })}
      </button>
    </div>
  </div>
}
