<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { api, game } from '../store'
import { currentLeague, getStatIndex, getStatic } from '../tradeData'
import { parseItem, type ParsedItem } from '../../../shared/itemParser'
import {
  buildTradeQuery,
  draftStatFilters,
  findStaticId,
  summariseExchange,
  summariseFetch,
  type ExchangeOffer,
  type StatFilterDraft,
  type TradeListing,
} from '../../../shared/trade'

const props = defineProps<{ payload?: { itemText?: string; error?: string }; openCount: number }>()

const manualText = ref('')
const item = shallowRef<ParsedItem | null>(null)
const filters = ref<StatFilterDraft[]>([])
const opts = ref({ onlineOnly: true, useBaseType: true, includeCorrupted: true, minItemLevel: undefined as number | undefined })
const error = ref<string | null>(null)
const loading = ref(false)
const league = ref('')

const listings = ref<TradeListing[]>([])
const total = ref(0)
const queryId = ref<string | null>(null)

const exchangeOffers = ref<ExchangeOffer[]>([])
const payWith = ref('exalted')

const isExchange = computed(
  () => !!item.value && (item.value.rarity === 'Currency' || (!!item.value.stackSize && item.value.mods.length === 0)),
)

async function load(text: string) {
  error.value = null
  listings.value = []
  exchangeOffers.value = []
  queryId.value = null
  try {
    item.value = parseItem(text)
  } catch (e: any) {
    item.value = null
    error.value = e.message
    return
  }
  try {
    league.value = await currentLeague()
    if (!isExchange.value) {
      const index = await getStatIndex()
      filters.value = draftStatFilters(item.value, index)
    }
    await search()
  } catch (e: any) {
    error.value = e.message ?? String(e)
  }
}

async function search() {
  if (!item.value) return
  loading.value = true
  error.value = null
  try {
    if (isExchange.value) await searchExchange()
    else await searchItems()
  } catch (e: any) {
    error.value = String(e.message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  } finally {
    loading.value = false
  }
}

async function searchItems() {
  const body = buildTradeQuery(item.value!, filters.value, opts.value)
  const res = await api.trade.search(league.value, body)
  queryId.value = res.id
  total.value = res.total
  listings.value = res.result.length ? summariseFetch((await api.trade.fetch(res.result.slice(0, 10), res.id)).result) : []
}

async function searchExchange() {
  const groups = await getStatic()
  const want = findStaticId(groups, item.value!.baseType || item.value!.name)
  if (!want) throw new Error(`No encuentro "${item.value!.name}" en el mercado de intercambio.`)
  // No tiene sentido pagar un Exalted con Exalteds.
  if (want === payWith.value) payWith.value = want === 'divine' ? 'exalted' : 'divine'
  const res = await api.trade.exchange(league.value, {
    query: { status: { option: 'online' }, have: [payWith.value], want: [want] },
    sort: { have: 'asc' },
    engine: 'new',
  })
  queryId.value = res.id
  total.value = res.total
  exchangeOffers.value = summariseExchange(res.result).slice(0, 12)
}

function openWeb() {
  if (!queryId.value) return
  const base = isExchange.value ? 'exchange' : 'search'
  api.openExternal(`${game.value.links.trade}/${base}/${game.value.trade.realmPath}${encodeURIComponent(league.value)}/${queryId.value}`)
}

function ago(iso: string) {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (!Number.isFinite(mins)) return ''
  if (mins < 60) return `${mins} min`
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h`
  return `${Math.round(mins / 1440)} d`
}

const fmt = (n: number) => (n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(2).replace(/\.?0+$/, '') : n.toPrecision(2))

watch(
  () => props.openCount,
  () => {
    if (props.payload?.error) {
      error.value = props.payload.error
      item.value = null
    }
    if (props.payload?.itemText) load(props.payload.itemText)
  },
  { immediate: true },
)
</script>

<template>
  <div>
    <h2>Price check</h2>

    <div v-if="!item" class="card">
      <p class="muted small">
        En el juego pasa el ratón sobre un objeto y pulsa el atajo de precios. También puedes pegar aquí el texto
        de un objeto (Ctrl+C en el juego):
      </p>
      <textarea v-model="manualText" rows="6" placeholder="Item Class: …"></textarea>
      <div class="row" style="margin-top: 8px">
        <button class="btn primary" :disabled="!manualText.trim()" @click="load(manualText)">Analizar</button>
      </div>
    </div>

    <p v-if="error" class="error">{{ error }}</p>

    <template v-if="item">
      <div class="card head">
        <div :class="['name', `rarity-${item.rarity}`]">{{ item.name }}</div>
        <div v-if="item.baseType !== item.name" class="muted">{{ item.baseType }}</div>
        <div class="row wrap small muted" style="margin-top: 4px">
          <span>{{ item.itemClass }}</span>
          <span v-if="item.itemLevel">· ilvl {{ item.itemLevel }}</span>
          <span v-if="item.quality">· calidad {{ item.quality }}%</span>
          <span v-if="item.waystoneTier">· tier {{ item.waystoneTier }}</span>
          <span v-if="item.stackSize">· x{{ item.stackSize }}</span>
          <span v-if="item.corrupted" class="badge" style="color: var(--bad)">Corrupto</span>
        </div>
        <div class="row small muted" style="margin-top: 6px">
          <span>Liga: {{ league }}</span>
          <span class="grow"></span>
          <button class="btn sm ghost" @click="item = null; manualText = ''">Otro objeto</button>
        </div>
      </div>

      <!-- Moneda y objetos apilables: mercado de intercambio -->
      <template v-if="isExchange">
        <div class="row" style="margin-top: 10px">
          <span class="muted small">Pagar con</span>
          <select v-model="payWith" style="width: auto" @change="search">
            <option value="exalted">Exalted Orb</option>
            <option value="divine">Divine Orb</option>
            <option value="chaos">Chaos Orb</option>
          </select>
          <span class="grow"></span>
          <button class="btn primary" :disabled="loading" @click="search">{{ loading ? 'Buscando…' : 'Actualizar' }}</button>
        </div>
        <table v-if="exchangeOffers.length" class="list" style="margin-top: 10px">
          <tr><th>Precio por unidad</th><th>Stock</th><th>Vendedor</th></tr>
          <tr v-for="(o, i) in exchangeOffers" :key="i">
            <td><b>{{ fmt(o.ratio) }}</b> {{ payWith }}</td>
            <td>{{ o.stock }}</td>
            <td class="muted">{{ o.account }}</td>
          </tr>
        </table>
      </template>

      <!-- Objetos con mods: búsqueda normal -->
      <template v-else>
        <h3>Filtros</h3>
        <div v-for="(f, i) in filters" :key="i" :class="['filter', { off: !f.stat }]">
          <input v-model="f.enabled" type="checkbox" :disabled="!f.stat" />
          <span class="grow txt">
            {{ f.mod.text }}
            <span v-if="f.mod.source !== 'explicit'" class="badge">{{ f.mod.source }}</span>
            <span v-if="f.mod.tier" class="badge">T{{ f.mod.tier }}</span>
            <span v-if="!f.stat" class="muted small"> (no encontrado en trade)</span>
          </span>
          <input v-if="f.stat && f.min !== undefined" v-model.number="f.min" class="num" type="number" title="Mínimo" />
        </div>
        <p v-if="!filters.length" class="muted small">Este objeto no tiene mods que filtrar.</p>

        <div class="row wrap small" style="margin-top: 10px">
          <label class="row"><input v-model="opts.onlineOnly" type="checkbox" /> Solo online</label>
          <label class="row"><input v-model="opts.useBaseType" type="checkbox" /> Misma base</label>
          <label class="row"><input v-model="opts.includeCorrupted" type="checkbox" /> Incluir corruptos</label>
        </div>
        <div class="row" style="margin-top: 10px">
          <button class="btn primary" :disabled="loading" @click="search">{{ loading ? 'Buscando…' : 'Buscar' }}</button>
          <button class="btn" :disabled="!queryId" @click="openWeb">Abrir en trade ↗</button>
          <span class="grow"></span>
          <span v-if="queryId" class="muted small">{{ total }} resultados</span>
        </div>

        <table v-if="listings.length" class="list" style="margin-top: 10px">
          <tr><th>Precio</th><th>Hace</th><th>Vendedor</th></tr>
          <tr v-for="l in listings" :key="l.id">
            <td>
              <b v-if="l.price">{{ l.price.amount }}</b> <span v-if="l.price">{{ l.price.currency }}</span>
              <span v-else class="muted">sin precio</span>
            </td>
            <td class="muted">{{ ago(l.indexed) }}</td>
            <td class="muted">{{ l.account }}</td>
          </tr>
        </table>
        <p v-else-if="queryId && !loading" class="muted">Sin resultados. Prueba a desactivar filtros o bajar mínimos.</p>
      </template>
    </template>
  </div>
</template>

<style scoped>
.head .name { font-size: 17px; font-weight: 600; }
.filter { display: flex; gap: 8px; align-items: center; padding: 4px 0; border-bottom: 1px solid var(--line); }
.filter.off { opacity: 0.55; }
.filter .txt { font-size: 13px; }
label.row { gap: 5px; cursor: pointer; }
</style>
