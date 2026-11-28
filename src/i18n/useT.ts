import { useStore } from '../store'
import type { LocalText } from '../data/schema'
import { strings, type StringKey } from './strings'

/** UI string lookup for the current language. */
export function useT() {
  const lang = useStore((s) => s.lang)
  return (key: StringKey) => strings[lang][key]
}

/**
 * Latin runs inside Arabic text: type designations ("777-300ER", "A330-900", "P&WC PT6C-67C"),
 * number ranges ("11.86–12.45"), Latin names in brackets ("(Rudder Pedals)") and figures with
 * Latin units ("1,588 L"). Left to the bidirectional algorithm, their pieces are reordered
 * right-to-left ("300ER-777", "85.24–18.18"). Each whole run is wrapped in a left-to-right
 * isolate (U+2066 … U+2069) so it reads exactly as written. Plain numbers are left alone.
 * A short bracketed term ("(Taxi Lights)") is also kept on one line (no-break spaces): broken
 * across two lines, its halves land at opposite ends of the lines and the brackets look swapped.
 */
const LATIN_RUN = /[A-Za-z0-9(±][A-Za-z0-9 .,&/+()±°%×'’\-\u2010\u2011\u2013]*[A-Za-z0-9)%°]/g
const NEEDS_ISOLATE = /[A-Za-z]|\d[-\u2010\u2011\u2013/]\d|\d ?× ?\d/
const SHORT_BRACKETED = /^\([^()]{1,32}\)$/
export function isolateLatin(text: string) {
  if (text.includes('\u2066')) return text
  return text.replace(LATIN_RUN, (run) => {
    if (!NEEDS_ISOLATE.test(run)) return run
    // A bracket whose partner is in the Arabic text ("(وفق مجلة Aircraft …)") stays outside the isolate,
    // so the paragraph mirrors it with its partner.
    let lead = ''
    let tail = ''
    const count = (c: string) => run.split(c).length - 1
    if (run.endsWith(')') && count(')') > count('(')) [run, tail] = [run.slice(0, -1), ')']
    if (run.startsWith('(') && count('(') > count(')')) [run, lead] = [run.slice(1), '(']
    return `${lead}\u2066${SHORT_BRACKETED.test(run) ? run.replace(/ /g, '\u00a0') : run}\u2069${tail}`
  })
}

/** Picks the current language from a `{ en, ar }` content value. */
export function useL() {
  const lang = useStore((s) => s.lang)
  return (text: LocalText | undefined) => (text ? (lang === 'ar' ? isolateLatin(text.ar) : text.en) : '')
}
