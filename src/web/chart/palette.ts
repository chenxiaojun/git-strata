export const mineralToken = (index: number, other = false) => other ? '--muted' : '--rock-' + index % 8
export const mineral = (index: number, other = false) => `var(${mineralToken(index, other)})`
export const faultColor = (delta: number) => delta < 0 ? 'var(--loss)' : 'var(--gain)'
