export type Hint = { text: string; keys?: string[]; ending?: string }

export const ARROWS = ['←', '↑', '↓', '→']

const KEYBOARD = {
  lead: { text: 'Fly with', keys: ARROWS, ending: 'to the golden stars' },
  draw: {
    text: 'Hold',
    keys: ['Space'],
    ending: 'as you fly to draw light on the snow',
  },
  fireworks: {
    text: 'Press',
    keys: ['F'],
    ending: 'or click the sky for fireworks',
  },
}

const TOUCH = {
  lead: { text: 'Lead the swallow with your finger to the golden stars' },
  draw: { text: 'Turn on Draw and run a finger across the snow' },
  fireworks: { text: 'Tap the sky for fireworks' },
}

const ANYWHERE = {
  tree: { text: 'The whole village is awake. Now fly to the great tree' },
  oneLeft: { text: 'Only one dark house is left' },
}

export const hintsFor = (isTouch: boolean) => ({
  ...(isTouch ? TOUCH : KEYBOARD),
  ...ANYWHERE,
})
