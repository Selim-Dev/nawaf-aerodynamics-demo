/**
 * The shortcut a key press stands for. On an Arabic keyboard the keys give Arabic
 * letters, so the key's place on the keyboard is used there instead.
 */
export function shortcutKey(e: { key: string; code: string; shiftKey: boolean }): string {
  if (e.key.length !== 1) return e.key
  if (/[!-~]/.test(e.key)) return e.key.toLowerCase()
  if (e.key === '؟') return '?'
  if (e.code === 'Slash') return e.shiftKey ? '?' : '/'
  return /^(?:Key|Digit)([A-Z0-9])$/.exec(e.code)?.[1].toLowerCase() ?? e.key
}
