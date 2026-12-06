// Precios de la moneda de PoE2 desde poe.ninja (agrega el mercado de intercambio oficial).
// Se usan en el simulador de crafteo (coste de cada estrategia) y en Economía (valor de lo que tienes a la venta).
import { net } from 'electron'

const UA = 'poe-companion/0.2.0 (open-source overlay, not affiliated with GGG)'
/** Todo lo que poe.ninja agrega del mercado de intercambio: orbes, omens, esencias, huesos, runas, fragmentos… */
const TYPES = ['Currency', 'Ritual', 'Essences', 'Abyss', 'Fragments', 'Runes', 'Delirium', 'Breach', 'Expedition', 'UncutGems', 'LineageSupportGems', 'SoulCores', 'Idols', 'Verisium']
const cache = new Map<string, { at: number; prices: Promise<Record<string, number>> }>()

/** Precio en exaltadas de cada moneda por nombre (caché de 30 min por liga). */
export function ninjaPrices(league: string): Promise<Record<string, number>> {
  const c = cache.get(league)
  if (c && Date.now() - c.at < 30 * 60_000) return c.prices
  const prices = (async () => {
    const out: Record<string, number> = {}
    for (const type of TYPES) {
      const url = `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(league)}&type=${type}`
      const res = await net.fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } })
      if (!res.ok) {
        // Una categoría que falte no debe dejar sin precios al resto (la de moneda sí es imprescindible).
        if (type === 'Currency') throw new Error(`poe.ninja respondió ${res.status}`)
        continue
      }
      const d = (await res.json()) as {
        core: { primary: string; rates: Record<string, number> }
        lines: { id: string; primaryValue: number }[]
        items: { id: string; name: string }[]
      }
      // primaryValue va en la moneda principal (divinas); rates.exalted = exaltadas por divina.
      const toEx = d.core.primary === 'exalted' ? 1 : d.core.rates.exalted
      const names = new Map(d.items.map((i) => [i.id, i.name]))
      for (const l of d.lines) {
        const name = names.get(l.id)
        if (name && l.primaryValue > 0 && toEx) out[name] = l.primaryValue * toEx
      }
    }
    out['Exalted Orb'] = 1
    return out
  })()
  cache.set(league, { at: Date.now(), prices })
  prices.catch(() => cache.delete(league))
  return prices
}
