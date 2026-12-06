<script setup lang="ts">
// Árbol de pasivas editable: al pasar el ratón por un nodo se ve el camino y cuánto cambia la
// build (calculado por PoB); clic asigna o quita; clic derecho cambia el atributo de los nodos
// de atributo. Con buscador de nodos.
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { RotateCcw, Search } from 'lucide-vue-next'
import { api } from '../../store'
import { pob, treeOf, type BuildSlot } from '../../pob/state'
import { applyEdit, editBusy } from '../../pob/edit'
import type { PobNodePreview, PobSummary, PobTreeGeometry } from '../../../../shared/pob'
import PassiveTreeView, { type TreeViewState } from './PassiveTreeView.vue'

const props = defineProps<{ slot: BuildSlot; summary: PobSummary }>()

/** Dónde se asignan los nodos nuevos: normal o solo en un set de armas (como en PoB). */
const mode = ref<0 | 1 | 2>(0)

const geom = ref<PobTreeGeometry | null>(null)
const error = ref('')
const view = reactive<TreeViewState>({ x: 0, y: 0, s: 0 })
const tv = ref<InstanceType<typeof PassiveTreeView>>()

watch(
  () => [props.summary.tree.version, pob[props.slot]?.xml] as const,
  async ([version]) => {
    const b = pob[props.slot]
    if (!b) return
    try {
      geom.value = await treeOf(b, version)
    } catch (e) {
      error.value = String(e instanceof Error ? e.message : e)
    }
  },
  { immediate: true },
)

// ---------- vista previa del nodo bajo el ratón ----------
const preview = ref<(PobNodePreview & { id: number }) | null>(null)
let hoverId: number | null = null
let timer: ReturnType<typeof setTimeout> | null = null
const cache = new Map<string, PobNodePreview>()
function onHover(id: number | null) {
  hoverId = id
  if (timer) clearTimeout(timer)
  if (id == null) return (preview.value = null)
  if (preview.value && preview.value.id !== id) preview.value = null
  const b = pob[props.slot]
  if (!b) return
  const key = b.xml.length + ':' + id + ':' + props.summary.tree.alloc.length + ':' + mode.value
  const hit = cache.get(key)
  if (hit) return (preview.value = { ...hit, id })
  timer = setTimeout(async () => {
    try {
      const r = await api.pob.nodePreview(b.xml, id, mode.value)
      const path = arr<number>(r.path)
      const res = { ...r, path, node: arr(r.node), total: r.total ? arr(r.total) : undefined }
      cache.set(key, res)
      if (cache.size > 400) cache.clear()
      if (hoverId === id && pob[props.slot]?.xml === b.xml) preview.value = { ...res, id }
    } catch {
      /* nodo raro (inicio de clase…): sin vista previa */
    }
  }, 90)
}
const arr = <T,>(x: T[] | Record<string, T> | undefined): T[] => (Array.isArray(x) ? x : Object.values(x ?? {}))
watch([() => pob[props.slot]?.xml, mode], () => {
  cache.clear()
  preview.value = null
  if (hoverId != null) onHover(hoverId)
})

async function onClick(id: number) {
  const pv = preview.value?.id === id ? preview.value : null
  const node = geom.value?.nodes.find((n) => n.id === id)
  if (!node || node.t === 'ClassStart' || node.t === 'AscendClassStart') return
  const allocated = props.summary.tree.alloc.includes(id)
  if (!allocated && pv && !pv.reachable) return
  await applyEdit(props.slot, [allocated ? { op: 'dealloc', id } : { op: 'alloc', id, mode: mode.value }])
}

const ATTR_ORDER = ['Strength', 'Dexterity', 'Intelligence']
async function onContext(id: number) {
  const node = geom.value?.nodes.find((n) => n.id === id)
  if (!node?.attr || !props.summary.tree.alloc.includes(id)) return
  const cur = props.summary.tree.overrides[String(id)]?.name ?? ''
  const i = ATTR_ORDER.findIndex((a) => cur.includes(a))
  await applyEdit(props.slot, [{ op: 'attribute', id, index: (((i + 1) % 3) + 1) as 1 | 2 | 3 }])
}

async function resetTree() {
  if (!confirm('¿Quitar todos los nodos del árbol (también los de ascendencia)?')) return
  await applyEdit(props.slot, [{ op: 'resetTree' }])
}

// ---------- búsqueda ----------
const query = ref('')
const matches = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (q.length < 2 || !geom.value) return []
  const asc = props.summary.ascendancy
  return geom.value.nodes
    .filter((n) => (!n.a || n.a === asc) && n.t !== 'ClassStart' && n.t !== 'AscendClassStart')
    .filter((n) => n.n?.toLowerCase().includes(q) || n.s?.some((s) => s.toLowerCase().includes(q)))
    .map((n) => n.id)
})
let cursor = 0
function nextMatch() {
  if (!matches.value.length) return
  cursor = (cursor + 1) % matches.value.length
  tv.value?.centerOn(matches.value[cursor])
}
watch(matches, () => (cursor = -1))

const jewels = computed(() => {
  const out: Record<string, string> = {}
  for (const [id, it] of Object.entries(props.summary.jewels ?? {})) out[id] = it.title || it.name
  return out
})
const focus = computed(() => props.summary.tree.alloc)

// El árbol ocupa casi todo el alto de la ventana (mínimo 520 px).
const winH = ref(window.innerHeight)
const onResize = () => (winH.value = window.innerHeight)
onMounted(() => window.addEventListener('resize', onResize))
onBeforeUnmount(() => window.removeEventListener('resize', onResize))
const treeHeight = computed(() => Math.max(520, winH.value - 230))
const pts = computed(() => props.summary.points)
</script>

<template>
  <div class="te">
    <div class="bar">
      <div class="search">
        <Search />
        <input v-model="query" placeholder="Buscar nodo (nombre o stat)…" @keydown.enter="nextMatch" />
        <span v-if="query.trim().length >= 2" class="muted small">{{ matches.length }} {{ matches.length === 1 ? 'nodo' : 'nodos' }}</span>
      </div>
      <span v-if="pts" :class="['pts', { bad: pts.used > pts.available }]" title="Puntos de pasiva usados / disponibles a este nivel">
        {{ pts.used }} / {{ pts.available }} puntos · asc. {{ pts.asc }}/{{ pts.ascMax }}
      </span>
      <div class="seg" title="Dónde se asignan los nodos nuevos">
        <button :class="{ on: mode === 0 }" @click="mode = 0">Normal</button>
        <button :class="{ on: mode === 1 }" class="w1" @click="mode = 1">Set de armas 1</button>
        <button :class="{ on: mode === 2 }" class="w2" @click="mode = 2">Set de armas 2</button>
      </div>
      <span class="grow" />
      <span v-if="editBusy" class="muted small">Calculando…</span>
      <button class="btn sm ghost" title="Quitar todos los nodos" @click="resetTree"><RotateCcw />Reiniciar</button>
    </div>
    <p v-if="error" class="error small">{{ error }}</p>
    <PassiveTreeView
      v-if="geom"
      ref="tv"
      :geom="geom"
      :ascendancy="summary.ascendancy"
      :alloc="summary.tree.alloc"
      :overrides="[summary.tree.overrides]"
      :view="view"
      :focus="focus"
      :height="treeHeight"
      editable
      :preview="preview"
      :highlight="matches"
      :jewels="jewels"
      :ws="summary.tree.ws"
      @hover-node="onHover"
      @node-click="onClick"
      @node-context="onContext"
    />
    <p v-else class="muted small">Cargando el árbol…</p>
    <p class="muted small help">
      Pasa el ratón por un nodo para ver lo que te da (verde: asignar el camino, rojo: quitarlo). Clic para asignar o quitar;
      clic derecho en un nodo de atributo para cambiar entre Fuerza, Destreza e Inteligencia.
    </p>
  </div>
</template>

<style scoped>
.te { display: flex; flex-direction: column; gap: 8px; }
.bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.search { display: flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.search svg { width: 14px; height: 14px; color: var(--muted); }
.search input { background: transparent; border: 0; outline: none; color: var(--text); font: inherit; width: 240px; padding: 2px 0; }
.pts { font-size: 13px; padding: 3px 10px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--line); color: var(--gold-2); }
.pts.bad { color: var(--bad); border-color: rgba(224, 108, 95, 0.4); }
.btn svg { width: 14px; height: 14px; }
.seg { display: flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.seg button { background: transparent; border: 0; color: var(--muted); font: inherit; font-size: 12.5px; padding: 3px 9px; border-radius: 6px; cursor: pointer; }
.seg button.on { background: var(--bg-4); color: var(--gold-2); }
.seg button.w1.on { color: #f08a7e; }
.seg button.w2.on { color: #8fd18a; }
.help { margin: 0; font-family: 'Fontin', var(--font); }
</style>
