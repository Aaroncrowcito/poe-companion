// Diagnóstico de una build: avisos con lo que falla (resistencias sin cap, espíritu de más,
// puntos sin gastar…) y cómo arreglarlo. Usa el resumen que da el motor de PoB, así que los
// números son los mismos que verías en Path of Building.
import type { PobKpi, PobSummary } from './pob'

export type DiagSeverity = 'critical' | 'warning' | 'tip'
export type BuildTab = 'tree' | 'gems' | 'items' | 'config'

export type DiagAction =
  /** Abrir "Qué comprar" buscando objetos que suban este KPI. */
  | { kind: 'reco'; kpi: PobKpi; label: string }
  /** Ir a una pestaña de la vista de la build. */
  | { kind: 'tab'; tab: BuildTab; label: string }

export interface Diagnostic {
  id: string
  severity: DiagSeverity
  title: string
  detail: string
  actions: DiagAction[]
}

const ELEMENTS = [
  { key: 'Fire', es: 'fuego' },
  { key: 'Cold', es: 'frío' },
  { key: 'Lightning', es: 'rayo' },
] as const

const ATTRS = [
  { key: 'Str', es: 'Fuerza' },
  { key: 'Dex', es: 'Destreza' },
  { key: 'Int', es: 'Inteligencia' },
] as const

/** Vida + escudo mínimos razonables para el nivel (0 = aún no importa). */
export function poolTarget(level: number): number {
  if (level >= 90) return 5000
  if (level >= 85) return 4000
  if (level >= 75) return 3000
  if (level >= 65) return 2200
  return 0
}

/** Puntos de ascendencia que suele tener un personaje de este nivel (pruebas hechas a su ritmo). */
export function expectedAscendancy(level: number): number {
  if (level >= 75) return 8
  if (level >= 60) return 6
  if (level >= 45) return 4
  if (level >= 30) return 2
  return 0
}

const CORE_SLOTS: [string, string][] = [
  ['Weapon 1', 'arma'], ['Helmet', 'casco'], ['Body Armour', 'armadura'], ['Gloves', 'guantes'], ['Boots', 'botas'],
  ['Amulet', 'amuleto'], ['Ring 1', 'anillo'], ['Ring 2', 'segundo anillo'], ['Belt', 'cinturón'],
]

/** Avisos de PoB traducidos; null si ya lo cubre una regla propia. */
export function translateWarning(w: string): string | null {
  if (/requirement of|unreserved (Mana|Spirit) is negative|too many passive points|too many ascendancy points/i.test(w)) return null
  let m = /^You do not have enough (.+?) to use: (.+)$/i.exec(w)
  if (m) return `No tienes ${m[1].replace('Energy Shield and Mana', 'escudo y maná').replace('Mana', 'maná').replace('Life', 'vida')} suficiente para usar ${m[2]}.`
  m = /^You have (\d+) Weapon set (\d) passives available$/i.exec(w)
  if (m) return `Te quedan ${m[1]} pasivas del set de armas ${m[2]} por asignar.`
  m = /^You have allocated (\d+) too many weapon set (\d) passives$/i.exec(w)
  if (m) return `Tienes ${m[1]} pasivas de más en el set de armas ${m[2]}.`
  m = /^You have too many gems in your (.+) socket group$/i.exec(w)
  if (m) return `Hay demasiadas gemas en el grupo de ${m[1]}.`
  m = /^(.+) DPS exceeds in game limit$/i.exec(w)
  if (m) return `El DPS de ${m[1]} pasa el límite del juego.`
  return w
}

export function diagnose(s: PobSummary): Diagnostic[] {
  const out: Diagnostic[] = []
  const r = s.raw ?? {}
  const level = s.level ?? 1
  const n = (k: string) => (typeof r[k] === 'number' ? r[k] : 0)
  const fmt = (v: number) => Math.round(v).toLocaleString('es-ES')
  const add = (d: Diagnostic) => out.push(d)

  // ---- Espíritu y maná ----
  if ('SpiritUnreserved' in r && n('SpiritUnreserved') < 0) {
    add({
      id: 'spirit', severity: 'critical', title: 'Te falta espíritu',
      detail: `Reservas ${fmt(n('Spirit') - n('SpiritUnreserved'))} de ${fmt(n('Spirit'))} de espíritu. Sube espíritu en amuleto, armadura o cetro, o desactiva un buff persistente.`,
      actions: [{ kind: 'tab', tab: 'gems', label: 'Ver gemas' }, { kind: 'tab', tab: 'items', label: 'Ver objetos' }],
    })
  }
  if ('ManaUnreserved' in r && n('ManaUnreserved') < 0) {
    add({
      id: 'mana-reserved', severity: 'critical', title: 'Maná reservado de más',
      detail: `Te quedan ${fmt(n('ManaUnreserved'))} de maná sin reservar.`,
      actions: [{ kind: 'tab', tab: 'gems', label: 'Ver gemas' }],
    })
  } else if (n('ManaCost') > 0 && n('ManaUnreserved') >= 0 && n('ManaCost') > n('ManaUnreserved')) {
    add({
      id: 'mana-cost', severity: 'warning', title: 'No te llega el maná para la habilidad',
      detail: `Cuesta ${fmt(n('ManaCost'))} de maná y solo tienes ${fmt(n('ManaUnreserved'))} libre.`,
      actions: [{ kind: 'tab', tab: 'items', label: 'Ver objetos' }, { kind: 'tab', tab: 'tree', label: 'Ver árbol' }],
    })
  }

  // ---- Atributos ----
  const missingAttr = ATTRS.filter((a) => n('Req' + a.key) > n(a.key)).map((a) => `${a.es} ${fmt(n(a.key))}/${fmt(n('Req' + a.key))}`)
  if (missingAttr.length) {
    add({
      id: 'attributes', severity: 'critical', title: 'No llegas a los requisitos de atributos',
      detail: `${missingAttr.join(', ')}. Las gemas u objetos que lo piden no funcionan hasta que llegues.`,
      actions: [{ kind: 'tab', tab: 'tree', label: 'Ver árbol' }, { kind: 'tab', tab: 'items', label: 'Ver objetos' }],
    })
  }

  // ---- Resistencias ----
  const missing = ELEMENTS.filter((e) => n('Missing' + e.key + 'Resist') > 0)
  if (missing.length) {
    const worst = Math.max(...missing.map((e) => n('Missing' + e.key + 'Resist')))
    add({
      id: 'res', severity: level >= 60 && worst > 15 ? 'critical' : 'warning',
      title: 'Resistencias elementales sin el máximo',
      detail: `Te falta ${missing.map((e) => `${e.es} ${fmt(n('Missing' + e.key + 'Resist'))} %`).join(', ')}. Súbelas con mods de equipo, runas o nodos del árbol.`,
      actions: [{ kind: 'reco', kpi: 'res', label: 'Buscar objetos que lo arreglen' }, { kind: 'tab', tab: 'items', label: 'Ver objetos' }],
    })
  }
  if (!r.ChaosInoculation && 'ChaosResist' in r && n('ChaosResist') < 0 && level >= 70) {
    add({
      id: 'chaos', severity: 'tip', title: `Resistencia al caos negativa (${fmt(n('ChaosResist'))} %)`,
      detail: 'En mapas el daño de caos pega mucho. Llegar al menos a 0 % sube bastante lo que aguantas.',
      actions: [{ kind: 'reco', kpi: 'res', label: 'Buscar objetos' }],
    })
  }

  // ---- Daño ----
  if (s.skillType === 'attack' && 'HitChance' in r && n('HitChance') < 95) {
    add({
      id: 'hit', severity: n('HitChance') < 85 ? 'critical' : 'warning', title: `Aciertas el ${fmt(n('HitChance'))} % de los ataques`,
      detail: 'Cada fallo es daño perdido. Sube la precisión con mods de equipo (anillos, guantes, casco) o nodos del árbol.',
      actions: [{ kind: 'tab', tab: 'items', label: 'Ver objetos' }, { kind: 'tab', tab: 'tree', label: 'Ver árbol' }],
    })
  }
  if (s.mainSkill && n('FullDPS') <= 0 && n('CombinedDPS') <= 0 && n('TotalDPS') <= 0 && n('TotalDot') <= 0) {
    add({
      id: 'no-dps', severity: 'warning', title: 'La habilidad principal no hace daño',
      detail: `PoB no calcula daño para ${s.mainSkill}. Revisa que la gema esté activa y que tengas el arma que pide.`,
      actions: [{ kind: 'tab', tab: 'gems', label: 'Ver gemas' }],
    })
  }

  // ---- Defensa ----
  const pool = n('Life') + n('EnergyShield') + n('Ward')
  const target = poolTarget(level)
  if (target && pool < target) {
    add({
      id: 'pool', severity: pool < target * 0.7 ? 'critical' : 'warning', title: `Poca vida + escudo (${fmt(pool)})`,
      detail: `A nivel ${level} conviene tener al menos ${fmt(target)} entre vida y escudo de energía para que no te maten de un golpe.`,
      actions: [{ kind: 'reco', kpi: 'ehp', label: 'Buscar objetos con más EHP' }, { kind: 'tab', tab: 'tree', label: 'Ver árbol' }],
    })
  }
  if (level >= 70 && n('PhysicalDamageReduction') < 10 && n('EvadeChance') < 20 && n('EffectiveBlockChance') < 15 && n('DeflectChance') < 15 && n('EnergyShield') < pool * 0.3) {
    add({
      id: 'layers', severity: 'tip', title: 'Sin capa defensiva contra golpes',
      detail: 'Casi sin armadura, evasión, bloqueo ni escudo de energía. Cualquiera de ellas reduce mucho los golpes físicos.',
      actions: [{ kind: 'reco', kpi: 'ehp', label: 'Buscar objetos con más EHP' }],
    })
  }

  // ---- Árbol ----
  const asc = s.ascendancy && s.ascendancy !== 'None' ? s.ascendancy : ''
  if (level >= 40 && !asc) {
    add({ id: 'no-asc', severity: 'warning', title: 'Sin ascendencia', detail: 'Elige tu ascendencia y asigna sus nodos en el árbol.', actions: [{ kind: 'tab', tab: 'tree', label: 'Ver árbol' }] })
  } else if (asc && s.points && s.points.asc < expectedAscendancy(level)) {
    add({
      id: 'asc-points', severity: 'tip', title: `Solo ${s.points.asc} de ${s.points.ascMax} puntos de ascendencia`,
      detail: `A nivel ${level} lo normal es tener ${expectedAscendancy(level)}. Si ya hiciste las pruebas, asígnalos en el árbol.`,
      actions: [{ kind: 'tab', tab: 'tree', label: 'Ver árbol' }],
    })
  }
  if (s.points) {
    const free = s.points.available - s.points.used
    if (free > 0) {
      add({
        id: 'points', severity: free >= 5 ? 'warning' : 'tip', title: `${free} ${free === 1 ? 'punto' : 'puntos'} de pasiva sin gastar`,
        detail: `A nivel ${level} tienes ${s.points.available} puntos y el árbol usa ${s.points.used}.`,
        actions: [{ kind: 'tab', tab: 'tree', label: 'Ver árbol' }],
      })
    } else if (free < 0) {
      add({
        id: 'points-over', severity: 'warning', title: `El árbol usa ${-free} ${free === -1 ? 'punto' : 'puntos'} más de los que tienes`,
        detail: `A nivel ${level} tienes ${s.points.available} puntos y el árbol usa ${s.points.used}. Es un árbol para un nivel más alto.`,
        actions: [{ kind: 'tab', tab: 'tree', label: 'Ver árbol' }],
      })
    }
  }
  if ((s.emptySockets ?? 0) > 0) {
    const k = s.emptySockets!
    add({
      id: 'sockets', severity: 'tip', title: `${k} ${k === 1 ? 'engarce de joya vacío' : 'engarces de joya vacíos'}`,
      detail: 'Has asignado engarces del árbol sin joya. Una joya rara barata suele dar más que un nodo normal.',
      actions: [{ kind: 'tab', tab: 'tree', label: 'Ver árbol' }],
    })
  }

  // ---- Objetos ----
  if (level >= 15) {
    const have = new Set(s.items.map((i) => i.slot))
    const empty = CORE_SLOTS.filter(([slot]) => !have.has(slot)).map(([, es]) => es)
    if (empty.length) {
      add({
        id: 'empty-slots', severity: empty.includes('arma') ? 'critical' : 'warning',
        title: empty.length === 1 ? `Te falta ${empty[0]}` : `Huecos vacíos: ${empty.join(', ')}`,
        detail: 'Cualquier objeto con vida o resistencias es mejor que dejar el hueco vacío.',
        actions: [{ kind: 'reco', kpi: 'balanced', label: 'Buscar objetos' }, { kind: 'tab', tab: 'items', label: 'Ver objetos' }],
      })
    }
  }

  // ---- Avisos de PoB que no cubren las reglas anteriores ----
  const seen = new Set<string>()
  for (const w of s.warnings ?? []) {
    const t = translateWarning(w)
    if (!t || seen.has(t)) continue
    seen.add(t)
    add({ id: 'pob-' + seen.size, severity: 'warning', title: 'Aviso de Path of Building', detail: t, actions: [] })
  }

  const order: Record<DiagSeverity, number> = { critical: 0, warning: 1, tip: 2 }
  return out.sort((a, b) => order[a.severity] - order[b.severity])
}
