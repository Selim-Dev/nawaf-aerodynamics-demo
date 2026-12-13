import type { Media } from '../data/schema'
import { useL } from '../i18n/useT'
import { useStore } from '../store'
import { useLessonState, useUi } from './uiStore'

const examples = [
  ['normal', 221, { en: 'Normal', ar: 'عادي' }],
  ['one', 223, { en: 'TR 1 loss', ar: 'فقدان TR 1' }],
  ['two', 225, { en: 'TR 2 loss', ar: 'فقدان TR 2' }],
] as const

export function RectifierLesson({ media }: { media: Media[] }) {
  const L = useL()
  const locate = useStore(s => s.locate)
  const [mode, setMode] = useLessonState('rectifier', 'normal')
  const page = examples.find(([id]) => id === mode)![1]
  const diagram = media.find(m => m.src.endsWith(`/dc-supply-${page}.webp`))
  const essential = mode !== 'normal'
  const supplies = [
    ['DC BUS 1', 'normal-dc-bus-1', mode === 'one' ? 'TR 2' : 'TR 1'],
    ['DC BUS 2', 'normal-dc-bus-2', mode === 'two' ? 'TR 1' : 'TR 2'],
    ['DC BAT BUS', 'dc-battery-bus-3pp', mode === 'one' ? 'TR 2' : 'TR 1'],
    ['DC ESS BUS', 'dc-ess-bus', essential ? 'ESS TR' : 'DC BAT BUS'],
  ] as const
  return <div className="exterior-light-lesson" data-lesson="rectifier">
    <fieldset>
      <legend>{L({ en: 'Both AC buses supplied', ar: 'كلا قضيبَي التيار المتردد مغذّى' })}</legend>
      <div className="circuit-options">
        {examples.map(([id, , label]) => <button key={id} type="button" className="chip"
          aria-pressed={id === mode} onClick={() => setMode(id)}>{L(label)}</button>)}
      </div>
    </fieldset>
    <p className="circuit-result" role="status">{essential
      ? L({ en: 'Both DC ties close. The remaining normal TR supplies both normal buses. AC ESS BUS supplies ESS TR through 15XE. Its output reaches DC ESS BUS through 3PE.',
        ar: 'يغلق قاطعا الربط ويغذّي المقوّم العادي المتبقي القضيبين العاديين. يغذّي AC ESS BUS المقوّم الأساسي عبر 15XE ويصل خرجه إلى DC ESS BUS عبر 3PE.' })
      : L({ en: 'TR 1 feeds the battery bus through DC BUS 1 and 1PC1. The battery bus supplies the essential DC bus through 4PC. TR 2 supplies DC BUS 2.',
        ar: 'يغذّي TR 1 قضيب البطاريات عبر DC BUS 1 و1PC1. ويغذّي قضيب البطاريات قضيب التيار المستمر الأساسي عبر 4PC. ويغذّي TR 2 القضيب DC BUS 2.' })}</p>
    <div className="circuit-options">
      {diagram && <button type="button" className="chip" onClick={() => useUi.setState({
        mediaSource: diagram.src, figure: { src: diagram.src, zoom: 1, left: 0, top: 0 },
      })}>{L({ en: `Open SA24 p.${page}`, ar: `افتح SA24 ص${page}` })}</button>}
      {supplies.map(([name, id, source]) => <button type="button" className="chip" key={id}
        onClick={() => locate(id, 'electrical', true, undefined, diagram?.src)}>
        <bdi dir="ltr">{source} → {name}</bdi>
      </button>)}
    </div>
  </div>
}
