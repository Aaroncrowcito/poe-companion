<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { api, game } from '../store'
import { parseItem } from '../../../shared/itemParser'

const props = defineProps<{ payload?: { itemText?: string }; openCount: number }>()
const query = ref('')

watch(
  () => props.openCount,
  () => {
    if (!props.payload?.itemText) return
    try {
      const item = parseItem(props.payload.itemText)
      query.value = item.rarity === 'Unique' ? item.name : item.baseType
    } catch {}
  },
  { immediate: true },
)

const sites = computed(() => [
  { name: game.value.links.wikiName, url: game.value.links.wiki },
  { name: game.value.links.dbName, url: game.value.links.db },
])
const links = computed(() => [
  { name: 'Trade oficial', url: game.value.links.trade },
  { name: `poe.ninja (${game.value.short})`, url: game.value.links.ninja },
  { name: 'Árbol de pasivas', url: game.value.links.tree },
  { name: 'pobb.in', url: 'https://pobb.in' },
])

function open(url: string) {
  api.openExternal(url)
}
</script>

<template>
  <div>
    <h2>Buscar</h2>
    <p class="muted small">Busca un objeto, gema o mecánica. Se abre en tu navegador.</p>
    <input v-model="query" placeholder="p.ej. Headhunter, Exalted Orb, Bleed…" @keydown.enter="open(sites[0].url(query))" />
    <div class="row wrap" style="margin-top: 8px">
      <button v-for="s in sites" :key="s.name" class="btn" :disabled="!query.trim()" @click="open(s.url(query))">
        {{ s.name }} ↗
      </button>
    </div>
    <h3>Enlaces rápidos</h3>
    <div class="row wrap">
      <button v-for="l in links" :key="l.name" class="btn sm" @click="open(l.url)">{{ l.name }} ↗</button>
    </div>
  </div>
</template>
