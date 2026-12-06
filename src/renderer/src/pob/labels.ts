// Nombres en español de las stats y huecos de Path of Building (PoB los da en inglés).
// Lo que no esté aquí se muestra tal cual.

const STATS: Record<string, string> = {
  'Average Damage': 'Daño medio', 'Average Hit': 'Golpe medio', 'Average Burst Damage': 'Daño de ráfaga medio',
  'Attack Rate': 'Ataques por segundo', 'Cast Rate': 'Lanzamientos por segundo', 'Attack/Cast Rate': 'Usos por segundo',
  'Firing Rate': 'Disparos por segundo', 'Hit Rate': 'Golpes por segundo', 'Cast Time': 'Tiempo de lanzamiento',
  'Crit Chance': 'Prob. de crítico', 'Effective Crit Chance': 'Prob. de crítico efectiva', 'Crit Multiplier': 'Multiplicador de crítico',
  'Hit Chance': 'Prob. de acertar', 'Uncap. Hit Chance': 'Prob. de acertar (sin tope)',
  'Hit DPS': 'DPS de golpe', 'DoT DPS': 'DPS de daño en el tiempo', 'Total DoT DPS': 'DPS total en el tiempo',
  'Combined DPS': 'DPS combinado', 'Full DPS': 'DPS total (todas las habilidades)', 'Full Dot DPS': 'DPS en el tiempo (todas)',
  'Skill DPS': 'DPS de la habilidad', 'Total DPS inc. DoT': 'DPS total con daño en el tiempo',
  'Bleed DPS': 'DPS de sangrado', 'Ignite DPS': 'DPS de ignición', 'Poison DPS': 'DPS de veneno', 'Impale DPS': 'DPS de empalar',
  'Total DPS inc. Bleed': 'DPS total con sangrado', 'Total DPS inc. Ignite': 'DPS total con ignición',
  'Total DPS inc. Poison': 'DPS total con veneno', 'Total DPS inc. Impale': 'DPS total con empalar',
  'AoE Radius': 'Radio de área', 'Projectile Count': 'Proyectiles', 'Pierce Count': 'Perforaciones', 'Fork Count': 'Bifurcaciones',
  'Max Chain Count': 'Encadenamientos', 'Skill Duration': 'Duración de la habilidad', 'Skill Cooldown': 'Recarga de la habilidad',
  'Mana Cost': 'Coste de maná', 'Mana Cost per second': 'Coste de maná por segundo', 'Life Cost': 'Coste de vida',
  'Life Cost per second': 'Coste de vida por segundo', 'Energy Shield Cost': 'Coste de escudo de energía',
  'Strength': 'Fuerza', 'Dexterity': 'Destreza', 'Intelligence': 'Inteligencia',
  'Strength Required': 'Fuerza requerida', 'Dexterity Required': 'Destreza requerida', 'Intelligence Required': 'Inteligencia requerida',
  'Effective Hit Pool': 'Reserva efectiva de golpes (EHP)', 'Phys. Damage Reduction': 'Reducción de daño físico',
  'Phys Max Hit': 'Golpe máximo físico', 'Fire Max Hit': 'Golpe máximo de fuego', 'Cold Max Hit': 'Golpe máximo de frío',
  'Lightning Max Hit': 'Golpe máximo de rayo', 'Chaos Max Hit': 'Golpe máximo de caos', 'Elemental Max Hit': 'Golpe máximo elemental',
  'Total Life': 'Vida total', 'Unreserved Life': 'Vida sin reservar', 'Life Recoverable': 'Vida recuperable',
  'Life Regen': 'Regeneración de vida', 'Life Recovery': 'Recuperación de vida', 'Net Life Recovery': 'Recuperación neta de vida',
  'Energy Shield': 'Escudo de energía', 'Recoverable ES': 'Escudo de energía recuperable', 'ES Regen': 'Regeneración de escudo',
  'ES Recovery': 'Recuperación de escudo', 'Net ES Recovery': 'Recuperación neta de escudo',
  'Total Mana': 'Maná total', 'Unreserved Mana': 'Maná sin reservar', 'Mana Regen': 'Regeneración de maná',
  'Mana Recovery': 'Recuperación de maná', 'Net Mana Recovery': 'Recuperación neta de maná',
  'Total Spirit': 'Espíritu total', 'Unreserved Spirit': 'Espíritu sin reservar',
  'Armour': 'Armadura', 'Evasion Rating': 'Evasión', 'Evade Chance': 'Prob. de evadir', 'Melee Evade Chance': 'Prob. de evadir cuerpo a cuerpo',
  'Projectile Evade Chance': 'Prob. de evadir proyectiles', 'Deflection Rating': 'Desvío', 'Deflect Chance': 'Prob. de desviar',
  'Block Chance': 'Prob. de bloquear', 'Spell Block Chance': 'Prob. de bloquear hechizos',
  'Fire Resistance': 'Resistencia al fuego', 'Cold Resistance': 'Resistencia al frío',
  'Lightning Resistance': 'Resistencia al rayo', 'Chaos Resistance': 'Resistencia al caos',
  'Fire Res. Over Max': 'Res. al fuego sobre el máximo', 'Cold Res. Over Max': 'Res. al frío sobre el máximo',
  'Lightning Res. Over Max': 'Res. al rayo sobre el máximo', 'Chaos Res. Over Max': 'Res. al caos sobre el máximo',
  'Movement Speed Modifier': 'Velocidad de movimiento', 'Skill Movement Speed': 'Velocidad al usar la habilidad', 'Item Rarity': 'Rareza de objetos', 'Item Quantity': 'Cantidad de objetos',
  'Total Degen': 'Degeneración total', 'Total Net Recovery': 'Recuperación neta total', 'Rage': 'Ira',
  'Active Minion Limit': 'Esbirros máximos', 'Presence Radius': 'Radio de presencia', 'Reload Time': 'Tiempo de recarga',
  'MH Accuracy': 'Precisión (mano principal)', 'OH Accuracy': 'Precisión (mano secundaria)',
  'Devotion': 'Devoción', 'Tribute': 'Tributo', 'Total Darkness': 'Oscuridad total', 'Reserved Darkness': 'Oscuridad reservada',
  '%Inc Life': '% vida aumentada', '%Inc Mana from Tree': '% maná aumentado (árbol)', '%Inc ES from Tree': '% escudo aumentado (árbol)',
  '%Inc Evasion from Tree': '% evasión aumentada (árbol)', '%Inc Armour from Tree': '% armadura aumentada (árbol)',
  'Life Leech/On Hit Rate': 'Robo de vida / al golpear', 'Mana Leech/On Hit Rate': 'Robo de maná / al golpear',
  'ES Leech/On Hit Rate': 'Robo de escudo / al golpear', 'Rage Regen': 'Regeneración de ira',
  'Life Regen Recovery': 'Regeneración de vida', 'Mana Regen Recovery': 'Regeneración de maná',
  'Stun Threshold': 'Umbral de aturdimiento', 'Ailment Threshold': 'Umbral de estados', 'Spell Suppression Chance': 'Prob. de suprimir hechizos',
  'Total Damage per Bleed': 'Daño por sangrado', 'Total Damage per Ignite': 'Daño por ignición', 'Total Damage per Poison': 'Daño por veneno',
}

const SLOTS: Record<string, string> = {
  'Weapon 1': 'Arma', 'Weapon 2': 'Mano secundaria', 'Weapon 1 Swap': 'Arma (cambio)', 'Weapon 2 Swap': 'Mano secundaria (cambio)',
  Helmet: 'Casco', 'Body Armour': 'Armadura', Gloves: 'Guantes', Boots: 'Botas', Amulet: 'Amuleto',
  'Ring 1': 'Anillo 1', 'Ring 2': 'Anillo 2', 'Ring 3': 'Anillo 3', Belt: 'Cinturón',
  'Flask 1': 'Frasco 1', 'Flask 2': 'Frasco 2', 'Charm 1': 'Talismán 1', 'Charm 2': 'Talismán 2', 'Charm 3': 'Talismán 3',
}

export const statLabel = (l: string) => STATS[l] ?? l
export const slotLabel = (s?: string) => (s ? SLOTS[s] ?? s.replace(/^Weapon/, 'Arma').replace(/^Jewel/, 'Joya') : '')

/** Stats clave que se resumen arriba (el primero de cada grupo que tenga la build). */
export const KEY_STATS: { label: string; stats: string[] }[] = [
  { label: 'Daño', stats: ['FullDPS', 'CombinedDPS', 'TotalDPS', 'TotalDot'] },
  { label: 'EHP', stats: ['TotalEHP'] },
  { label: 'Vida', stats: ['Life'] },
  { label: 'Escudo de energía', stats: ['EnergyShield'] },
  { label: 'Espíritu', stats: ['Spirit'] },
  { label: 'Fuego', stats: ['FireResist'] },
  { label: 'Frío', stats: ['ColdResist'] },
  { label: 'Rayo', stats: ['LightningResist'] },
  { label: 'Caos', stats: ['ChaosResist'] },
]

/** Colores de rareza como en el juego. */
export const RARITY_COLOR: Record<string, string> = {
  NORMAL: '#c8c8c8', MAGIC: '#8888ff', RARE: '#ffff77', UNIQUE: '#af6025', RELIC: '#60c060',
}
