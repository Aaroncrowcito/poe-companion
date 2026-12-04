// Construcción de consultas para la API oficial de trade2 de pathofexile.com.
// Los IDs de stats se descargan en tiempo de ejecución (/api/trade2/data/stats),
// así no hay que mantener una base de datos propia de mods.

import type { ModSource, ParsedItem, ParsedMod } from './itemParser'

export interface TradeStatEntry {
  id: string
  text: string
  type: string
}
export interface TradeStatGroup {
  id: string
  label: string
  entries: TradeStatEntry[]
}
export interface TradeStaticEntry {
  id: string
  text: string
  image?: string
}
export interface TradeStaticGroup {
  id: string
  label: string | null
  entries: TradeStaticEntry[]
}

/** Índice "plantilla de texto" -> entradas de stat, separado por tipo de origen. */
export type StatIndex = Map<string, TradeStatEntry[]>

export function normaliseStatText(text: string): string {
  return text
    .replace(/−/g, '-')
    .replace(/[+-]?#/g, '+#')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function buildStatIndex(groups: TradeStatGroup[]): StatIndex {
  const index: StatIndex = new Map()
  for (const group of groups) {
    for (const entry of group.entries) {
      // Algunas entradas tienen varias líneas (mods híbridos); se indexa cada una.
      for (const line of entry.text.split('\n')) {
        const key = `${entry.type}|${normaliseStatText(line.replace(/\s*\(Local\)$/i, ''))}`
        const list = index.get(key) ?? []
        list.push(entry)
        index.set(key, list)
      }
    }
  }
  return index
}

const LOCAL_CLASSES =
  /Armour|Helmet|Gloves|Boots|Shield|Foci|Bow|Crossbow|Wand|Staff|Staves|Sceptre|Mace|Spear|Claw|Dagger|Sword|Flail|Axe|Quiver/i

export function findStat(
  index: StatIndex,
  mod: ParsedMod,
  itemClass: string,
): TradeStatEntry | undefined {
  const tryTypes: ModSource[] = [mod.source]
  if (mod.source === 'fractured' || mod.source === 'desecrated') tryTypes.push('explicit')
  for (const type of tryTypes) {
    const candidates = index.get(`${type}|${normaliseStatText(mod.template)}`)
    if (!candidates?.length) continue
    if (candidates.length === 1) return candidates[0]
    const wantsLocal = LOCAL_CLASSES.test(itemClass)
    return (
      candidates.find((c) => /\(Local\)/i.test(c.text) === wantsLocal) ?? candidates[0]
    )
  }
  return undefined
}

export interface StatFilterDraft {
  mod: ParsedMod
  stat?: TradeStatEntry
  enabled: boolean
  min?: number
}

/** Por defecto se pide como mínimo el 90 % del valor que tiene el objeto. */
export function defaultMin(mod: ParsedMod): number | undefined {
  if (!mod.values.length) return undefined
  const avg = mod.values.reduce((a, b) => a + b, 0) / mod.values.length
  const min = avg >= 0 ? Math.floor(avg * 0.9) : Math.ceil(avg * 1.1)
  return Number.isFinite(min) ? min : undefined
}

export function draftStatFilters(
  item: ParsedItem,
  index: StatIndex | null,
): StatFilterDraft[] {
  return item.mods.map((mod) => {
    const stat = index ? findStat(index, mod, item.itemClass) : undefined
    return {
      mod,
      stat,
      // Los implícitos y runas se desactivan por defecto: suelen venir de la base.
      enabled: !!stat && (mod.source === 'explicit' || mod.source === 'fractured' || mod.source === 'desecrated'),
      min: defaultMin(mod),
    }
  })
}

// Mapa aproximado Item Class -> categoría de trade2. Si una clase no está, la
// búsqueda se hace por base (type), que funciona igual de bien para raros.
export const CATEGORY_BY_CLASS: Record<string, string> = {
  Rings: 'accessory.ring',
  Amulets: 'accessory.amulet',
  Belts: 'accessory.belt',
  'Body Armours': 'armour.chest',
  Helmets: 'armour.helmet',
  Gloves: 'armour.gloves',
  Boots: 'armour.boots',
  Shields: 'armour.shield',
  Bucklers: 'armour.buckler',
  Foci: 'armour.focus',
  Quivers: 'armour.quiver',
  Bows: 'weapon.bow',
  Crossbows: 'weapon.crossbow',
  Wands: 'weapon.wand',
  Staves: 'weapon.staff',
  Quarterstaves: 'weapon.warstaff',
  Sceptres: 'weapon.sceptre',
  'One Hand Maces': 'weapon.onemace',
  'Two Hand Maces': 'weapon.twomace',
  Spears: 'weapon.spear',
  Flails: 'weapon.flail',
  Jewels: 'jewel',
  Waystones: 'map.waystone',
}

export interface TradeQueryOptions {
  onlineOnly: boolean
  useBaseType: boolean
  minItemLevel?: number
  includeCorrupted: boolean
}

export function buildTradeQuery(
  item: ParsedItem,
  filters: StatFilterDraft[],
  opts: TradeQueryOptions,
): Record<string, unknown> {
  const query: Record<string, any> = {
    status: { option: opts.onlineOnly ? 'online' : 'any' },
    stats: [{ type: 'and', filters: [] as unknown[] }],
    filters: {},
  }

  if (item.rarity === 'Unique' && item.name && item.name !== item.baseType) {
    query.name = item.name
    query.type = item.baseType
  } else if (opts.useBaseType && item.baseType && item.rarity !== 'Magic') {
    query.type = item.baseType
  }

  const category = CATEGORY_BY_CLASS[item.itemClass]
  if (category && !query.type) {
    query.filters.type_filters = { filters: { category: { option: category } } }
  }
  if (item.rarity === 'Unique') {
    query.filters.type_filters ??= { filters: {} }
    query.filters.type_filters.filters.rarity = { option: 'unique' }
  }

  const misc: Record<string, unknown> = {}
  if (opts.minItemLevel) misc.ilvl = { min: opts.minItemLevel }
  if (!opts.includeCorrupted) misc.corrupted = { option: 'false' }
  if (item.gemLevel) misc.gem_level = { min: item.gemLevel }
  if (Object.keys(misc).length) query.filters.misc_filters = { filters: misc }

  if (item.waystoneTier) {
    query.filters.map_filters = { filters: { map_tier: { min: item.waystoneTier, max: item.waystoneTier } } }
  }

  for (const f of filters) {
    if (!f.enabled || !f.stat) continue
    query.stats[0].filters.push({
      id: f.stat.id,
      value: f.min !== undefined ? { min: f.min } : {},
      disabled: false,
    })
  }

  return { query, sort: { price: 'asc' } }
}

// ---- Respuestas ----

export interface TradeListing {
  id: string
  price?: { amount: number; currency: string }
  account: string
  indexed: string
  itemName: string
}

export function summariseFetch(result: any[]): TradeListing[] {
  return (result ?? [])
    .filter(Boolean)
    .map((r) => ({
      id: r.id,
      price: r.listing?.price
        ? { amount: r.listing.price.amount, currency: r.listing.price.currency }
        : undefined,
      account: r.listing?.account?.name ?? '?',
      indexed: r.listing?.indexed ?? '',
      itemName: [r.item?.name, r.item?.typeLine].filter(Boolean).join(' '),
    }))
}

/** Busca el id de exchange (p.ej. "exalted") de una moneda por su nombre visible. */
export function findStaticId(groups: TradeStaticGroup[], name: string): string | undefined {
  const target = name.trim().toLowerCase()
  for (const g of groups) {
    for (const e of g.entries) if (e.text.toLowerCase() === target) return e.id
  }
  return undefined
}

export interface ExchangeOffer {
  /** Cuánto pide el vendedor en la moneda de pago por cada 1 unidad del objeto. */
  ratio: number
  stock: number
  account: string
}

export function summariseExchange(result: Record<string, any> | any[]): ExchangeOffer[] {
  const rows = Array.isArray(result) ? result : Object.values(result ?? {})
  const offers: ExchangeOffer[] = []
  for (const r of rows) {
    for (const o of r?.listing?.offers ?? []) {
      const pay = o.exchange?.amount
      const get = o.item?.amount
      if (!pay || !get) continue
      offers.push({ ratio: pay / get, stock: o.item?.stock ?? 0, account: r.listing?.account?.name ?? '?' })
    }
  }
  return offers.sort((a, b) => a.ratio - b.ratio)
}
