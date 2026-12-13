import type ExplorerPage from './App'
import type { Intro as TitleCard } from './ui/Intro'

let loaded: typeof ExplorerPage | null = null
let titleCard: typeof TitleCard | null = null

/**
 * The explorer's code, fetched on demand. The aircraft route asks for it; the hangar asks already at the
 * tap on Explore, so it arrives during the exit animation instead of after it.
 */
export const loadExplorer = () =>
  import('./App').then((module) => {
    loaded = module.default
    return module
  })

/**
 * The explorer, once its code is in. A page that suspends for a moment shows its fallback, and React then
 * holds the content back for 300 ms; an aircraft opened from the hangar has its code and lessons by then,
 * so it renders straight away.
 */
export const loadedExplorer = () => loaded

/** The title card's code, fetched with the explorer's from the hangar for the same reason. */
export const loadTitleCard = () =>
  import('./ui/Intro').then((module) => {
    titleCard = module.Intro
    return { default: module.Intro }
  })

/** The title card, once its code is in: the hangar's loading bar gives way to it without a gap. */
export const loadedTitleCard = () => titleCard

/** Marks a promise with its outcome the way React's use() reads it, so a page that renders after it settled does not suspend. */
export function withOutcome<T>(promise: Promise<T>): Promise<T> {
  const tracked = promise as Promise<T> & { status?: string; value?: T; reason?: unknown }
  if (tracked.status === undefined) {
    tracked.status = 'pending'
    tracked.then(
      (value) => {
        tracked.status = 'fulfilled'
        tracked.value = value
      },
      (reason) => {
        tracked.status = 'rejected'
        tracked.reason = reason
      },
    )
  }
  return promise
}
