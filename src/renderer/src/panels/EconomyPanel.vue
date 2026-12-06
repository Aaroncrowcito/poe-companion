<script setup lang="ts">
// Economía: valor de lo que tienes en pestañas públicas, buscado en trade por tu nombre de cuenta.
// Moneda y similares con poe.ninja; únicos, raros y el resto con objetos parecidos en trade (a petición).
import { computed, onMounted, ref, shallowRef } from 'vue'
import { api } from '../store'
import { currentLeague } from '../tradeData'
import {
  fmtEx,
  normalizeAccount,
  profitPerHour,
  summarise,
  totalOf,
  validAccount,
  type Snapshot,
  type ValuedItem,
} from '../../../shared/economy'
import {
  addSnapshot,
  applyValues,
  clearHistory,
  saveAccount,
  savedAccount,
  savedScan,
  savedSnapshots,
  scanAccount,
  valueWithTrade,
  type Scan,
} from '../economy'

const account = ref('')
const league = ref('')
const prices = shallowRef<Record<string, number>>({})
const scan = shallowRef<Scan | null>(null)
const items = ref<ValuedItem[]>([])
const snaps = shallowRef<Snapshot[]>([])
const busy = ref('')
const error = ref('')
const tabFilter = ref<string | null>(null)
const showHelp = ref(false)
/** Cola de "valorar con trade" en marcha. */
const valuing = ref<{ done: number; total: number } | null>(null)
let stopValuing = false
const pending = ref(new Set<string>())

const divine = computed(() => prices.value['Divine Orb'] ?? 0)
const summary = computed(() => summarise(items.value))
const pph = computed(() => profitPerHour(snaps.value))
const shown = computed(() =>
  items.value
    .filter((i) => !tabFilter.value || i.tab === tabFilter.value)
    .slice()
    .sort((a, b) => totalOf(b) - totalOf(a) || (a.value ? 0 : 1) - (b.value ? 0 : 1)),
)
const unpricedItems = computed(() => items.value.filter((i) => !i.value))
const lastAt = computed(() => (scan.value ? new Date(scan.value.at).toLocaleString() : ''))

const clean = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

function div(ex: number) {
  return divine.value ? ex / divine.value : 0
}
function both(ex: number) {
  return divine.value && Math.abs(ex) >= divine.value ? `${fmtEx(div(ex))} div` : `${fmtEx(ex)} ex`
}

async function loadPrices() {
  try {
    prices.value = await api.pob.prices(league.value)
  } catch (e) {
    error.value = `No se pudieron leer los precios de poe.ninja: ${clean(e)}`
  }
}

onMounted(async () => {
  account.value = savedAccount()
  league.value = await currentLeague()
  scan.value = savedScan(league.value)
  snaps.value = savedSnapshots(league.value)
  await loadPrices()
  if (scan.value) items.value = applyValues(scan.value.items, prices.value)
})

async function refresh() {
  error.value = ''
  const acc = normalizeAccount(account.value)
  if (!validAccount(acc)) {
    error.value = 'Escribe tu cuenta como Nombre#1234 (con el # y los 4 números).'
    return
  }
  account.value = acc
  saveAccount(acc)
  busy.value = 'Empezando…'
  try {
    await loadPrices()
    scan.value = await scanAccount(acc, league.value, (m) => (busy.value = m))
    items.value = applyValues(scan.value.items, prices.value)
    if (items.value.length) snaps.value = addSnapshot(league.value, items.value, divine.value)
  } catch (e) {
    error.value = clean(e)
  } finally {
    busy.value = ''
  }
}

async function valueOne(i: ValuedItem) {
  pending.value.add(i.id)
  try {
    const v = await valueWithTrade(i, league.value, account.value, prices.value)
    items.value = items.value.map((x) => (x.id === i.id ? { ...x, value: v } : x))
  } catch (e) {
    error.value = clean(e)
    if (valuing.value) throw e
  } finally {
    pending.value.delete(i.id)
  }
}

async function valueAll() {
  const list = unpricedItems.value
  if (!list.length) return
  error.value = ''
  stopValuing = false
  valuing.value = { done: 0, total: list.length }
  try {
    for (const i of list) {
      if (stopValuing) break
      await valueOne(i)
      valuing.value = { done: valuing.value.done + 1, total: list.length }
    }
    snaps.value = addSnapshot(league.value, items.value, divine.value)
  } catch (e) {
    error.value = clean(e)
  } finally {
    valuing.value = null
  }
}

function resetHistory() {
  clearHistory(league.value)
  snaps.value = []
}

/** Minutos aproximados para valorar N objetos con trade (≈ 30 búsquedas cada 5 min). */
const etaMin = computed(() => Math.max(1, Math.ceil((unpricedItems.value.length * 10) / 60)))

// Gráfica del historial (SVG simple).
const chart = computed(() => {
  const s = snaps.value
  if (s.length < 2) return null
  const W = 600, H = 90
  const t0 = s[0].at, t1 = s[s.length - 1].at
  const vals = s.map((x) => x.total)
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W
  const y = (v: number) => H - 6 - ((v - lo) / Math.max(1e-9, hi - lo)) * (H - 12)
  const pts = s.map((p) => `${x(p.at).toFixed(1)},${y(p.total).toFixed(1)}`)
  return { W, H, line: pts.join(' '), area: `0,${H} ${pts.join(' ')} ${W},${H}`, lo, hi }
})

// Tooltip: el objeto con sus mods y los anuncios de los que sale el precio.
const hover = shallowRef<ValuedItem | null>(null)
const tipPos = ref({ x: 0, y: 0 })
const tipEl = ref<HTMLElement | null>(null)
function onMove(e: MouseEvent, i: ValuedItem) {
  hover.value = items.value.find((x) => x.id === i.id) ?? i
  const pad = 16
  const w = tipEl.value?.offsetWidth ?? 420
  const h = tipEl.value?.offsetHeight ?? 300
  let x = e.clientX + pad
  let y = e.clientY + pad
  if (x + w > window.innerWidth - 8) x = Math.max(8, e.clientX - w - pad)
  if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8)
  tipPos.value = { x, y }
}
const fmtPrice = (p?: { amount: number; currency: string }) => (p ? `${+p.amount.toFixed(2)} ${p.currency}` : 'sin precio')
/** Qué se ha buscado para valorar el objeto, en palabras. */
function criteria(i: ValuedItem): string {
  if (i.rarity === 'Unique') return `Mismo único (${i.name || i.baseType}), ${i.corrupted ? 'corrupto' : 'sin corromper'}.`
  if (i.rarity === 'Rare') {
    const n = i.mods.length
    const need = n >= 3 ? n - 1 : n
    return n ? `Misma base (${i.baseType}) con al menos ${need} de sus ${n} mods y ≥85 % de su valor.` : `Misma base (${i.baseType}).`
  }
  return `Mismo objeto (${i.typeLine}${i.level ? `, nivel ${i.level}` : ''}${i.tier ? `, T${i.tier}` : ''}).`
}

const srcLabel: Record<string, string> = { ninja: 'poe.ninja', trade: 'trade', none: 'sin parecidos' }
</script>

<template>
  <div>
    <h2>Economía</h2>
    <p class="muted">
      Valor de lo que tienes en <b>pestañas públicas</b>. PoE2 no deja leer el alijo a herramientas externas, así que la app busca
      en trade los objetos de tu cuenta y los valora: moneda, runas, omens… con poe.ninja, y únicos y raros con anuncios parecidos.
    </p>

    <div class="card setup">
      <div class="row wrap">
        <label class="small muted">Cuenta</label>
        <input v-model="account" class="grow" placeholder="Nombre#1234" spellcheck="false" @keydown.enter="refresh" />
        <button class="btn primary" :disabled="!!busy || !!valuing" @click="refresh">{{ busy ? 'Actualizando…' : 'Actualizar' }}</button>
      </div>
      <div class="row wrap small muted">
        <span>Liga: {{ league }}</span>
        <span v-if="lastAt">· Última lectura: {{ lastAt }}</span>
        <a href="#" @click.prevent="showHelp = !showHelp">{{ showHelp ? 'Ocultar ayuda' : '¿Cómo funciona?' }}</a>
      </div>
      <ul v-if="showHelp" class="small help">
        <li>Pon lo que quieras valorar en una <b>pestaña premium pública</b> con cualquier precio (por ejemplo, 1 mirror para que nadie te lo compre). El precio que pongas no se usa.</li>
        <li>Trade tarda unos minutos en ver los cambios de tus pestañas. Si acabas de mover algo, espera un poco antes de actualizar.</li>
        <li>Lo que no esté en una pestaña pública no se ve. Aunque pidas 1 mirror, el objeto está anunciado y te puede llegar algún whisper.</li>
        <li>Únicos y raros se valoran con <b>Valorar</b>: busca objetos parecidos de otros jugadores y toma la mediana de los 5 más baratos. GGG permite unas 30 búsquedas cada 5 minutos, por eso va a petición.</li>
      </ul>
      <p v-if="busy" class="small progress">{{ busy }}</p>
      <p v-if="error" class="error small">{{ error }}</p>
    </div>

    <template v-if="scan">
      <p v-if="!items.length" class="muted">
        No hay nada tuyo a la venta en {{ league }}. Pon objetos en una pestaña premium pública con precio y vuelve a actualizar
        dentro de unos minutos.
      </p>

      <template v-else>
        <div class="stats">
          <div class="stat card">
            <span class="lbl">Valor total</span>
            <b class="big">{{ fmtEx(summary.total) }} <small>ex</small></b>
            <span v-if="divine" class="muted small">≈ {{ fmtEx(div(summary.total)) }} divine</span>
          </div>
          <div class="stat card">
            <span class="lbl">Ganancia por hora</span>
            <b :class="['big', pph != null && (pph >= 0 ? 'up' : 'down')]">{{ pph == null ? '—' : `${pph >= 0 ? '+' : ''}${both(pph)}` }}</b>
            <span class="muted small">{{ snaps.length }} instantáneas (últimas 24 h)</span>
          </div>
          <div class="stat card">
            <span class="lbl">Objetos</span>
            <b class="big">{{ items.length }}</b>
            <span class="muted small">{{ summary.unpriced ? `${summary.unpriced} sin precio` : 'todos con precio' }}</span>
          </div>
        </div>

        <p v-if="scan.incomplete" class="small warn">
          Tienes más objetos de los que trade deja ver por categoría (100): puede que falten algunos.
        </p>

        <div v-if="chart" class="card chart">
          <div class="row between small muted">
            <span>Historial · {{ both(chart.lo) }} – {{ both(chart.hi) }}</span>
            <a href="#" @click.prevent="resetHistory">Borrar historial</a>
          </div>
          <svg :viewBox="`0 0 ${chart.W} ${chart.H}`" preserveAspectRatio="none">
            <polygon :points="chart.area" class="area" />
            <polyline :points="chart.line" class="line" />
          </svg>
        </div>

        <div class="tabs">
          <button :class="['tab', { on: !tabFilter }]" @click="tabFilter = null">Todas <span>{{ both(summary.total) }}</span></button>
          <button v-for="t in summary.tabs" :key="t.tab" :class="['tab', { on: tabFilter === t.tab }]" @click="tabFilter = t.tab">
            {{ t.tab }} <span>{{ both(t.total) }}</span>
          </button>
        </div>

        <div v-if="unpricedItems.length" class="row wrap valbar">
          <template v-if="valuing">
            <span class="small">Valorando con trade… {{ valuing.done }}/{{ valuing.total }}</span>
            <button class="btn sm ghost" @click="stopValuing = true">Parar</button>
          </template>
          <template v-else>
            <span class="small muted">{{ unpricedItems.length }} objetos sin precio de poe.ninja.</span>
            <button class="btn sm" :disabled="!!busy" @click="valueAll">Valorar todos con trade (~{{ etaMin }} min)</button>
          </template>
        </div>

        <table class="list">
          <thead>
            <tr><th></th><th>Objeto</th><th class="num">Cant.</th><th class="num">Unidad</th><th class="num">Total</th><th>Fuente</th></tr>
          </thead>
          <tbody>
            <tr v-for="i in shown" :key="i.id" @mousemove="onMove($event, i)" @mouseleave="hover = null">
              <td class="ic"><img v-if="i.icon" :src="i.icon" alt="" loading="lazy" /></td>
              <td>
                <span :class="['nm', `r-${i.rarity}`]">{{ i.name ? `${i.name} ` : '' }}{{ i.typeLine }}</span>
                <span v-if="i.level" class="muted small"> · nivel {{ i.level }}</span>
                <span v-if="i.tier" class="muted small"> · T{{ i.tier }}</span>
                <span v-if="i.corrupted" class="bad small"> · corrupto</span>
                <span class="muted small"> · {{ i.tab }}</span>
              </td>
              <td class="num">{{ i.stack > 1 ? i.stack : '' }}</td>
              <td class="num">{{ i.value?.unit ? both(i.value.unit) : '—' }}</td>
              <td class="num"><b>{{ i.value?.unit ? both(totalOf(i)) : '—' }}</b></td>
              <td class="src">
                <template v-if="i.value && i.value.source !== 'ninja'">
                  <span class="muted small">{{ srcLabel[i.value.source] }}</span>
                  <span v-if="i.value.source === 'trade' && (i.value.samples ?? 0) < 3" class="few small">· {{ i.value.samples === 1 ? 'solo 1 parecido' : `solo ${i.value.samples} parecidos` }}</span>
                  <button class="btn sm ghost" :disabled="pending.has(i.id) || !!valuing" title="Volver a buscar parecidos" @click="valueOne(i)">↻</button>
                </template>
                <span v-else-if="i.value" class="muted small">poe.ninja</span>
                <button v-else class="btn sm" :disabled="pending.has(i.id) || !!valuing" @click="valueOne(i)">
                  {{ pending.has(i.id) ? '…' : 'Valorar' }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>

    <Teleport to="body">
      <div v-if="hover" ref="tipEl" class="eco-tip" :style="{ left: `${tipPos.x}px`, top: `${tipPos.y}px` }">
        <div :class="['tip-head', `r-${hover.rarity}`]">
          <div v-if="hover.name" class="tip-name">{{ hover.name }}</div>
          <div class="tip-name">{{ hover.typeLine }}</div>
        </div>
        <div class="tip-body">
          <div class="tip-meta">
            <span v-if="hover.ilvl">Nivel de objeto {{ hover.ilvl }}</span>
            <span v-if="hover.stack > 1">Pila: {{ hover.stack }}</span>
            <span v-if="hover.level">Nivel {{ hover.level }}</span>
            <span v-if="hover.tier">Tier {{ hover.tier }}</span>
          </div>
          <div v-if="hover.lines?.length" class="tip-mods">
            <div v-for="(l, k) in hover.lines" :key="k" :class="['mod', l.kind]">{{ l.text }}</div>
          </div>
          <div v-if="hover.corrupted" class="mod corrupted">Corrupto</div>
          <div class="tip-listed">En tu pestaña «{{ hover.tab }}» a {{ fmtPrice(hover.listed) }} (no se usa para valorar)</div>
        </div>

        <div class="tip-val">
          <template v-if="!hover.value">
            <p>Sin valorar todavía: pulsa <b>Valorar</b> para buscar parecidos en trade.</p>
          </template>
          <template v-else-if="hover.value.source === 'ninja'">
            <p>poe.ninja: <b>{{ both(hover.value.unit) }}</b> por unidad<span v-if="hover.stack > 1"> × {{ hover.stack }} = <b>{{ both(totalOf(hover)) }}</b></span>.</p>
          </template>
          <template v-else>
            <p class="small muted">Búsqueda: {{ criteria(hover) }} Sin contar los tuyos.</p>
            <p v-if="!hover.value.comparables">Valoración antigua: pulsa ↻ para volver a buscar y ver los parecidos.</p>
            <template v-else>
              <p>
                {{ hover.value.found ?? 0 }} resultados en trade<span v-if="(hover.value.found ?? 0) > 10"> (se ven los 10 más baratos)</span>.
                <template v-if="hover.value.source === 'trade'"> Precio = mediana de los marcados ✓: <b>{{ both(hover.value.unit) }}</b>.</template>
                <template v-else> Ninguno de otros jugadores tiene precio: sin valor.</template>
                <span v-if="hover.value.source === 'trade' && (hover.value.samples ?? 0) < 3" class="few-tip"> Hay muy pocos parecidos de otros jugadores: tómalo como orientativo.</span>
              </p>
              <table class="comps">
                <tr v-for="c in hover.value.comparables" :key="c.id" :class="{ used: c.used, own: c.own }">
                  <td class="ok-col">{{ c.used ? '✓' : '' }}</td>
                  <td class="num">{{ fmtPrice(c.price) }}<div v-if="c.ex != null && c.price?.currency !== 'exalted'" class="muted">≈ {{ both(c.ex) }}</div></td>
                  <td>
                    <span v-if="hover.mods.length">{{ c.matched }}/{{ hover.mods.length }} mods</span>
                    <span class="muted"> · nv {{ c.ilvl }}</span>
                    <span v-if="c.corrupted" class="bad"> · corrupto</span>
                    <span v-if="c.same" class="tag">este mismo</span>
                    <span v-else-if="c.own" class="tag">tuyo</span>
                    <div class="cl">{{ c.lines.filter((l) => l.kind !== 'implicit').map((l) => l.text).join(' · ') }}</div>
                  </td>
                </tr>
              </table>
            </template>
          </template>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style>
/* Tooltip (fuera del panel, con Teleport): estilo de tooltip de objeto de PoE. */
.eco-tip { position: fixed; z-index: 1000; width: 460px; max-height: calc(100vh - 16px); max-width: calc(100vw - 16px); pointer-events: none; background: rgba(10, 8, 6, 0.97); border: 1px solid rgba(201, 162, 75, 0.55); border-radius: 6px; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6); font-size: 12.5px; overflow: hidden; }
.eco-tip .tip-head { text-align: center; padding: 6px 10px; background: linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0)); border-bottom: 1px solid rgba(201, 162, 75, 0.35); }
.eco-tip .tip-name { font-family: var(--font-title, inherit); font-size: 15px; line-height: 1.25; }
.eco-tip .r-Unique { color: #d98b3a; } .eco-tip .r-Rare { color: #e6d36a; } .eco-tip .r-Magic { color: #8888ff; }
.eco-tip .r-Gem { color: #3eb6a4; } .eco-tip .r-Currency, .eco-tip .r-Normal, .eco-tip .r-Other { color: #c9b98a; }
.eco-tip .tip-body { padding: 6px 12px 8px; text-align: center; }
.eco-tip .tip-meta { display: flex; justify-content: center; gap: 10px; color: #8f8f8f; }
.eco-tip .tip-mods { margin-top: 6px; padding-top: 6px; border-top: 1px solid rgba(201, 162, 75, 0.2); }
.eco-tip .mod { color: #8888ff; line-height: 1.4; }
.eco-tip .mod.implicit, .eco-tip .mod.rune, .eco-tip .mod.enchant { color: #b4b4ff; }
.eco-tip .mod.fractured { color: #a29162; }
.eco-tip .mod.desecrated { color: #c56a6a; }
.eco-tip .mod.corrupted { color: #d20000; margin-top: 4px; }
.eco-tip .tip-listed { margin-top: 6px; color: #8f8f8f; font-size: 11.5px; }
.eco-tip .tip-val { border-top: 1px solid rgba(201, 162, 75, 0.35); padding: 8px 12px; color: var(--text); }
.eco-tip .tip-val p { margin: 0 0 6px; }
.eco-tip .comps { width: 100%; border-collapse: collapse; font-size: 11.5px; }
.eco-tip .comps td { padding: 3px 4px; border-top: 1px solid rgba(255, 255, 255, 0.05); vertical-align: top; }
.eco-tip .comps .num { text-align: right; white-space: nowrap; width: 1%; }
.eco-tip .comps .ok-col { width: 12px; color: var(--good); }
.eco-tip .comps tr:not(.used) { opacity: 0.6; }
.eco-tip .comps tr.own { opacity: 0.45; }
.eco-tip .comps .cl { color: #8888ff; opacity: 0.85; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden; }
.eco-tip .tag { margin-left: 6px; padding: 0 5px; border-radius: 4px; background: rgba(201, 162, 75, 0.2); color: var(--gold-2); }
.eco-tip .bad { color: var(--bad); }
.eco-tip .few-tip { color: #e0a85f; }
.eco-tip .muted { color: var(--muted); }
</style>

<style scoped>
.setup { display: flex; flex-direction: column; gap: 8px; margin-top: 12px; }
.help { margin: 0; padding-left: 18px; color: var(--muted); display: flex; flex-direction: column; gap: 4px; }
.progress { color: var(--gold-2); margin: 0; }
.between { display: flex; justify-content: space-between; align-items: center; }
a { color: var(--gold); }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-top: 12px; }
.stat { display: flex; flex-direction: column; gap: 2px; }
.lbl { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
.big { font-size: 24px; color: var(--gold-2); }
.big small { font-size: 13px; color: var(--muted); }
.big.up { color: var(--good); }
.big.down { color: var(--bad); }
.warn { border-left: 2px solid var(--gold); padding-left: 8px; color: var(--muted); }
.chart { margin-top: 10px; }
.chart svg { width: 100%; height: 90px; display: block; margin-top: 6px; }
.chart .line { fill: none; stroke: var(--gold-2); stroke-width: 1.6; vector-effect: non-scaling-stroke; }
.chart .area { fill: rgba(201, 162, 75, 0.12); }
.tabs { display: flex; flex-wrap: wrap; gap: 6px; margin: 12px 0 8px; }
.tab { font: inherit; font-size: 12.5px; color: var(--text); background: var(--bg-3); border: 1px solid rgba(201, 162, 75, 0.25); border-radius: 999px; padding: 4px 10px; cursor: pointer; }
.tab span { color: var(--muted); margin-left: 4px; }
.tab.on { border-color: var(--gold); background: rgba(201, 162, 75, 0.15); }
.valbar { margin: 4px 0 8px; }
table.list { width: 100%; border-collapse: collapse; font-size: 13px; }
.list th { text-align: left; font-weight: 600; color: var(--muted); font-size: 12px; padding: 4px 6px; border-bottom: 1px solid rgba(201, 162, 75, 0.2); }
.list td { padding: 3px 6px; border-bottom: 1px solid rgba(255, 255, 255, 0.04); vertical-align: middle; }
.list .num { text-align: right; white-space: nowrap; }
.list .ic { width: 34px; }
.list .ic img { width: 30px; height: 30px; object-fit: contain; display: block; }
.list .src { white-space: nowrap; }
.list .src .btn { margin-left: 4px; }
.nm.r-Unique { color: #d98b3a; }
.nm.r-Rare { color: #e6d36a; }
.nm.r-Magic { color: #8888ff; }
.nm.r-Gem { color: #3eb6a4; }
.nm.r-Currency { color: #c9b98a; }
.bad { color: var(--bad); }
.few { color: #e0a85f; }
</style>
