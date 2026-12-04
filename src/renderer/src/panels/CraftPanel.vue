<script setup lang="ts">
// Simulador de crafteo de PoE2: eliges una base y nivel de objeto y aplicas orbes, omens, esencias y
// huesos de desecración con las reglas del juego. Los mods, tiers y esencias salen del motor de Path of
// Building (los mismos datos que usa PoB). Los pesos reales de cada mod no son públicos: todos los mods
// posibles tienen la misma probabilidad, así que los porcentajes son orientativos.
import { computed, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { ClipboardPaste, Copy, FlaskConical, RotateCcw, Sparkles, Undo2 } from 'lucide-vue-next'
import { api } from '../store'
import { engine, initEngine, pob } from '../pob/state'
import art from '../../../shared/data/itemArt.json'
import {
  CraftDb, CraftError, MIN_MOD_LEVEL, addChances, applyCurrency, applyEssence, chooseReveal, freeSlots, itemText, modRanges,
  modText, newItem, rerollReveal, importItem, modTier, nextStep, applyStep, stepLabel, simulatePlan, planCost, currencyName,
  PLAN_VARIANTS, OMEN_EN, type CraftData, type CraftItem, type CraftMod, type CurrencyId, type ItemMod, type OmenId, type CraftGoal,
  type PlanResult, type PlanStep,
} from '../../../shared/craft'
import { ItemParseError, parseItem } from '../../../shared/itemParser'
import { exaltedPrices } from '../tradeData'
import type { PobItemCompare } from '../../../shared/pob'
import ChangeList from '../components/pob/ChangeList.vue'
import { slotLabel } from '../pob/labels'

const ART = art as { bases: Record<string, string>; currency: Record<string, string> }
const icon = (name: string) => (ART.currency[name] ? `./items/${ART.currency[name]}` : '')
const baseArt = (name: string) => (ART.bases[name] ? `./items/${ART.bases[name]}` : '')

onMounted(initEngine)

// ---------------------------------------------------------------- datos
const db = shallowRef<CraftDb | null>(null)
let raw: CraftData | null = null
const loadError = ref('')
const loading = ref(false)
async function load() {
  if (db.value || loading.value || !engine.value?.root) return
  loading.value = true
  loadError.value = ''
  try {
    raw = await api.pob.craftData()
    db.value = new CraftDb(raw, s.genesis)
  } catch (e) {
    loadError.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    loading.value = false
  }
}
watch(() => engine.value?.root, load, { immediate: true })

// ---------------------------------------------------------------- estado (se guarda)
const KEY = 'poe-companion.craft'
interface Saved { genesis: boolean; type: string; base: string; ilvl: number; item: CraftItem | null; history: { item: CraftItem; label: string }[]; spent: Record<string, number>; tier: '' | '2' | '3' }
const saved: Saved = (() => {
  const d: Saved = { genesis: false, type: 'Ring', base: '', ilvl: 82, item: null, history: [], spent: {}, tier: '' }
  try {
    return { ...d, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return d
  }
})()
const s = reactive(saved)
watch(s, () => localStorage.setItem(KEY, JSON.stringify(s)), { deep: true })
watch(() => s.genesis, (g) => raw && (db.value = new CraftDb(raw, g)))

const TYPE_ES: Record<string, string> = {
  Amulet: 'Amuletos', Ring: 'Anillos', Belt: 'Cinturones', 'Body Armour': 'Armaduras', Helmet: 'Cascos', Gloves: 'Guantes', Boots: 'Botas',
  Shield: 'Escudos', Focus: 'Focos', Quiver: 'Carcajs', Bow: 'Arcos', Crossbow: 'Ballestas', Wand: 'Varitas', Staff: 'Bastones', Sceptre: 'Cetros',
  'One Hand Sword': 'Espadas 1M', 'Two Hand Sword': 'Espadas 2M', 'One Hand Axe': 'Hachas 1M', 'Two Hand Axe': 'Hachas 2M',
  'One Hand Mace': 'Mazas 1M', 'Two Hand Mace': 'Mazas 2M', Spear: 'Lanzas', Flail: 'Mayales', Claw: 'Garras', Dagger: 'Dagas', Talisman: 'Talismanes',
}
const types = computed(() => {
  if (!db.value) return []
  const seen = new Map<string, number>()
  for (const b of db.value.data.bases) if (baseArt(b.name) && db.value.pool(b.name).length) seen.set(b.type, (seen.get(b.type) ?? 0) + 1)
  return [...seen.keys()].sort((a, b) => (TYPE_ES[a] ?? a).localeCompare(TYPE_ES[b] ?? b, 'es'))
})
const bases = computed(() => (db.value?.data.bases ?? []).filter((b) => b.type === s.type && baseArt(b.name)).sort((a, b) => b.lvl - a.lvl || a.name.localeCompare(b.name)))
watch(bases, (list) => {
  if (list.length && !list.some((b) => b.name === s.base)) s.base = list[0].name
})

function start() {
  if (!s.base) return
  plans.value = []
  step.value = null
  importNote.value = ''
  s.item = newItem(s.base, Math.max(1, Math.min(100, Math.round(s.ilvl) || 1)))
  s.history = []
  s.spent = {}
  error.value = ''
  test.value = null
}

// ---------------------------------------------------------------- moneda
const TIERED: { id: 'transmute' | 'augment' | 'regal' | 'exalt' | 'chaos'; es: string; en: string; hint: string }[] = [
  { id: 'transmute', es: 'Transmutación', en: 'Orb of Transmutation', hint: 'Normal → mágico con 1 mod' },
  { id: 'augment', es: 'Aumento', en: 'Orb of Augmentation', hint: 'Añade 1 mod a un mágico' },
  { id: 'regal', es: 'Regio', en: 'Regal Orb', hint: 'Mágico → raro, añade 1 mod' },
  { id: 'exalt', es: 'Exaltado', en: 'Exalted Orb', hint: 'Añade 1 mod a un raro' },
  { id: 'chaos', es: 'Caos', en: 'Chaos Orb', hint: 'Quita 1 mod al azar y añade otro' },
]
const TIER_PREFIX = { '': '', '2': 'Greater ', '3': 'Perfect ' } as const
const tieredName = (en: string) => TIER_PREFIX[s.tier] + en
const BONE = computed(() => {
  const t = db.value?.bases.get(s.item?.base ?? s.base)?.type ?? ''
  return /Ring|Amulet|Belt/.test(t) ? 'Preserved Collarbone' : /Helmet|Gloves|Boots|Body|Shield|Focus|Buckler/.test(t) ? 'Preserved Rib' : 'Preserved Jawbone'
})
const OTHERS = computed(() => [
  { id: 'alchemy' as CurrencyId, es: 'Alquimia', en: 'Orb of Alchemy', hint: 'Normal o mágico → raro con 4 mods' },
  { id: 'annul' as CurrencyId, es: 'Anulación', en: 'Orb of Annulment', hint: 'Quita 1 mod al azar' },
  { id: 'divine' as CurrencyId, es: 'Divino', en: 'Divine Orb', hint: 'Nuevos valores para los mods' },
  { id: 'fracture' as CurrencyId, es: 'Fractura', en: 'Fracturing Orb', hint: 'Raro con 4+ mods: fija 1 mod al azar (ya no se puede quitar)' },
  { id: 'desecrate' as CurrencyId, es: 'Desecración', en: BONE.value, hint: 'Añade un mod profanado sin revelar (1 por objeto). Se revela eligiendo entre 3.' },
  { id: 'vaal' as CurrencyId, es: 'Vaal', en: 'Vaal Orb', hint: 'Corrompe: resultado impredecible (simplificado)' },
])

// ---------------------------------------------------------------- omens
interface OmenDef { id: OmenId; en: string; hint: string; vs?: OmenId }
const OMENS: { cur: string; list: OmenDef[] }[] = [
  { cur: 'Caos', list: [
    { id: 'whittling', en: 'Omen of Whittling', hint: 'Quita el mod de menor nivel' },
    { id: 'sinistralErasure', en: 'Omen of Sinistral Erasure', hint: 'Solo quita prefijos', vs: 'dextralErasure' },
    { id: 'dextralErasure', en: 'Omen of Dextral Erasure', hint: 'Solo quita sufijos', vs: 'sinistralErasure' },
  ] },
  { cur: 'Alquimia', list: [
    { id: 'sinistralAlchemy', en: 'Omen of Sinistral Alchemy', hint: 'Máximo de prefijos', vs: 'dextralAlchemy' },
    { id: 'dextralAlchemy', en: 'Omen of Dextral Alchemy', hint: 'Máximo de sufijos', vs: 'sinistralAlchemy' },
  ] },
  { cur: 'Regio', list: [
    { id: 'sinistralCoronation', en: 'Omen of Sinistral Coronation', hint: 'Añade un prefijo', vs: 'dextralCoronation' },
    { id: 'dextralCoronation', en: 'Omen of Dextral Coronation', hint: 'Añade un sufijo', vs: 'sinistralCoronation' },
  ] },
  { cur: 'Exaltado', list: [
    { id: 'greaterExaltation', en: 'Omen of Greater Exaltation', hint: 'Añade 2 mods' },
    { id: 'sinistralExaltation', en: 'Omen of Sinistral Exaltation', hint: 'Solo prefijos', vs: 'dextralExaltation' },
    { id: 'dextralExaltation', en: 'Omen of Dextral Exaltation', hint: 'Solo sufijos', vs: 'sinistralExaltation' },
  ] },
  { cur: 'Anulación', list: [
    { id: 'greaterAnnulment', en: 'Omen of Greater Annulment', hint: 'Quita 2 mods' },
    { id: 'sinistralAnnulment', en: 'Omen of Sinistral Annulment', hint: 'Solo quita prefijos', vs: 'dextralAnnulment' },
    { id: 'dextralAnnulment', en: 'Omen of Dextral Annulment', hint: 'Solo quita sufijos', vs: 'sinistralAnnulment' },
    { id: 'light', en: 'Omen of Light', hint: 'Solo quita el mod profanado' },
  ] },
  { cur: 'Desecración', list: [
    { id: 'sinistralNecromancy', en: 'Omen of Sinistral Necromancy', hint: 'El profanado será prefijo', vs: 'dextralNecromancy' },
    { id: 'dextralNecromancy', en: 'Omen of Dextral Necromancy', hint: 'El profanado será sufijo', vs: 'sinistralNecromancy' },
    { id: 'abyssalEchoes', en: 'Omen of Abyssal Echoes', hint: 'Puedes cambiar las 3 opciones una vez' },
    { id: 'sovereign', en: 'Omen of the Sovereign', hint: 'Solo mods de Ulaman', vs: 'liege' },
    { id: 'liege', en: 'Omen of the Liege', hint: 'Solo mods de Amanamu', vs: 'blackblooded' },
    { id: 'blackblooded', en: 'Omen of the Blackblooded', hint: 'Solo mods de Kurgal', vs: 'sovereign' },
  ] },
  { cur: 'Vaal', list: [{ id: 'corruption', en: 'Omen of Corruption', hint: 'El Vaal siempre cambia algo' }] },
]
const omens = reactive(new Set<OmenId>())
function toggleOmen(o: OmenDef) {
  if (omens.has(o.id)) return omens.delete(o.id)
  omens.add(o.id)
  // Los opuestos (izquierda/derecha, señores del abismo) se excluyen.
  for (const g of OMENS) for (const x of g.list) if (x.id !== o.id && ((x.vs === o.id || o.vs === x.id) || (['sovereign', 'liege', 'blackblooded'].includes(o.id) && ['sovereign', 'liege', 'blackblooded'].includes(x.id)))) omens.delete(x.id)
}

// ---------------------------------------------------------------- acciones
const error = ref('')
const flash = ref('')
function push(next: CraftItem, label: string, spentKey: string) {
  s.history.push({ item: s.item!, label })
  if (s.history.length > 200) s.history.shift()
  s.item = next
  s.spent[spentKey] = (s.spent[spentKey] ?? 0) + 1
  flash.value = label
  error.value = ''
  test.value = null
  step.value = null
}
function run(fn: () => void) {
  if (!db.value || !s.item) return
  try {
    fn()
  } catch (e) {
    if (e instanceof CraftError) error.value = e.message
    else throw e
  }
}
function useCurrency(id: CurrencyId, en: string) {
  run(() => {
    const r = applyCurrency(db.value!, s.item!, id, new Set(omens))
    for (const o of r.used) omens.delete(o)
    push(r.item, `${en}: ${r.log}${r.used.length ? ` (${r.used.length} omen${r.used.length > 1 ? 's' : ''})` : ''}`, en)
    for (const o of r.used) s.spent[omenName(o)] = (s.spent[omenName(o)] ?? 0) + 1
  })
}
const omenName = (id: OmenId) => OMENS.flatMap((g) => g.list).find((o) => o.id === id)!.en

const essenceId = ref('')
const essences = computed(() => {
  if (!db.value || !s.item) return []
  return db.value.essences
    .map((e) => ({ e, mod: db.value!.essenceMod(e, s.item!.base) }))
    .filter((x) => x.mod)
    .sort((a, b) => a.e.type.localeCompare(b.e.type) || a.e.lvl - b.e.lvl)
})
const essence = computed(() => essences.value.find((x) => x.e.id === essenceId.value) ?? null)
watch(essences, (l) => {
  if (!l.some((x) => x.e.id === essenceId.value)) essenceId.value = l[0]?.e.id ?? ''
})
function useEssence() {
  run(() => {
    const e = essence.value!.e
    const r = applyEssence(db.value!, s.item!, e)
    push(r.item, e.name, e.name)
  })
}
function reveal(id: string) {
  run(() => {
    s.history.push({ item: s.item!, label: 'Revelar' })
    s.item = chooseReveal(db.value!, s.item!, id)
  })
}
function reroll() {
  run(() => {
    s.item = rerollReveal(db.value!, s.item!)
  })
}
function undo() {
  step.value = null
  const h = s.history.pop()
  if (h) s.item = h.item
  error.value = ''
  test.value = null
}

// ---------------------------------------------------------------- vista del objeto
const RARITY = { normal: { c: '#c8c8c8', es: 'Normal' }, magic: { c: '#8888ff', es: 'Mágico' }, rare: { c: '#ffff77', es: 'Raro' } }
const base = computed(() => (s.item ? db.value?.bases.get(s.item.base) : null))
function tierOf(m: ItemMod) {
  if (m.unrevealed) return '?'
  if (m.essence) return 'Esencia'
  const t = db.value?.tier(s.item!.base, m)
  return t ? `T${t}` : ''
}
function rangeText(m: ItemMod) {
  return modRanges(m).map(([a, b]) => `${a}–${b}`).join(', ')
}
const sides = computed(() => {
  if (!s.item) return []
  const max = s.item.rarity === 'rare' ? 3 : s.item.rarity === 'magic' ? 1 : 0
  return (['P', 'S'] as const).map((t) => ({ t, label: t === 'P' ? 'Prefijos' : 'Sufijos', mods: s.item!.mods.filter((m) => m.t === t), free: Math.max(0, max - s.item!.mods.filter((m) => m.t === t).length) }))
})
const spentList = computed(() => Object.entries(s.spent).sort((a, b) => b[1] - a[1]))

// ---------------------------------------------------------------- mods posibles y objetivos
const filter = ref('')
const targets = reactive<Record<string, number>>({}) // grupo|lado -> tier máximo (0 = cualquiera)
/** El siguiente mod que se añadiría con la moneda que toca (transmutación, aumento, regio o exaltado). */
const nextAdd = computed(() => {
  const it = s.item
  if (!it) return null
  const fam = it.rarity === 'normal' ? 'transmute' : it.rarity === 'magic' ? (it.mods.length < 2 ? 'augment' : 'regal') : 'exalt'
  const cur = (fam + s.tier) as CurrencyId
  const asRarity = fam === 'transmute' ? 'magic' : fam === 'regal' ? 'rare' : it.rarity
  const label = TIERED.find((t) => t.id === fam)!.es
  return { cur, opts: { minLvl: MIN_MOD_LEVEL[cur], asRarity } as const, label }
})
interface GroupRow { key: string; t: 'P' | 'S'; group: string; best: CraftMod; tiers: { mod: CraftMod; tier: number; chance: number; ok: boolean }[]; chance: number; onItem: boolean }
const pool = computed<GroupRow[]>(() => {
  const d = db.value, it = s.item
  if (!d || !it || !nextAdd.value) return []
  const ch = addChances(d, it, nextAdd.value.opts)
  const groups = new Map<string, GroupRow>()
  const have = new Set(it.mods.map((m) => m.group))
  for (const m of d.pool(it.base)) {
    if (m.lvl > it.ilvl) continue
    const key = m.group + '|' + m.t
    let g = groups.get(key)
    if (!g) groups.set(key, (g = { key, t: m.t, group: m.group, best: m, tiers: [], chance: 0, onItem: have.has(m.group) }))
    const c = ch.get(m.id) ?? 0
    g.tiers.push({ mod: m, tier: d.tier(it.base, m) ?? 0, chance: c, ok: ch.has(m.id) })
    g.chance += c
    if (m.lvl > g.best.lvl) g.best = m
  }
  const q = filter.value.trim().toLowerCase()
  return [...groups.values()]
    .filter((g) => !q || g.best.lines.join(' ').toLowerCase().includes(q))
    .map((g) => ({ ...g, tiers: g.tiers.sort((a, b) => a.tier - b.tier) }))
    .sort((a, b) => a.t.localeCompare(b.t) || b.chance - a.chance || a.best.lines[0].localeCompare(b.best.lines[0]))
})
const poolSides = computed(() => (['P', 'S'] as const).map((t) => ({ t, rows: pool.value.filter((g) => g.t === t) })))
function targetChance(g: GroupRow) {
  const max = targets[g.key]
  return g.tiers.filter((x) => !max || x.tier <= max).reduce((sum, x) => sum + x.chance, 0)
}
const hit = computed(() => pool.value.filter((g) => g.key in targets).reduce((sum, g) => sum + targetChance(g), 0))
function toggleTarget(g: GroupRow) {
  if (g.key in targets) delete targets[g.key]
  else targets[g.key] = 0
}
const isTarget = (m: ItemMod) => {
  const k = (m.des ? 'D|' : '') + m.group + '|' + m.t
  if (!(k in targets) || m.unrevealed) return false
  const t = db.value?.tier(s.item!.base, m) ?? 99
  return !targets[k] || t <= targets[k]
}
const pct = (x: number) => (x * 100).toLocaleString('es-ES', { maximumFractionDigits: x < 0.01 ? 2 : 1 }) + ' %'
const expanded = ref<string | null>(null)

// ---------------------------------------------------------------- importar del juego
const importNote = ref('')
const pasteOpen = ref(false)
const pasteText = ref('')
function importText(text: string) {
  if (!db.value) return
  importNote.value = ''
  error.value = ''
  try {
    const { item, unknown } = importItem(db.value, parseItem(text))
    s.type = db.value.bases.get(item.base)!.type
    s.base = item.base
    s.ilvl = item.ilvl
    s.item = item
    s.history = []
    s.spent = {}
    test.value = null
    plans.value = []
    for (const k of Object.keys(targets)) delete targets[k]
    keepOff.clear()
    pasteOpen.value = false
    const n = item.mods.length
    importNote.value = `Importado: ${item.base}, nivel ${item.ilvl}, ${n} mod${n === 1 ? '' : 's'}.` +
      (unknown.length ? ` No reconozco: ${unknown.join(' · ')} (no se simula).` : '') +
      (text.includes('{ ') ? '' : ' Copia con Ctrl+Alt+C para que los tiers sean exactos.')
  } catch (e) {
    if (e instanceof CraftError || e instanceof ItemParseError) error.value = e.message
    else throw e
  }
}
async function pasteItem() {
  const text = await navigator.clipboard.readText()
  if (/^(Item Class|Rarity):/m.test(text)) importText(text)
  else pasteOpen.value = true
}

// ---------------------------------------------------------------- qué quieres conseguir
/** Mods actuales que NO hace falta conservar (grupo|lado). */
const keepOff = reactive(new Set<string>())
const modKey = (m: { group: string; t: string; des?: boolean }) => (m.des ? 'D|' : '') + m.group + '|' + m.t
const desPool = computed(() => {
  const d = db.value, it = s.item
  if (!d || !it) return []
  const groups = new Map<string, { key: string; t: 'P' | 'S'; group: string; best: CraftMod; tiers: number }>()
  for (const m of d.pool(it.base, true)) {
    if (m.lvl > it.ilvl) continue
    const key = 'D|' + m.group + '|' + m.t
    const g = groups.get(key)
    if (!g) groups.set(key, { key, t: m.t, group: m.group, best: m, tiers: 1 })
    else {
      g.tiers++
      if (m.lvl > g.best.lvl) g.best = m
    }
  }
  const q = filter.value.trim().toLowerCase()
  return [...groups.values()].filter((g) => !q || g.best.lines.join(' ').toLowerCase().includes(q)).sort((a, b) => a.t.localeCompare(b.t) || a.best.lines[0].localeCompare(b.best.lines[0]))
})
const goals = computed<CraftGoal[]>(() => {
  const d = db.value, it = s.item
  if (!d || !it) return []
  const out: CraftGoal[] = []
  for (const m of it.mods) {
    if (m.unrevealed || keepOff.has(modKey(m))) continue
    out.push({ group: m.group, t: m.t, des: m.des, maxTier: m.essence ? undefined : modTier(d, it.base, m), label: modText(m).join(' · ') })
  }
  for (const [key, maxTier] of Object.entries(targets)) {
    const des = key.startsWith('D|')
    const [group, t] = key.replace(/^D\|/, '').split('|') as [string, 'P' | 'S']
    if (out.some((g) => g.group === group && g.t === t && !!g.des === des)) continue
    const row = des ? desPool.value.find((x) => x.key === key) : pool.value.find((x) => x.key === key)
    out.push({ group, t, des, maxTier: maxTier || undefined, label: (row?.best.lines.join(' · ') ?? group) + (maxTier ? ` (T${maxTier} o mejor)` : '') })
  }
  return out
})
const newGoals = computed(() => goals.value.filter((g) => !s.item?.mods.some((m) => !m.unrevealed && m.group === g.group && m.t === g.t && !!m.des === !!g.des && !keepOff.has(modKey(m)))))
const sideCount = computed(() => ({ P: goals.value.filter((g) => g.t === 'P').length, S: goals.value.filter((g) => g.t === 'S').length }))
const goalProblem = computed(() => {
  if (s.item?.corrupted) return 'El objeto está corrupto: ya no se puede modificar.'
  if (sideCount.value.P > 3 || sideCount.value.S > 3) return 'Un raro solo tiene 3 prefijos y 3 sufijos: sobran objetivos.'
  if (goals.value.filter((g) => g.des).length > 1) return 'Solo puede haber un mod profanado.'
  return ''
})

/** Objetivos con los que se calculó el plan (no cambian al ir haciendo pasos). */
let planGoals: CraftGoal[] = []
const plans = ref<{ r: PlanResult; cost: number | null; perHit: number | null; cheap: boolean; safe: boolean }[]>([])
const planning = ref('')
const prices = ref<Record<string, number>>({})
const priceError = ref('')
async function plan() {
  const d = db.value, it = s.item
  if (!d || !it || goalProblem.value || !newGoals.value.length) return
  plans.value = []
  const g = (planGoals = goals.value)
  const out: PlanResult[] = []
  for (const v of PLAN_VARIANTS) {
    planning.value = `Simulando "${v.label}"…`
    await new Promise((r) => setTimeout(r, 0))
    const r = simulatePlan(d, it, g, v, 300)
    // "Con esencias" solo si alguna esencia entra en juego.
    if (v.essences && !Object.keys(r.uses).some((k) => /Essence/.test(k))) continue
    out.push(r)
  }
  planning.value = 'Buscando precios en poe.ninja…'
  priceError.value = ''
  try {
    prices.value = await exaltedPrices()
  } catch (e) {
    prices.value = {}
    priceError.value = 'No se pudieron leer los precios de poe.ninja: se compara por número de orbes.'
  }
  planning.value = ''
  const rows = out.map((r) => {
    const { cost, missing } = planCost(r, prices.value)
    const c = missing.length ? null : cost
    return { r, cost: c, perHit: c != null && r.success > 0 ? c / r.success : null, cheap: false, safe: false }
  })
  // Más barata: menor coste por objeto conseguido (con al menos un 2 % de éxito, para que la cifra sea fiable).
  // Más segura: la que más veces lo consigue sin estropear el objeto.
  const cheap = rows.filter((x) => x.r.success >= 0.02 && x.perHit != null).sort((a, b) => a.perHit! - b.perHit!)[0]
  const safe = rows.filter((x) => x.r.success > 0).sort((a, b) => b.r.success - a.r.success || (a.perHit ?? Infinity) - (b.perHit ?? Infinity))[0]
  if (cheap) cheap.cheap = true
  if (safe) safe.safe = true
  plans.value = rows
}
watch([targets, keepOff], () => {
  plans.value = []
  step.value = null
})
const fmtEx = (x: number) => (x >= 100 ? Math.round(x).toLocaleString('es-ES') : x.toLocaleString('es-ES', { maximumFractionDigits: x < 1 ? 2 : 1 })) + ' ex'
const fmtN = (x: number) => x.toLocaleString('es-ES', { maximumFractionDigits: x < 10 ? 1 : 0 })
const usesOf = (r: PlanResult) => Object.entries(r.uses).filter(([, n]) => n >= 0.05).sort((a, b) => b[1] - a[1])

/** Siguiente paso de la estrategia elegida, para ir haciéndolo en el simulador (o en el juego). */
const step = ref<{ v: string; s: PlanStep; label: string } | null>(null)
function showStep(vid: string) {
  const v = PLAN_VARIANTS.find((x) => x.id === vid)!
  const st = nextStep(db.value!, s.item!, planGoals, v)
  step.value = { v: vid, s: st, label: stepLabel(db.value!, s.item!, st) }
}
function doStep() {
  const st = step.value
  if (!st || !db.value || !s.item) return
  run(() => {
    const before = s.item!
    const next = applyStep(db.value!, before, st.s)
    if (st.s.kind === 'cur') {
      for (const o of st.s.omens) s.spent[OMEN_EN[o]] = (s.spent[OMEN_EN[o]] ?? 0) + 1
      push(next, st.label, currencyName(st.s.cur, db.value!.bases.get(before.base)))
    } else if (st.s.kind === 'ess') push(next, st.label, st.s.ess.name)
    else {
      s.history.push({ item: before, label: st.label })
      s.item = next
    }
    showStep(st.v)
  })
}

// ---------------------------------------------------------------- exportar / probar
const copied = ref(false)
async function copy() {
  if (!db.value || !s.item) return
  await navigator.clipboard.writeText(itemText(db.value, s.item))
  copied.value = true
  setTimeout(() => (copied.value = false), 1500)
}
const test = ref<PobItemCompare | null>(null)
const testing = ref(false)
async function tryInBuild() {
  if (!db.value || !s.item || !pob.current) return
  testing.value = true
  error.value = ''
  try {
    test.value = await api.pob.compareItem(pob.current.xml, itemText(db.value, s.item))
  } catch (e) {
    error.value = String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    testing.value = false
  }
}
</script>

<template>
  <div class="craft">
    <div class="head">
      <h2>Simulador de crafteo</h2>
      <span class="muted small">Reglas de PoE2 0.4 · datos de mods de Path of Building</span>
    </div>

    <div v-if="!engine?.root" class="card">
      Usa los datos del motor de Path of Building. Descárgalo primero en <b>Builds</b> (una sola vez).
    </div>
    <div v-else-if="loading" class="card muted">Cargando mods, bases y esencias…</div>
    <p v-if="loadError" class="error">{{ loadError }}</p>

    <template v-if="db">
      <!-- Base -->
      <div class="card pick">
        <select v-model="s.type">
          <option v-for="t in types" :key="t" :value="t">{{ TYPE_ES[t] ?? t }}</option>
        </select>
        <select v-model="s.base" class="basesel">
          <option v-for="b in bases" :key="b.name" :value="b.name">{{ b.name }} (nv. {{ b.lvl }})</option>
        </select>
        <label class="muted small">Nivel de objeto <input v-model.number="s.ilvl" type="number" min="1" max="100" class="ilvl" /></label>
        <button class="btn primary" @click="start"><FlaskConical />Nuevo objeto</button>
        <button class="btn" title="Copia el objeto en el juego (mejor con Ctrl+Alt+C) y pulsa aquí" @click="pasteItem"><ClipboardPaste />Pegar mi objeto</button>
        <label class="chk muted small" title="Mods que solo salen con el Árbol Génesis (mecánica de liga de la 0.4)"><input v-model="s.genesis" type="checkbox" /> Incluir mods del Árbol Génesis</label>
      </div>

      <div v-if="pasteOpen" class="card">
        <p class="small muted">No hay un objeto en el portapapeles. Cópialo en el juego con Ctrl+Alt+C (o Ctrl+C) y pégalo aquí:</p>
        <textarea v-model="pasteText" rows="8" class="paste" placeholder="Item Class: Rings&#10;Rarity: Rare&#10;…" />
        <div class="row acts">
          <button class="btn sm primary" :disabled="!pasteText.trim()" @click="importText(pasteText)">Importar</button>
          <button class="btn sm" @click="pasteOpen = false">Cancelar</button>
        </div>
      </div>
      <p v-if="importNote" class="muted small note">{{ importNote }}</p>
      <p v-if="error && !s.item" class="error small">{{ error }}</p>

      <div v-if="s.item" class="grid">
        <!-- Objeto -->
        <div class="col">
          <div class="card item" :style="{ '--rc': RARITY[s.item.rarity].c }">
            <div class="ihead">
              <img v-if="baseArt(s.item.base)" :src="baseArt(s.item.base)" class="iart" alt="" />
              <div>
                <div class="iname">{{ s.item.base }}</div>
                <div class="muted small">{{ RARITY[s.item.rarity].es }} · nivel de objeto {{ s.item.ilvl }}<template v-if="s.item.corrupted"> · <span class="bad">Corrupto</span></template></div>
                <div v-if="base?.implicit" class="impl">{{ base.implicit }}</div>
              </div>
            </div>
            <div v-for="sd in sides" :key="sd.t" class="side">
              <div class="sideh">{{ sd.label }}</div>
              <div v-for="(m, i) in sd.mods" :key="sd.t + i" :class="['imod', { fr: m.fractured, des: m.des, ess: m.essence, tgt: isTarget(m), unr: m.unrevealed }]" :title="rangeText(m) ? 'Rango: ' + rangeText(m) + ' · nivel ' + m.lvl : ''">
                <span class="tier">{{ tierOf(m) }}</span>
                <span class="mtext">
                  <span v-for="(l, j) in modText(m)" :key="j">{{ l }}</span>
                </span>
                <span v-if="m.fractured" class="tag">fracturado</span>
                <span v-else-if="m.des && !m.unrevealed" class="tag">profanado</span>
              </div>
              <div v-for="n in sd.free" :key="'f' + n" class="imod empty">— libre —</div>
            </div>
            <p v-if="s.item.extraSockets" class="muted small">+{{ s.item.extraSockets }} engarce de runa (Vaal)</p>
            <p v-if="s.item.corruptNote" class="bad small">{{ s.item.corruptNote }} (no simulado)</p>

            <div v-if="s.item.reveal" class="reveal">
              <b class="small">Revelar el mod profanado: elige uno</b>
              <button v-for="id in s.item.reveal.options" :key="id" class="opt" @click="reveal(id)">
                <span class="tier">T{{ db.tier(s.item.base, db.mods.get(id)!) }}</span>
                <span>{{ db.mods.get(id)!.lines.join(' · ') }}</span>
              </button>
              <p v-if="!s.item.reveal.options.length" class="muted small">No hay mods profanados posibles para esta base.</p>
              <button v-if="s.item.reveal.rerolls > 0" class="btn sm" @click="reroll">Otras 3 opciones (Abyssal Echoes)</button>
            </div>

            <div class="row acts">
              <button class="btn sm" :disabled="!s.history.length" @click="undo"><Undo2 />Deshacer</button>
              <button class="btn sm" @click="start"><RotateCcw />Empezar de nuevo</button>
              <button class="btn sm" @click="copy"><Copy />{{ copied ? 'Copiado' : 'Copiar texto' }}</button>
              <button class="btn sm" :disabled="!pob.current || testing" :title="pob.current ? 'Calcula con PoB qué cambia en tu personaje' : 'Importa tu personaje en Builds'" @click="tryInBuild">{{ testing ? 'Calculando…' : 'Probar en mi build' }}</button>
            </div>
            <p v-if="error" class="error small">{{ error }}</p>
            <p v-else-if="flash" class="muted small">{{ flash }}</p>
          </div>

          <div class="card goal">
            <b>Qué quieres conseguir</b>
            <p class="muted small">
              Marca a la derecha, en <b>Mods posibles</b>, los mods que quieres añadir (con tier mínimo si quieres). Los que ya tiene se
              conservan con su tier o mejor; desmarca los que te dan igual.
            </p>
            <div v-for="m in s.item.mods.filter((x) => !x.unrevealed)" :key="modKey(m)" class="gk">
              <label class="chk"><input type="checkbox" :checked="!keepOff.has(modKey(m))" :disabled="m.fractured" @change="keepOff.has(modKey(m)) ? keepOff.delete(modKey(m)) : keepOff.add(modKey(m))" /> Conservar</label>
              <span class="tier">{{ m.t === 'P' ? 'P' : 'S' }}</span>
              <span class="gtext">{{ modText(m).join(' · ') }}</span>
            </div>
            <div v-for="g in newGoals" :key="'n' + g.group + g.t + g.des" class="gk new">
              <span class="plus">+ Añadir</span>
              <span class="tier">{{ g.t }}</span>
              <span class="gtext">{{ g.label }}<template v-if="g.des"> (profanado)</template></span>
            </div>
            <p v-if="!newGoals.length" class="muted small">Aún no has elegido qué añadir.</p>
            <p v-if="goalProblem" class="error small">{{ goalProblem }}</p>
            <button class="btn primary" :disabled="!!goalProblem || !newGoals.length || !!planning" @click="plan"><Sparkles />Calcular la mejor forma</button>
            <p v-if="planning" class="muted small">{{ planning }}</p>
          </div>

          <div v-for="p in plans" :key="p.r.variant.id" :class="['card', 'plan', { best: p.cheap || p.safe }]">
            <div class="row between">
              <span>
                <b>{{ p.r.variant.label }}</b>
                <span v-if="p.cheap" class="badge" title="Menor coste por objeto conseguido">Más barato</span>
                <span v-if="p.safe" class="badge safe" title="La que más veces lo consigue sin estropear tu objeto">Más seguro</span>
              </span>
              <span :class="['succ', p.r.success >= 0.9 ? 'up' : p.r.success >= 0.5 ? '' : 'bad']">{{ pct(p.r.success) }} de éxito</span>
            </div>
            <p class="muted small">{{ p.r.variant.desc }}</p>
            <p v-if="p.r.stuck" class="error small">{{ p.r.stuck }}</p>
            <template v-else>
              <div class="cost">
                <template v-if="p.perHit != null">Coste medio por objeto conseguido: <b>≈ {{ fmtEx(p.perHit) }}</b></template>
                <template v-else-if="p.cost == null">Sin precio para alguna moneda: compara por el número de orbes.</template>
              </div>
              <div class="uses">
                <span v-for="[k, n] in usesOf(p.r)" :key="k" class="pill" :title="k + (prices[k] != null ? ' · ' + fmtEx(prices[k]) + ' c/u' : '')">
                  <img v-if="icon(k)" :src="icon(k)" alt="" />×{{ fmtN(n) }}
                </span>
              </div>
              <p v-if="p.r.ruined >= 0.01" class="muted small">
                {{ pct(p.r.ruined) }} de las veces se pierde un mod que ya tenías (una anulación o un caos quita uno bueno) y el objeto queda
                estropeado: el coste incluye esos intentos, como si volvieras a empezar con otro igual.
              </p>
              <ol class="recipe">
                <li v-for="x in p.r.recipe" :key="x.label"><b>{{ x.label }}</b> <span class="muted small">— {{ x.why }} (≈ {{ fmtN(x.avg) }} veces)</span></li>
              </ol>
              <button class="btn sm" @click="showStep(p.r.variant.id)">Ver el siguiente paso</button>
              <div v-if="step && step.v === p.r.variant.id" class="next">
                <template v-if="step.s.kind === 'done'">¡Ya lo tienes! 🎉</template>
                <template v-else-if="step.s.kind === 'stuck'"><span class="bad">{{ step.s.why }}</span></template>
                <template v-else>
                  <b>{{ step.label }}</b> <span class="muted small">— {{ step.s.why }}</span>
                  <button class="btn sm primary" @click="doStep">Hacerlo en el simulador</button>
                </template>
              </div>
            </template>
          </div>
          <p v-if="priceError" class="error small">{{ priceError }}</p>
          <p v-if="plans.length" class="muted small">
            Cada estrategia se simula 300 veces con las reglas del simulador; un intento acaba al conseguirlo, al perder un mod que ya tenías o a los 250 pasos. Coste por objeto conseguido = gasto medio por intento ÷ probabilidad de éxito;
            precios de <a href="#" @click.prevent="api.openExternal('https://poe.ninja/poe2/economy')">poe.ninja</a> en exaltadas. Recuerda que los pesos son iguales
            para todos los mods: en el juego los tiers altos cuestan más.
          </p>

          <div v-if="test" class="card">
            <p v-if="!test.slots.length" class="muted small">No cabe en ningún hueco de tu build.</p>
            <div v-for="sl in test.slots.filter((x) => x.changes.length)" :key="sl.slot">
              <b class="small gold">{{ slotLabel(sl.slot) }}</b>
              <span class="muted small"> en lugar de {{ sl.current ? sl.current.title || sl.current.name.split(',')[0] : 'hueco vacío' }}</span>
              <ChangeList :changes="sl.changes" :limit="10" />
            </div>
          </div>

          <div v-if="spentList.length" class="card">
            <b class="small">Gastado</b>
            <div class="spent">
              <span v-for="[k, n] in spentList" :key="k" class="pill" :title="k"><img v-if="icon(k)" :src="icon(k)" alt="" />{{ n }}</span>
            </div>
            <div class="hist">
              <div v-for="(h, i) in s.history.slice(-8).reverse()" :key="i" class="muted small">{{ h.label }}</div>
            </div>
          </div>
        </div>

        <!-- Moneda -->
        <div class="col">
          <div class="card">
            <div class="row between">
              <b>Orbes</b>
              <div class="seg">
                <button v-for="t in (['', '2', '3'] as const)" :key="t" :class="{ on: s.tier === t }" @click="s.tier = t">{{ t === '' ? 'Normal' : t === '2' ? 'Mayor' : 'Perfecto' }}</button>
              </div>
            </div>
            <p v-if="s.tier" class="muted small">
              Solo salen mods de nivel ≥ {{ s.tier === '2' ? 55 : 70 }} (transmutación y aumento) o ≥ {{ s.tier === '2' ? 35 : 50 }} (regio, exaltado y caos).
            </p>
            <div class="curs">
              <button v-for="c in TIERED" :key="c.id" class="cur" :title="tieredName(c.en) + ' — ' + c.hint" @click="useCurrency((c.id + s.tier) as CurrencyId, tieredName(c.en))">
                <img :src="icon(tieredName(c.en))" alt="" /><span>{{ c.es }}</span>
              </button>
              <button v-for="c in OTHERS" :key="c.id" class="cur" :title="c.en + ' — ' + c.hint" @click="useCurrency(c.id, c.en)">
                <img :src="icon(c.en)" alt="" /><span>{{ c.es }}</span>
              </button>
            </div>

            <div class="ess">
              <img v-if="essence" :src="icon(essence.e.name)" alt="" />
              <select v-model="essenceId">
                <option v-for="x in essences" :key="x.e.id" :value="x.e.id">{{ x.e.name }} — {{ x.mod!.lines.join(' · ') }}</option>
              </select>
              <button class="btn sm" :disabled="!essence" @click="useEssence">Usar</button>
            </div>
            <p class="muted small">Esencias normales: mágico → raro con su mod. Perfectas y de corrupción: en un raro, quitan un mod y ponen el suyo.</p>
          </div>

          <div class="card">
            <b>Omens</b> <span class="muted small">se gastan con el orbe al que afectan</span>
            <div v-for="g in OMENS" :key="g.cur" class="og">
              <span class="ocur muted small">{{ g.cur }}</span>
              <button v-for="o in g.list" :key="o.id" :class="['omen', { on: omens.has(o.id) }]" :title="o.en + ' — ' + o.hint" @click="toggleOmen(o)">
                <img :src="icon(o.en)" alt="" />
              </button>
            </div>
          </div>

          <!-- Mods posibles -->
          <div class="card">
            <div class="row between">
              <b>Mods posibles</b>
              <input v-model="filter" placeholder="Filtrar…" class="filter" />
            </div>
            <p class="muted small">
              Probabilidad del próximo mod con <b>{{ nextAdd?.label }}</b><template v-if="s.tier"> ({{ s.tier === '2' ? 'mayor' : 'perfecto' }})</template>.
              Marca los que buscas para ver la probabilidad de acertar.
            </p>
            <div v-if="Object.keys(targets).length" class="hit">
              Acierto con el próximo {{ nextAdd?.label.toLowerCase() }}: <b>{{ pct(hit) }}</b>
              <span v-if="hit > 0" class="muted small"> · de media 1 de cada {{ Math.ceil(1 / hit) }}</span>
            </div>
            <div v-for="ps in poolSides" :key="ps.t" class="pside">
              <div class="sideh">{{ ps.t === 'P' ? 'Prefijos' : 'Sufijos' }} <span class="muted small">({{ freeSlots({ ...s.item, rarity: nextAdd?.opts.asRarity ?? s.item.rarity }, ps.t) }} libres)</span></div>
              <div v-for="g in ps.rows" :key="g.key" :class="['prow', { off: !g.chance, have: g.onItem }]">
                <input type="checkbox" :checked="g.key in targets" @change="toggleTarget(g)" />
                <button class="ptext" @click="expanded = expanded === g.key ? null : g.key">{{ g.best.lines.join(' · ') }}</button>
                <select v-if="g.key in targets" v-model.number="targets[g.key]" class="tsel" title="Tier mínimo que cuenta como acierto">
                  <option :value="0">cualquier tier</option>
                  <option v-for="x in g.tiers" :key="x.tier" :value="x.tier">T{{ x.tier }} o mejor</option>
                </select>
                <span class="pc">{{ g.onItem ? 'ya lo tiene' : g.chance ? pct(g.chance) : '—' }}</span>
                <div v-if="expanded === g.key" class="tiers">
                  <div v-for="x in g.tiers" :key="x.mod.id" :class="{ off: !x.ok }">
                    <span class="tier">T{{ x.tier }}</span> <span class="muted">nv. {{ x.mod.lvl }}</span> {{ x.mod.affix }} — {{ x.mod.lines.join(' · ') }}
                    <span class="pc">{{ x.ok ? pct(x.chance) : '—' }}</span>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="desPool.length" class="pside">
              <div class="sideh">Profanados <span class="muted small">(solo con desecración; salen 3 opciones al revelar)</span></div>
              <div v-for="g in desPool" :key="g.key" class="prow des">
                <input type="checkbox" :checked="g.key in targets" @change="g.key in targets ? delete targets[g.key] : (targets[g.key] = 0)" />
                <span class="ptext">{{ g.best.lines.join(' · ') }} <span class="muted small">{{ g.t === 'P' ? 'prefijo' : 'sufijo' }}</span></span>
                <span />
                <span class="pc">—</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <p class="muted small foot">
        Mods, tiers, esencias y mods profanados: datos de
        <a href="#" @click.prevent="api.openExternal('https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2')">Path of Building PoE2</a>.
        GGG no publica los pesos de aparición de cada mod, así que aquí todos los mods posibles salen con la misma probabilidad:
        los porcentajes son orientativos (en el juego los tiers altos suelen ser más raros). El Vaal está simplificado.
      </p>
    </template>
  </div>
</template>

<style scoped>
.craft { display: flex; flex-direction: column; gap: 10px; }
.head { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
.head h2 { margin: 0; }
.pick { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.pick select { width: auto; min-width: 150px; }
.pick .basesel { min-width: 240px; }
.ilvl { width: 64px; margin-left: 4px; }
.chk { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
.chk input { accent-color: var(--gold); margin: 0; }
.grid { display: grid; grid-template-columns: minmax(340px, 1fr) minmax(380px, 1.15fr); gap: 10px; align-items: start; }
.col { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.item { border-color: color-mix(in srgb, var(--rc) 40%, var(--line)); }
.ihead { display: flex; gap: 12px; align-items: center; margin-bottom: 8px; }
.iart { width: 64px; height: 64px; object-fit: contain; }
.iname { font-family: 'Fontin SmallCaps', var(--font); color: var(--rc); font-size: 18px; }
.impl { color: #a0a0ff; font-size: 13px; margin-top: 2px; }
.side { margin-top: 6px; }
.sideh { font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; color: var(--muted); margin: 4px 0 2px; }
.imod { display: flex; align-items: center; gap: 8px; padding: 3px 6px; border-radius: 6px; color: #9a9aff; font-size: 14px; }
.imod .mtext { display: flex; flex-direction: column; flex: 1; }
.imod.fr { color: #b0965a; }
.imod.des { color: #d06c6c; }
.imod.ess { color: #c58ad8; }
.imod.unr { color: var(--muted); font-style: italic; }
.imod.tgt { background: rgba(111, 207, 127, 0.12); box-shadow: inset 2px 0 0 var(--good); }
.imod.empty { color: var(--muted); opacity: 0.5; font-size: 12.5px; }
.tier { display: inline-block; min-width: 30px; text-align: center; font-size: 11px; padding: 1px 4px; border-radius: 4px; background: var(--bg-2); border: 1px solid var(--line); color: var(--gold-2); }
.tag { font-size: 11px; color: var(--muted); }
.reveal { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; padding: 8px; border-radius: 8px; background: rgba(208, 108, 108, 0.08); border: 1px solid rgba(208, 108, 108, 0.3); }
.opt { display: flex; gap: 8px; align-items: center; text-align: left; background: var(--bg-2); border: 1px solid var(--line); color: #d06c6c; border-radius: 6px; padding: 5px 8px; cursor: pointer; font: inherit; font-size: 13.5px; }
.opt:hover { border-color: var(--gold); }
.acts { gap: 6px; flex-wrap: wrap; margin-top: 10px; }
.btn svg { width: 15px; height: 15px; }
.bad { color: var(--bad); }
.gold { color: var(--gold-2); }
.between { justify-content: space-between; display: flex; align-items: center; gap: 8px; }
.seg { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; padding: 3px 10px; border-radius: 7px; cursor: pointer; font-size: 13px; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); box-shadow: inset 0 0 0 1px rgba(201, 162, 75, 0.35); }
.curs { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 6px; margin: 8px 0; }
.cur { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 2px; background: var(--bg-2); border: 1px solid var(--line); border-radius: 8px; color: var(--text); cursor: pointer; font: inherit; font-size: 12px; }
.cur:hover { border-color: var(--gold); background: var(--bg-3); }
.cur img { width: 40px; height: 40px; object-fit: contain; }
.ess { display: flex; gap: 6px; align-items: center; }
.ess img { width: 32px; height: 32px; }
.ess select { flex: 1; min-width: 0; }
.og { display: flex; align-items: center; gap: 4px; margin-top: 4px; flex-wrap: wrap; }
.ocur { width: 82px; }
.omen { width: 38px; height: 38px; padding: 2px; background: var(--bg-2); border: 1px solid var(--line); border-radius: 8px; cursor: pointer; opacity: 0.55; }
.omen img { width: 100%; height: 100%; object-fit: contain; }
.omen:hover { opacity: 0.9; }
.omen.on { opacity: 1; border-color: var(--gold-2); box-shadow: 0 0 0 1px var(--gold-2), 0 0 10px rgba(232, 200, 115, 0.4); }
.filter { width: 160px; }
.hit { margin: 6px 0; padding: 6px 10px; border-radius: 8px; background: rgba(111, 207, 127, 0.1); border: 1px solid rgba(111, 207, 127, 0.35); }
.hit b { color: var(--good); }
.pside { margin-top: 6px; }
.prow { display: grid; grid-template-columns: auto 1fr auto auto; gap: 6px; align-items: center; padding: 2px 4px; border-radius: 5px; font-size: 13px; color: #a0a0ff; }
.prow:hover { background: var(--bg-3); }
.prow.off { opacity: 0.45; }
.prow.have { opacity: 0.6; }
.prow input { accent-color: var(--gold); margin: 0; }
.ptext { background: none; border: 0; color: inherit; font: inherit; text-align: left; padding: 0; cursor: pointer; }
.tsel { width: auto; font-size: 12px; padding: 1px 4px; }
.pc { color: var(--text); min-width: 56px; text-align: right; font-variant-numeric: tabular-nums; }
.tiers { grid-column: 2 / -1; display: flex; flex-direction: column; gap: 1px; padding: 2px 0 6px; font-size: 12.5px; }
.tiers > div { display: flex; gap: 6px; align-items: center; }
.tiers .pc { margin-left: auto; }
.tiers .off { opacity: 0.45; }
.spent { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.spent .pill { display: inline-flex; align-items: center; gap: 4px; }
.spent img { width: 22px; height: 22px; }
.hist { margin-top: 6px; }
.foot a { color: var(--gold); }
.paste { width: 100%; font-family: ui-monospace, Consolas, monospace; font-size: 12px; resize: vertical; }
.note { margin: 0; }
.goal { display: flex; flex-direction: column; gap: 4px; }
.goal .btn { align-self: flex-start; margin-top: 6px; }
.gk { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: #a0a0ff; }
.gk .gtext { flex: 1; }
.gk.new { color: var(--good); }
.plus { font-size: 12px; min-width: 78px; }
.gk .chk { min-width: 78px; color: var(--muted); font-size: 12px; }
.badge { margin-left: 6px; font-size: 11px; padding: 1px 7px; border-radius: 10px; background: rgba(232, 200, 115, 0.15); color: var(--gold-2); border: 1px solid rgba(232, 200, 115, 0.4); }
.badge.safe { background: rgba(111, 207, 127, 0.12); color: var(--good); border-color: rgba(111, 207, 127, 0.4); }
.plan.best { border-color: rgba(111, 207, 127, 0.55); box-shadow: 0 0 0 1px rgba(111, 207, 127, 0.25); }
.up { color: var(--good); }
.cost { margin: 4px 0; }
.cost b { color: var(--gold-2); }
.uses { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
.uses .pill { display: inline-flex; align-items: center; gap: 4px; }
.uses img { width: 24px; height: 24px; }
.recipe { margin: 6px 0 8px; padding-left: 20px; font-size: 13.5px; }
.recipe li { margin: 2px 0; }
.next { margin-top: 8px; padding: 8px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.prow.des { color: #d06c6c; }
@media (max-width: 900px) { .grid { grid-template-columns: 1fr; } }
</style>
