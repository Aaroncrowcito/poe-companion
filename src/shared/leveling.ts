// Estado de la guía de leveo: página actual, timers por acto y datos de la zona.
// Avanza cuando Client.txt dice que se genera la zona objetivo de la página.

import { actOf, type GuidePage } from './guide'

export interface LevelingState {
  /** Índice global de la página actual (ver GuidePage.index). */
  page: number
  leagueStart: boolean
  optionals: boolean
  runStartedAt?: number
  actStartedAt?: number
  currentAct?: string
  /** Tiempo por acto ("1", "2", …, "I") en ms. */
  actSplits: Record<string, number>
  characterLevel?: number
  characterName?: string
  areaId?: string
  areaLevel?: number
  zoneName?: string
}

export function initialState(prev?: Partial<LevelingState>): LevelingState {
  return {
    page: 0,
    leagueStart: prev?.leagueStart ?? true,
    optionals: prev?.optionals ?? false,
    actSplits: {},
  }
}

/** Siguiente página visible a partir de `from` (incluida). */
export function nextVisible(pages: GuidePage[], from: number): number {
  for (let i = Math.max(0, from); i < pages.length; i++) if (pages[i].visible) return i
  return Math.min(Math.max(0, from), pages.length - 1)
}
export function prevVisible(pages: GuidePage[], from: number): number {
  for (let i = Math.min(from, pages.length - 1); i >= 0; i--) if (pages[i].visible) return i
  return nextVisible(pages, 0)
}

/** Cuántas páginas visibles se miran hacia delante (por si se salta algún paso). */
const LOOKAHEAD = 3

export function onAreaEntered(
  pages: GuidePage[],
  state: LevelingState,
  areaId: string,
  areaLevel: number | undefined,
  now = Date.now(),
): LevelingState {
  const id = areaId.toLowerCase()
  const next: LevelingState = { ...state, areaId: id, areaLevel, actSplits: { ...state.actSplits } }

  // Timers por acto.
  const act = actOf(id)
  if (act && act !== state.currentAct) {
    if (state.currentAct && state.actStartedAt !== undefined && next.actSplits[state.currentAct] === undefined) {
      next.actSplits[state.currentAct] = now - state.actStartedAt
    }
    next.currentAct = act
    next.actStartedAt = now
  }
  if (act) next.runStartedAt ??= now

  // Avance de página.
  let i = nextVisible(pages, state.page)
  for (let seen = 0; i < pages.length && seen <= LOOKAHEAD; i++) {
    if (!pages[i].visible) continue
    if (pages[i].target === id) {
      next.page = nextVisible(pages, i + 1)
      break
    }
    seen++
  }
  return next
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`
}
