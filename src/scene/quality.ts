/**
 * Phones and tablets draw a lighter picture: a smaller shadow, single-layer paint and no
 * contact shading. Computers with a mouse get the full one.
 */
const query = (q: string) => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches
export const liteGraphics = query('(pointer: coarse)') || !query('(min-width: 760px)')
