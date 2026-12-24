/**
 * The pregenerated first-level characters, and the weapons and spells they use.
 * Built by the 2024 rules (SRD 5.2.1): standard array, one background's
 * ability increases and Origin feat, and a class's starting equipment.
 */
import type { Dice } from './dice'

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'
export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha']

/** Weapon Mastery properties in use. */
export type Mastery = 'Graze' | 'Sap' | 'Slow' | 'Vex'

export interface Weapon {
  id: string
  name: string
  dice: Dice
  type: string
  ability: Ability
  melee: boolean
  /** Normal and long range in feet, if it can be thrown or shot. */
  range?: readonly [number, number]
  light?: boolean
  mastery?: Mastery
  /** How many are carried, for weapons that are thrown away. */
  count?: number
}

export interface Spell {
  id: string
  name: string
  level: 0 | 1
  time: 'action' | 'bonus'
  /** Reach of the effect in feet; 0 for spells on the caster. */
  range: number
  kind: 'attack' | 'save' | 'missiles' | 'heal' | 'shieldOfFaith'
  /** For attack spells: made in melee, so no trouble shooting at close quarters. */
  melee?: boolean
  dice?: Dice
  type?: string
  save?: Ability
  /** Half damage on a successful save. */
  half?: boolean
  rider?: 'edge' | 'slow' | 'noReactions' | 'push'
  note?: string
}

export interface Character {
  id: string
  name: string
  species: string
  className: string
  background: string
  abilities: Record<Ability, number>
  saves: Ability[]
  hp: number
  ac: number
  armor: string
  speed: number
  weapons: Weapon[]
  spells: Spell[]
  spellAbility?: Ability
  slots: number
  /** Spell that Magic Initiate lets them cast once without a slot. */
  freeSpell?: string
  /** Can cast Shield as a Reaction. */
  shield?: boolean
  secondWind?: number
  adrenalineRush?: number
  relentless?: boolean
  savageAttacker?: boolean
  sneakAttack?: boolean
  alert?: boolean
  lucky?: boolean
  /** Small enough, and nimble enough, to move through a Medium enemy's space. */
  nimble?: boolean
  /** What sets the character apart, for the sheet. */
  traits: string[]
}

export const PROFICIENCY = 2

export const modifier = (score: number): number => Math.floor((score - 10) / 2)

const dagger: Weapon = {
  id: 'dagger', name: 'Dagger', dice: [1, 4], type: 'piercing', ability: 'dex',
  melee: true, range: [20, 60], light: true, count: 2,
}

const FIGHTER: Character = {
  id: 'fighter', name: 'Grusha Ironjaw', species: 'Orc', className: 'Fighter', background: 'Soldier',
  abilities: { str: 17, dex: 13, con: 15, int: 8, wis: 12, cha: 10 },
  saves: ['str', 'con'], hp: 12, ac: 17, armor: 'Chain mail, Defense style', speed: 30,
  weapons: [
    { id: 'greatsword', name: 'Greatsword', dice: [2, 6], type: 'slashing', ability: 'str', melee: true, mastery: 'Graze' },
    { id: 'flail', name: 'Flail', dice: [1, 8], type: 'bludgeoning', ability: 'str', melee: true, mastery: 'Sap' },
    {
      id: 'javelin', name: 'Javelin', dice: [1, 6], type: 'piercing', ability: 'str',
      melee: true, range: [30, 120], mastery: 'Slow', count: 8,
    },
  ],
  spells: [], slots: 0,
  secondWind: 2, adrenalineRush: 2, relentless: true, savageAttacker: true,
  traits: [
    'Second Wind: heal 1d10+1 as a Bonus Action, twice',
    'Adrenaline Rush: Dash as a Bonus Action and gain 2 Temporary HP, twice',
    'Relentless Endurance: drop to 1 HP instead of 0, once',
    'Savage Attacker: once a turn, roll weapon damage twice and keep the better',
  ],
}

const ROGUE: Character = {
  id: 'rogue', name: 'Pip Quickthistle', species: 'Halfling', className: 'Rogue', background: 'Criminal',
  abilities: { str: 8, dex: 17, con: 15, int: 13, wis: 12, cha: 10 },
  saves: ['dex', 'int'], hp: 10, ac: 14, armor: 'Leather armor', speed: 30,
  weapons: [
    { id: 'shortsword', name: 'Shortsword', dice: [1, 6], type: 'piercing', ability: 'dex', melee: true, light: true, mastery: 'Vex' },
    { ...dagger, count: 4 },
    { id: 'shortbow', name: 'Shortbow', dice: [1, 6], type: 'piercing', ability: 'dex', melee: false, range: [80, 320], mastery: 'Vex' },
  ],
  spells: [], slots: 0,
  sneakAttack: true, alert: true, lucky: true, nimble: true,
  traits: [
    'Sneak Attack: +1d6 damage once a turn when attacking with Advantage',
    'Two light weapons: after attacking with one, attack with the other as a Bonus Action',
    'Luck: reroll a 1 on the d20',
    'Halfling Nimbleness: move through the space of a larger creature',
    'Alert: adds Proficiency Bonus to Initiative',
  ],
}

const CLERIC: Character = {
  id: 'cleric', name: 'Hilda Stonevow', species: 'Dwarf', className: 'Cleric', background: 'Acolyte',
  abilities: { str: 13, dex: 12, con: 14, int: 8, wis: 17, cha: 11 },
  saves: ['wis', 'cha'], hp: 11, ac: 16, armor: 'Chain shirt, shield', speed: 30,
  weapons: [{ id: 'mace', name: 'Mace', dice: [1, 6], type: 'bludgeoning', ability: 'str', melee: true }],
  spellAbility: 'wis', slots: 2, freeSpell: 'healing-word',
  spells: [
    { id: 'sacred-flame', name: 'Sacred Flame', level: 0, time: 'action', range: 60, kind: 'save', dice: [1, 8], type: 'radiant', save: 'dex' },
    {
      id: 'guiding-bolt', name: 'Guiding Bolt', level: 1, time: 'action', range: 120, kind: 'attack',
      dice: [4, 6], type: 'radiant', rider: 'edge', note: 'a hit gives the next attack Advantage',
    },
    { id: 'inflict-wounds', name: 'Inflict Wounds', level: 1, time: 'action', range: 5, kind: 'save', dice: [2, 10], type: 'necrotic', save: 'con', half: true },
    { id: 'cure-wounds', name: 'Cure Wounds', level: 1, time: 'action', range: 0, kind: 'heal', dice: [2, 8] },
    { id: 'healing-word', name: 'Healing Word', level: 1, time: 'bonus', range: 0, kind: 'heal', dice: [2, 4] },
    { id: 'shield-of-faith', name: 'Shield of Faith', level: 1, time: 'bonus', range: 0, kind: 'shieldOfFaith', note: '+2 AC, Concentration' },
  ],
  traits: [
    'Two level 1 spell slots, at most one spent per turn',
    'Magic Initiate: cast Healing Word once without a slot',
    'Dwarven Toughness: +1 HP per level',
  ],
}

const WIZARD: Character = {
  id: 'wizard', name: 'Sylvaris Fenn', species: 'Elf', className: 'Wizard', background: 'Sage',
  abilities: { str: 8, dex: 14, con: 14, int: 17, wis: 12, cha: 10 },
  saves: ['int', 'wis'], hp: 8, ac: 15, armor: 'Mage Armor', speed: 30,
  weapons: [
    dagger,
    { id: 'quarterstaff', name: 'Quarterstaff', dice: [1, 8], type: 'bludgeoning', ability: 'str', melee: true },
  ],
  spellAbility: 'int', slots: 2, freeSpell: 'magic-missile', shield: true,
  spells: [
    { id: 'fire-bolt', name: 'Fire Bolt', level: 0, time: 'action', range: 120, kind: 'attack', dice: [1, 10], type: 'fire' },
    {
      id: 'ray-of-frost', name: 'Ray of Frost', level: 0, time: 'action', range: 60, kind: 'attack',
      dice: [1, 8], type: 'cold', rider: 'slow', note: 'a hit slows by 10 ft',
    },
    {
      id: 'shocking-grasp', name: 'Shocking Grasp', level: 0, time: 'action', range: 5, kind: 'attack', melee: true,
      dice: [1, 8], type: 'lightning', rider: 'noReactions', note: 'a hit stops Opportunity Attacks',
    },
    { id: 'magic-missile', name: 'Magic Missile', level: 1, time: 'action', range: 120, kind: 'missiles', dice: [1, 4], type: 'force' },
    { id: 'burning-hands', name: 'Burning Hands', level: 1, time: 'action', range: 15, kind: 'save', dice: [3, 6], type: 'fire', save: 'dex', half: true },
    {
      id: 'thunderwave', name: 'Thunderwave', level: 1, time: 'action', range: 15, kind: 'save', dice: [2, 8],
      type: 'thunder', save: 'con', half: true, rider: 'push', note: 'a failed save pushes 10 ft',
    },
  ],
  traits: [
    'Two level 1 spell slots, at most one spent per turn',
    'Shield: a Reaction that spends a slot for +5 AC until the next turn',
    'Magic Initiate: cast Magic Missile once without a slot',
    'Mage Armor was cast before the fight; Arcane Recovery restored its slot',
  ],
}

export const CHARACTERS: Character[] = [FIGHTER, ROGUE, CLERIC, WIZARD]
