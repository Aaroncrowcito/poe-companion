// Interpretación de líneas de logs/Client.txt (lo que escribe el propio juego).
// Leer este archivo está permitido: es texto plano, no memoria del juego.

export type LogEvent =
  | { type: 'area'; areaId: string; areaLevel: number; time?: string }
  | { type: 'zone'; zone: string; time?: string }
  | { type: 'level'; character: string; characterClass: string; level: number; time?: string }

const TIME = /^(\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}:\d{2})/
// "... : You have entered Clearfell."
const ENTERED = /: You have entered (.+?)\.?$/
// "... [SCENE] Set Source [Clearfell]"
const SCENE = /\[SCENE\] Set Source \[(.+?)\]/
// "... : Name (Mercenary) is now level 12"
const LEVEL = /: (\S+) \(([^)]+)\) is now level (\d+)/

const IGNORED_SCENES = new Set(['(null)', '(unknown)'])

// '... Generating level 2 area "G1_2" with seed 12345' — da el ID interno de la zona y su nivel.
const GENERATING = /Generating level (\d+) area "([^"]+)"/

export function parseLogLine(line: string): LogEvent | null {
  const time = TIME.exec(line)?.[1]
  const gen = GENERATING.exec(line)
  if (gen) return { type: 'area', areaId: gen[2].toLowerCase(), areaLevel: Number(gen[1]), time }
  const level = LEVEL.exec(line)
  if (level) {
    return { type: 'level', character: level[1], characterClass: level[2], level: Number(level[3]), time }
  }
  const scene = SCENE.exec(line)
  if (scene && !IGNORED_SCENES.has(scene[1])) return { type: 'zone', zone: scene[1], time }
  const entered = ENTERED.exec(line)
  if (entered) return { type: 'zone', zone: entered[1], time }
  return null
}
