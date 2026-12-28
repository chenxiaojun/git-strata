export const mineral = (index: number) => `var(--rock-${index % 8})`
export const faultColor = (delta: number) => delta < 0 ? 'var(--loss)' : 'var(--gain)'
