// Carpetas de progresión de builds (las versiones de una guía que se van cambiando al subir de nivel).
// El estado vive en el proceso principal; aquí solo se refleja.
import { reactive } from 'vue'
import { api } from './store'
import type { PlanPrompt, PlansState } from '../../shared/buildPlan'

export const plans = reactive<{ state: PlansState | null; prompt: PlanPrompt | null }>({ state: null, prompt: null })

let started = false
export async function initPlans() {
  if (started) return
  started = true
  api.onPlansChanged((s) => (plans.state = s))
  api.onPlanPrompt((p) => (plans.prompt = p))
  plans.state = await api.plans.state()
  plans.prompt = plans.state.prompt
}

/** Copia plana para mandar por IPC (los proxies reactivos no se pueden enviar). */
export const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x))
