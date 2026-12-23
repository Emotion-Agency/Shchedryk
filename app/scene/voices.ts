type Voice = { name: string; greeting: string }

export const TREE = 'tree'

export const VOICES: Record<string, Voice> = {
  musicbox: { name: 'Music box', greeting: 'The music box wakes up' },
  tsymbaly: { name: 'Dulcimer', greeting: 'The dulcimer joins in' },
  cello: { name: 'Cello', greeting: 'The cello joins in' },
  strings: { name: 'Violins', greeting: 'The violins join in' },
  altos: { name: 'Altos', greeting: 'The altos begin to sing' },
  sopilka: { name: 'Flute', greeting: 'The flute joins in' },
  sopranos: { name: 'Sopranos', greeting: 'The sopranos begin to sing' },
  bells: { name: 'Church bells', greeting: 'The church bells ring' },
  [TREE]: { name: 'The great tree', greeting: '' },
}
