// Vista de la guía compartida por la caja compacta, el panel F2 y los layouts.
import { computed } from 'vue'
import { state } from './store'
import {
  actLabel,
  actOf,
  buildAreaIndex,
  buildHintIndex,
  flattenGuide,
  parseRecommendation,
  renderLine,
  type GuideLine,
} from '../../shared/guide'
import { AREAS, ASSETS, DEFAULT_GUIDE, hasLayouts } from '../../shared/guideData'

export const AREA_INDEX = buildAreaIndex(AREAS)
const HINT_INDEX = buildHintIndex(ASSETS.hints)

export const asset = (path: string) => `exile-ui/${path.split('/').map(encodeURIComponent).join('/')}`

export const guide = computed(() => state.settings?.customGuide ?? DEFAULT_GUIDE)
export const lv = computed(() => state.leveling!)
export const pages = computed(() =>
  flattenGuide(guide.value, { leagueStart: lv.value.leagueStart, optionals: lv.value.optionals }),
)
export const currentPage = computed(() => pages.value[lv.value.page])
export const visibleCount = computed(() => pages.value.filter((p) => p.visible).length)
export const visiblePosition = computed(
  () => pages.value.slice(0, lv.value.page + 1).filter((p) => p.visible).length,
)
export const isLastPage = computed(() => !pages.value.slice(lv.value.page + 1).some((p) => p.visible))

const currentAct = computed(() => actOf(lv.value.areaId) ?? actOf(currentPage.value?.target))

export function renderLines(lines: string[]): GuideLine[] {
  const ctx = { areas: AREA_INDEX, hints: HINT_INDEX, currentAct: currentAct.value }
  return lines.map((l) => renderLine(l, ctx))
}

export const currentLines = computed(() => renderLines(currentPage.value?.lines ?? []))

export const area = computed(() => (lv.value.areaId ? AREA_INDEX.get(lv.value.areaId) : undefined))
export const areaName = computed(() => area.value?.name ?? lv.value.zoneName ?? '')
export const actName = computed(() => actLabel(currentAct.value))
export const zoneHasLayouts = computed(() => hasLayouts(lv.value.areaId))

/** Nivel recomendado de la zona actual frente al nivel del personaje. */
export const levelStatus = computed(() => {
  const rec = parseRecommendation(area.value?.recommendation)
  const lvl = lv.value.characterLevel
  if (!rec || !lvl) return null
  const color = lvl >= rec.leave ? '#6fcf7f' : lvl >= rec.enter ? '#ffe14d' : lvl >= rec.enter - 2 ? '#ff9a3c' : '#e06c5f'
  return { rec, lvl, color, text: rec.enter === rec.leave ? `${rec.enter}` : `${rec.enter}–${rec.leave}` }
})

/** La caja se muestra en la campaña (o antes de entrar en ninguna zona), no en mapas ni hideouts. */
export const inCampaign = computed(() => !lv.value.areaId || !!actOf(lv.value.areaId))
