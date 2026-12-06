<script setup lang="ts">
// Tarjeta de una build (guía o personaje): importar desde código/enlace y resumen rápido.
import { computed, ref, watch } from 'vue'
import { Copy, Trash2, Upload } from 'lucide-vue-next'
import { api } from '../../store'
import { engine, pob, summaryOf, type BuildSlot } from '../../pob/state'
import { KEY_STATS, statLabel } from '../../pob/labels'
import { formatPob, type PobSummary } from '../../../../shared/pob'
import { classArt } from '../../pob/itemArt'

const props = defineProps<{ which: BuildSlot; title: string; hint: string }>()

const build = computed(() => pob[props.which])
const input = ref('')
const busy = ref(false)
const error = ref('')
const editing = ref(false)
const summary = ref<PobSummary | null>(null)
const copied = ref(false)

async function importBuild() {
  error.value = ''
  busy.value = true
  try {
    const r = await api.pob.resolve(input.value)
    pob[props.which] = { xml: r.xml, label: r.label, source: r.source, importedAt: Date.now() }
    input.value = ''
    editing.value = false
  } catch (e) {
    error.value = cleanErr(e)
  } finally {
    busy.value = false
  }
}

async function copyCode() {
  if (!build.value) return
  await navigator.clipboard.writeText(await api.pob.encode(build.value.xml))
  copied.value = true
  setTimeout(() => (copied.value = false), 1200)
}

watch(
  () => [build.value?.xml, engine.value?.root] as const,
  async ([xml, root]) => {
    summary.value = null
    if (!xml || !root) return
    try {
      summary.value = await summaryOf(build.value!)
      error.value = ''
    } catch (e) {
      error.value = cleanErr(e)
    }
  },
  { immediate: true },
)

const keyStats = computed(() => {
  const s = summary.value
  if (!s) return []
  const out: { label: string; value: string; title: string }[] = []
  for (const k of KEY_STATS) {
    const st = s.stats.find((x) => k.stats.includes(x.stat))
    if (st && (st.value !== 0 || /Resist/.test(st.stat))) out.push({ label: k.label, value: formatPob(st.value, st.fmt, st.pc), title: statLabel(st.label) })
  }
  return out
})

const cleanErr = (e: unknown) => String(e instanceof Error ? e.message : e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
</script>

<template>
  <div class="card bcard">
    <div class="row">
      <h3 class="grow">{{ title }}</h3>
      <template v-if="build && !editing">
        <button class="btn sm ghost" :title="$t('Copiar código de PoB')" @click="copyCode"><Copy />{{ copied ? $t('¡Copiado!') : $t('Código') }}</button>
        <button class="btn sm ghost" :title="$t('Importar otra')" @click="editing = true"><Upload /></button>
        <button class="btn sm ghost" :title="$t('Quitar')" @click="pob[which] = null"><Trash2 /></button>
      </template>
    </div>

    <template v-if="build && !editing">
      <div class="head">
        <img v-if="summary && classArt(summary.className, summary.ascendancy)" :src="classArt(summary.className, summary.ascendancy)!" class="portrait" alt="" />
        <div class="head-txt">
          <div class="who">
            <b>{{ summary ? $gn(summary.ascendancy && summary.ascendancy !== 'None' ? summary.ascendancy : summary.className) : build.label }}</b>
            <span v-if="summary" class="muted"> {{ $t('· nivel') }} {{ summary.level }}<template v-if="summary.mainSkill"> · {{ $gn(summary.mainSkill) }}</template></span>
          </div>
          <p v-if="summary && summary.ascendancy && summary.ascendancy !== 'None'" class="muted small cls">{{ $gn(summary.className) }}</p>
          <p class="muted small src">{{ build.source }}</p>
        </div>
      </div>
      <div v-if="keyStats.length" class="stats">
        <div v-for="k in keyStats" :key="k.label" class="stat" :title="k.title">
          <span class="muted small">{{ k.label }}</span>
          <b>{{ k.value }}</b>
        </div>
      </div>
      <p v-else-if="engine?.root && !error" class="muted small">{{ $t('Calculando…') }}</p>
    </template>

    <template v-else>
      <p class="muted small">{{ hint }}</p>
      <textarea v-model="input" rows="3" :placeholder="$t('Código de PoB o enlace (pobb.in, poe.ninja, maxroll, poe2db…)')" @keydown.ctrl.enter="importBuild" />
      <div class="row" style="margin-top: 8px">
        <button class="btn primary" :disabled="busy || !input.trim()" @click="importBuild">{{ busy ? $t('Importando…') : $t('Importar') }}</button>
        <button v-if="build" class="btn ghost" @click="editing = false">{{ $t('Cancelar') }}</button>
        <span class="grow" />
        <slot name="extra" />
      </div>
    </template>
    <p v-if="error" class="error small">{{ error }}</p>
  </div>
</template>

<style scoped>
.bcard { display: flex; flex-direction: column; gap: 6px; }
.bcard h3 { margin: 0; }
.who { font-size: 16px; }
.head { display: flex; align-items: center; gap: 14px; }
.head-txt { min-width: 0; flex: 1; }
.cls { margin: 0; }
.portrait {
  width: 84px; height: 84px; border-radius: 50%; flex: none; object-fit: cover;
  border: 2px solid rgba(201, 162, 75, 0.55); box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.5), 0 0 18px rgba(201, 162, 75, 0.18);
}
.src { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stats { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 6px; margin-top: 4px; }
.stat { display: flex; flex-direction: column; padding: 6px 8px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--line); }
.stat b { color: var(--gold-2); font-size: 15px; }
textarea { width: 100%; resize: vertical; font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
.btn svg { width: 15px; height: 15px; }
</style>
