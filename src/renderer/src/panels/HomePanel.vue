<script setup lang="ts">
// Inicio de la ventana principal: estado y tarjetas de herramientas.
import { computed } from 'vue'
import { ArrowRight } from 'lucide-vue-next'
import { game, state } from '../store'
import { activePanel, menuModules, prettyKey } from '../modules'

const tools = computed(() => menuModules.value.filter((m) => !m.hideOnHome))
const fileName = (p: string | null) => (p ? p.split(/[\\/]/).slice(-3).join('\\') : '')
</script>

<template>
  <div class="home">
    <section class="hero">
      <div>
        <div class="kicker">{{ game.short }} · Companion</div>
        <h1>{{ game.name }}</h1>
        <span class="flourish"></span>
        <p class="muted">Abre el juego en ventana sin bordes y usa los atajos encima de él. Sin cuenta y sin anuncios.</p>
      </div>
    </section>

    <div class="status">
      <div class="stat">
        <span :class="['dot', { on: state.gameAttached }]"></span>
        <div>
          <div class="k">Juego</div>
          <div class="v">{{ state.gameAttached ? 'Detectado' : 'No está abierto' }}</div>
        </div>
      </div>
      <div class="stat">
        <span :class="['dot', { on: !!state.logPath }]"></span>
        <div>
          <div class="k">Client.txt</div>
          <div class="v" :title="state.logPath ?? ''">{{ state.logPath ? fileName(state.logPath) : 'No encontrado' }}</div>
        </div>
      </div>
      <div class="stat">
        <span class="dot on gold"></span>
        <div>
          <div class="k">Liga</div>
          <div class="v">{{ state.settings?.league || 'Automática' }}</div>
        </div>
      </div>
      <div class="stat link" title="Abrir el price check para pegar un objeto copiado" @click="activePanel = 'price'">
        <span class="dot on gold"></span>
        <div>
          <div class="k">Precio de objeto (en el juego)</div>
          <div class="v"><span class="kbd">{{ prettyKey(state.settings?.hotkeys.priceCheck) }}</span></div>
        </div>
      </div>
      <div class="stat">
        <span class="dot on gold"></span>
        <div>
          <div class="k">Mostrar / ocultar overlay</div>
          <div class="v"><span class="kbd">{{ prettyKey(state.settings?.hotkeys.toggleOverlay) }}</span></div>
        </div>
      </div>
    </div>

    <h3>Herramientas</h3>
    <div class="tiles">
      <button v-for="m in tools" :key="m.id" class="tile" @click="activePanel = m.id">
        <span class="ico"><component :is="m.icon" /></span>
        <span class="txt">
          <span class="name">{{ m.label }}</span>
          <span class="desc">{{ m.desc }}</span>
        </span>
        <span class="foot">
          <span v-if="m.hotkey" class="kbd">{{ prettyKey(state.settings?.hotkeys[m.hotkey]) }}</span>
          <span class="grow"></span>
          <ArrowRight class="go" />
        </span>
      </button>
    </div>
    <p v-if="!game.features.leveling" class="muted small" style="margin-top: 14px">
      La guía de leveo y los layouts de {{ game.short }} llegarán más adelante.
    </p>
  </div>
</template>

<style scoped>
.hero {
  position: relative; padding: 26px 28px; border-radius: 16px; margin-bottom: 18px; overflow: hidden;
  border: 1px solid var(--line-2);
  background: var(--hero-bg);
}
.hero::after {
  content: ''; position: absolute; right: -40px; top: -40px; width: 220px; height: 220px; transform: rotate(45deg);
  border: 1px solid rgba(232, 200, 115, 0.18); box-shadow: inset 0 0 0 22px rgba(232, 200, 115, 0.03);
}
.kicker { color: var(--gold); font-family: 'Fontin SmallCaps', var(--font); font-size: 14px; letter-spacing: 1.2px; margin-bottom: 4px; }
.hero h1 { font-size: 30px; }
.hero p { margin: 6px 0 0; max-width: 560px; }

.status { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
.stat {
  display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px;
  background: var(--bg-2); border: 1px solid var(--line);
}
.stat.link { cursor: pointer; }
.stat.link:hover { border-color: var(--line-2); background: var(--bg-3); }
.stat .k { font-family: 'Fontin SmallCaps', var(--font); font-size: 13px; color: var(--muted); letter-spacing: 0.6px; }
.stat .v { font-weight: 600; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 220px; }
.dot { width: 9px; height: 9px; border-radius: 50%; background: var(--dim); flex: none; }
.dot.on { background: var(--good); box-shadow: 0 0 10px rgba(111, 207, 127, 0.6); }
.dot.gold { background: var(--gold); box-shadow: 0 0 10px rgba(201, 162, 75, 0.5); }

.tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.tile {
  display: flex; flex-direction: column; gap: 12px; text-align: left; cursor: pointer; font: inherit; color: inherit;
  padding: 16px; border-radius: 14px; border: 1px solid var(--line);
  background: var(--tile-bg);
  transition: transform 0.15s, border-color 0.15s, box-shadow 0.15s;
}
.tile:hover { background: var(--tile-bg-hover); transform: translateY(-2px); border-color: rgba(201, 162, 75, 0.6); box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45), 0 0 24px rgba(201, 162, 75, 0.08); }
.ico {
  width: 54px; height: 54px; border-radius: 10px; display: grid; place-items: center; color: var(--gold-2);
  background: radial-gradient(circle at 30% 25%, rgba(232, 200, 115, 0.22), rgba(232, 200, 115, 0.04));
  border: 1px solid rgba(201, 162, 75, 0.35);
}
.ico :deep(svg) { width: 22px; height: 22px; stroke-width: 1.6; }
.txt { display: flex; flex-direction: column; gap: 4px; }
.name { font-family: var(--display); font-weight: 700; font-size: 15.5px; letter-spacing: 0.5px; color: var(--text); }
.desc { color: var(--muted); font-size: 13px; line-height: 1.4; }
.foot { display: flex; align-items: center; margin-top: auto; }
.go { width: 16px; height: 16px; color: var(--dim); transition: color 0.15s, transform 0.15s; }
.tile:hover .go { color: var(--gold-2); transform: translateX(3px); }
</style>
