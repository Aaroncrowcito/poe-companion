// Parser del texto que PoE2 copia al portapapeles con Ctrl+C / Ctrl+Alt+C.
// Puro y sin dependencias para poder testearlo con muestras reales.

export type Rarity = 'Normal' | 'Magic' | 'Rare' | 'Unique' | 'Currency' | 'Gem' | 'Unknown'

export type ModSource =
  | 'explicit'
  | 'implicit'
  | 'rune'
  | 'enchant'
  | 'crafted'
  | 'desecrated'
  | 'fractured'

export interface ParsedMod {
  /** Línea tal como se muestra, sin rangos ni sufijos (implicit), (rune)… */
  text: string
  /** Texto con los números sustituidos por '#', para buscar el stat en trade. */
  template: string
  /** Valores numéricos en orden de aparición. */
  values: number[]
  source: ModSource
  /** Info opcional de Ctrl+Alt+C: "Prefix", "Suffix", tier… */
  affix?: 'prefix' | 'suffix'
  tier?: number
  /** Nombre del afijo de Ctrl+Alt+C ("Hale", "of the Lynx"). */
  affixName?: string
  /** Las líneas de un mismo mod (bajo la misma cabecera { }) comparten número. */
  header?: number
}

export interface ParsedItem {
  itemClass: string
  rarity: Rarity
  name: string
  baseType: string
  itemLevel?: number
  quality?: number
  stackSize?: number
  waystoneTier?: number
  gemLevel?: number
  corrupted: boolean
  unidentified: boolean
  mirrored: boolean
  sockets?: number
  mods: ParsedMod[]
  /** Propiedades defensivas/ofensivas: "Armour" -> 500 */
  properties: Record<string, number>
  raw: string
}

const SEPARATOR = '--------'
const SOURCE_SUFFIX = /\s*\((implicit|rune|enchant|crafted|desecrated|fractured)\)\s*$/i
const IGNORED_SUFFIX = /\s*\((augmented|unmet)\)\s*$/i
const RANGE = /(\d+(?:\.\d+)?)\(\s*-?\d+(?:\.\d+)?\s*-\s*-?\d+(?:\.\d+)?\s*\)/g
const NUMBER = /-?\d+(?:\.\d+)?/g

export class ItemParseError extends Error {}

export function looksLikeItem(text: string): boolean {
  return /^(Item Class|Rarity):/m.test(text)
}

function normaliseNumberText(line: string): string {
  // "+35(30-40) to maximum Life" -> "+35 to maximum Life"
  // PoE usa a veces el signo menos tipográfico.
  return line.replace(RANGE, '$1').replace(/−/g, '-').trim()
}

export function toTemplate(text: string): { template: string; values: number[] } {
  const values: number[] = []
  // "+35" / "-10" -> "+#" (así aparecen los stats en trade: "+# to maximum Life").
  const template = text.replace(/([+-]?)(\d+(?:\.\d+)?)/g, (_m, sign: string, num: string) => {
    values.push(sign === '-' ? -Number(num) : Number(num))
    return sign ? '+#' : '#'
  })
  return { template, values }
}

function parseRarity(value: string): Rarity {
  const v = value.trim() as Rarity
  return ['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem'].includes(v) ? v : 'Unknown'
}

export function parseItem(rawText: string): ParsedItem {
  const raw = rawText.replace(/\r\n/g, '\n').trim()
  if (!looksLikeItem(raw)) throw new ItemParseError('El portapapeles no contiene un objeto de PoE2')

  const sections = raw
    .split(new RegExp(`^${SEPARATOR}$`, 'm'))
    .map((s) => s.split('\n').map((l) => l.trim()).filter(Boolean))
    .filter((s) => s.length > 0)

  const header = sections[0]
  const item: ParsedItem = {
    itemClass: '',
    rarity: 'Unknown',
    name: '',
    baseType: '',
    corrupted: false,
    unidentified: false,
    mirrored: false,
    mods: [],
    properties: {},
    raw,
  }

  const nameLines: string[] = []
  for (const line of header) {
    if (line.startsWith('Item Class:')) item.itemClass = line.slice('Item Class:'.length).trim()
    else if (line.startsWith('Rarity:')) item.rarity = parseRarity(line.slice('Rarity:'.length))
    else nameLines.push(line)
  }
  if (nameLines.length >= 2) {
    item.name = nameLines[0]
    item.baseType = nameLines[1]
  } else {
    item.name = nameLines[0] ?? ''
    item.baseType = nameLines[0] ?? ''
  }

  let pendingAffix: { affix?: 'prefix' | 'suffix'; tier?: number; name?: string; idx: number } | null = null
  let headers = 0

  for (const section of sections.slice(1)) {
    let sectionHasMods = false
    const sectionMods: ParsedMod[] = []

    for (const line of section) {
      // Cabeceras de modificador de Ctrl+Alt+C: { Prefix Modifier "Hale" (Tier: 5) — Life }
      if (line.startsWith('{')) {
        const affix = /Prefix/i.test(line) ? 'prefix' : /Suffix/i.test(line) ? 'suffix' : undefined
        const tierMatch = /(?:Tier|Rank):\s*(\d+)/i.exec(line)
        const nameMatch = /"([^"]+)"/.exec(line)
        pendingAffix = { affix, tier: tierMatch ? Number(tierMatch[1]) : undefined, name: nameMatch?.[1], idx: ++headers }
        sectionHasMods = true
        continue
      }

      const kv = /^([A-Za-z' ]+):\s*(.*)$/.exec(line)
      if (kv) {
        const key = kv[1].trim()
        const value = kv[2].replace(IGNORED_SUFFIX, '').trim()
        const num = Number((value.match(NUMBER) ?? [])[0])
        switch (key) {
          case 'Item Level':
            item.itemLevel = num
            continue
          case 'Quality':
            item.quality = num
            continue
          case 'Stack Size':
            item.stackSize = num
            continue
          case 'Waystone Tier':
            item.waystoneTier = num
            continue
          case 'Level':
            if (item.rarity === 'Gem') item.gemLevel = num
            continue
          case 'Sockets':
            item.sockets = value.split(/\s+/).filter(Boolean).length
            continue
          case 'Requires':
          case 'Requirements':
          case 'Note':
            continue
          default:
            if (!Number.isNaN(num) && !/\(implicit|rune|enchant\)/.test(line)) {
              item.properties[key] = num
              continue
            }
        }
      }

      if (line === 'Corrupted') { item.corrupted = true; continue }
      if (line === 'Unidentified') { item.unidentified = true; continue }
      if (line === 'Mirrored') { item.mirrored = true; continue }

      // Línea de modificador.
      const sourceMatch = SOURCE_SUFFIX.exec(line)
      const source = (sourceMatch?.[1].toLowerCase() as ModSource | undefined) ?? 'explicit'
      const cleaned = normaliseNumberText(line.replace(SOURCE_SUFFIX, ''))
      if (!/[a-z]/i.test(cleaned)) continue
      const { template, values } = toTemplate(cleaned)
      const mod: ParsedMod = { text: cleaned, template, values, source }
      if (pendingAffix) {
        mod.affix = pendingAffix.affix
        mod.tier = pendingAffix.tier
        mod.affixName = pendingAffix.name
        mod.header = pendingAffix.idx
      }
      sectionMods.push(mod)
    }

    // Una sección solo cuenta como mods si tiene cabeceras { } o líneas con números/sufijos,
    // para no confundir texto descriptivo (flavour text) con mods.
    const looksLikeMods =
      sectionHasMods ||
      sectionMods.some((m) => m.values.length > 0 || m.source !== 'explicit')
    if (looksLikeMods && item.rarity !== 'Currency' && item.rarity !== 'Gem') {
      item.mods.push(...sectionMods)
    }
    pendingAffix = null
  }

  return item
}
