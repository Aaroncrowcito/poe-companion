// Registro de módulos: añadir una herramienta nueva = añadir una entrada aquí.
import { computed, h, markRaw, ref, type Component, type FunctionalComponent } from 'vue'
// Iconos: arte oficial de Path of Exile 2 (interfaz del juego y objetos), uno por herramienta.
import homeArt from './assets/icons/home.png' // Icono de ciudad del mapa del mundo (AreaNodeTown), recortado sin el marco
import priceArt from './assets/icons/price.png' // Exalted Orb
import levelingArt from './assets/icons/leveling.png' // "+" de punto de pasiva al subir de nivel
import layoutsArt from './assets/icons/layouts.png' // Icono de misión
import regexArt from './assets/icons/regex.png' // Gemcutter's Prism
import notesArt from './assets/icons/notes.png' // Pergamino de la pantalla del mundo (U)
import lookupArt from './assets/icons/lookup.png' // Scroll of Wisdom
import settingsArt from './assets/icons/settings.png' // Rueda de opciones
import pobArt from './assets/icons/pob.png' // Pantalla de personaje (FourIconCharacterScreen)
import type { PanelId, Settings } from '../../shared/settings'
import type { GameInfo } from '../../shared/games'
import { game } from './store'
import HomePanel from './panels/HomePanel.vue'
import PricePanel from './panels/PricePanel.vue'
import LevelingPanel from './panels/LevelingPanel.vue'
import NotesPanel from './panels/NotesPanel.vue'
import RegexPanel from './panels/RegexPanel.vue'
import LookupPanel from './panels/LookupPanel.vue'
import SettingsPanel from './panels/SettingsPanel.vue'
import PobPanel from './panels/PobPanel.vue'
import CraftPanel from './panels/CraftPanel.vue'
const craftArt = './items/Currency_CurrencyUpgradeToRare.webp' // Orb of Alchemy (arte del juego, scripts/gen-item-art.mjs)

export interface ModuleDef {
  id: PanelId
  label: string
  desc: string
  icon: Component
  component: Component
  hotkey?: keyof Settings['hotkeys']
  /** Solo en la ventana principal (no en el overlay). */
  windowOnly?: boolean
  /** Solo si el juego activo lo soporta. */
  feature?: keyof GameInfo['features']
  /** No aparece como tarjeta en Inicio. */
  hideOnHome?: boolean
  /** No aparece en el menú: solo se abre con su atajo (p. ej. precios, encima del juego). */
  hidden?: boolean
  /** Sección del menú que se ilumina cuando este panel está abierto. */
  parent?: PanelId
}

const art = (src: string): Component => {
  const c: FunctionalComponent = () => h('img', { src, class: 'game-icon', alt: '', draggable: false })
  return markRaw(c)
}
const House = art(homeArt), Coins = art(priceArt), Route = art(levelingArt), Map = art(layoutsArt)
const Regex = art(regexArt), NotebookPen = art(notesArt), Search = art(lookupArt), SettingsIcon = art(settingsArt), Pob = art(pobArt), Craft = art(craftArt)

const all: ModuleDef[] = [
  { id: 'home', label: 'Inicio', desc: '', icon: House, component: HomePanel, windowOnly: true, hideOnHome: true },
  { id: 'price', label: 'Precios', desc: 'Precio de un objeto con la API oficial de trade. Moneda con el mercado de intercambio.', icon: Coins, component: PricePanel, hotkey: 'priceCheck', hidden: true },
  { id: 'leveling', label: 'Leveo', desc: 'Guía de campaña encima del juego que avanza sola al cambiar de zona, con los layouts de cada zona.', icon: Route, component: LevelingPanel, hotkey: 'leveling', feature: 'leveling' },
  { id: 'layouts', label: 'Layouts', desc: 'Esquemas de cada zona para orientarte con el minimapa.', icon: Map, component: LevelingPanel, hotkey: 'layouts', feature: 'layouts', hidden: true, parent: 'leveling' },
  { id: 'pob', label: 'Builds', desc: 'Path of Building: compara tu personaje con la guía y prueba objetos copiados para ver si suben daño, EHP o resistencias.', icon: Pob, component: PobPanel, hotkey: 'pob', feature: 'pob' },
  { id: 'craft', label: 'Crafteo', desc: 'Simulador de crafteo: orbes, omens, esencias y desecración con los mods y tiers reales, y probabilidad de sacar lo que buscas.', icon: Craft, component: CraftPanel, feature: 'pob' },
  { id: 'regex', label: 'Regex', desc: 'Generador de regex para el stash y presets con atajo propio.', icon: Regex, component: RegexPanel, hotkey: 'regex' },
  { id: 'notes', label: 'Notas', desc: 'Notas del build y códigos de Path of Building.', icon: NotebookPen, component: NotesPanel, hotkey: 'notes' },
  { id: 'lookup', label: 'Buscar', desc: 'Abre un objeto o mecánica en la wiki y la base de datos.', icon: Search, component: LookupPanel, hotkey: 'lookup' },
  { id: 'settings', label: 'Ajustes', desc: 'Atajos, liga, Client.txt y apariencia.', icon: SettingsIcon, component: SettingsPanel, hideOnHome: true },
]
all.forEach((m) => {
  m.icon = markRaw(m.icon)
  m.component = markRaw(m.component)
})

/** Módulos disponibles para el juego activo. */
export const modules = computed(() => all.filter((m) => !m.feature || game.value.features[m.feature]))

/** Módulos que salen en el menú lateral y en Inicio. */
export const menuModules = computed(() => modules.value.filter((m) => !m.hidden))

/** Panel abierto (lo comparten la barra lateral, Inicio y el overlay). */
export const activePanel = ref<PanelId>('home')

/** "CommandOrControl+Shift+X" -> "Ctrl+Shift+X" */
export const prettyKey = (accel?: string) => (accel ?? '').replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl')
