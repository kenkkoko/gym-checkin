// A member's color is one of Master UI's category hues.
export const mark = color => `var(--color-category-${color}-mark)`
export const initials = name => (name || '?').trim().slice(0, name && /^[\x00-\x7f]/.test(name) ? 2 : 1).toUpperCase()
