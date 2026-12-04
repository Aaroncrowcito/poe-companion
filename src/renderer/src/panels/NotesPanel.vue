<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { state, uid, updateSettings } from '../store'
import type { NotePage } from '../../../shared/settings'

const notes = ref<NotePage[]>(JSON.parse(JSON.stringify(state.settings!.notes)))
const selectedId = ref(notes.value[0]?.id)
const selected = computed(() => notes.value.find((n) => n.id === selectedId.value))

// Guardado automático con un pequeño retraso mientras se escribe.
let timer: ReturnType<typeof setTimeout> | null = null
watch(
  notes,
  () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => updateSettings({ notes: notes.value }), 500)
  },
  { deep: true },
)

function add() {
  const n = { id: uid(), title: 'Nueva nota', body: '' }
  notes.value.push(n)
  selectedId.value = n.id
}
function remove(id: string) {
  const n = notes.value.find((x) => x.id === id)
  if (!n || !confirm(`¿Borrar la nota "${n.title}"?`)) return
  notes.value = notes.value.filter((x) => x.id !== id)
  selectedId.value = notes.value[0]?.id
}
</script>

<template>
  <div>
    <h2>Notas y builds</h2>
    <p class="muted small">Pasos del build, códigos de Path of Building, prioridades de pasivas… Se guardan solas.</p>
    <div class="row wrap pages">
      <button v-for="n in notes" :key="n.id" :class="['btn sm', { primary: n.id === selectedId }]" @click="selectedId = n.id">
        {{ n.title || 'Sin título' }}
      </button>
      <button class="btn sm ghost" @click="add">+ Nueva</button>
    </div>
    <template v-if="selected">
      <div class="row" style="margin-top: 10px">
        <input v-model="selected.title" class="grow" placeholder="Título" />
        <button class="btn sm ghost" @click="remove(selected.id)">Borrar</button>
      </div>
      <textarea v-model="selected.body" class="body" placeholder="Escribe aquí…"></textarea>
    </template>
  </div>
</template>

<style scoped>
.pages { gap: 6px; }
.body { margin-top: 8px; min-height: 360px; font-family: 'Segoe UI', system-ui, sans-serif; font-size: 14px; line-height: 1.5; }
</style>
