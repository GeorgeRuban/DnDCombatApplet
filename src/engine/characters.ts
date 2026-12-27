/**
 * What the combat engine needs to know about a character. build.ts works this
 * out from the choices made in creating one.
 */
import type { Dice } from './dice'

export type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha'
export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha']

/** Weapon Mastery properties that matter one on one: all but Cleave, which needs a second enemy. */
export type Mastery = 'Graze' | 'Nick' | 'Push' | 'Sap' | 'Slow' | 'Topple' | 'Vex'

/** A weapon as one character wields it. */
export interface Weapon {
  id: string
  name: string
  dice: Dice
  /** Dice when thrown, if different: a Versatile weapon is thrown with one hand. */
  thrownDice?: Dice
  type: string
  ability: Ability
  melee: boolean
  /** Normal and long range in feet, if it can be thrown or shot. */
  range?: readonly [number, number]
  light?: boolean
  /** Thrown rather than shot, so each one is used up. */
  thrown?: boolean
  finesse?: boolean
  mastery?: Mastery
  /** How many are carried, if more than one matters. */
  count?: number
  /** Added to attack rolls (Archery). */
  bonus?: number
  /** Lower damage dice count as this (Great Weapon Fighting). */
  minDie?: number
  /** Too heavy for the wielder: Disadvantage. */
  clumsy?: boolean
  /** Attacking with it is a casting of True Strike, not the Attack action. */
  trueStrike?: boolean
  /** The weapon this is another way of using, whose supply it shares. */
  stock?: string
}

export interface Spell {
  id: string
  name: string
  level: 0 | 1
  time: 'action' | 'bonus'
  /** Reach of the effect in feet; 0 for spells on the caster. */
  range: number
  kind: 'attack' | 'save' | 'missiles' | 'heal' | 'tempHp' | 'concentration'
  /** For attack spells: made in melee, so no trouble shooting at close quarters. */
  melee?: boolean
  dice?: Dice
  type?: string
  save?: Ability
  /** Half damage on a successful save. */
  half?: boolean
  rider?: 'edge' | 'slow' | 'noReactions' | 'push' | 'poison' | 'noHealing'
  note?: string
  /** Sets the save DC, if not the character's spellcasting ability. */
  ability?: Ability
  /** For things that aren't spells but work like them: uses per fight. */
  uses?: number
}

export type Giant = 'cloud' | 'fire' | 'frost' | 'hill' | 'stone' | 'storm'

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
  small: boolean
  weapons: Weapon[]
  spells: Spell[]
  spellAbility?: Ability
  slots: number
  /** Spells that Magic Initiate lets them cast once each without a slot. */
  freeSpells: string[]
  /** Damage types they have Resistance to. */
  resist: string[]
  /** Can cast Shield as a Reaction. */
  shield?: boolean
  /** Carries a shield, so has no hand for a second weapon. */
  offHandFull?: boolean
  secondWind?: number
  adrenalineRush?: number
  giant?: Giant
  relentless?: boolean
  savageAttacker?: boolean
  sneakAttack?: boolean
  /** Adds the ability modifier to off-hand damage. */
  twoWeaponStyle?: boolean
  /** Starts with Heroic Inspiration. */
  inspired?: boolean
  alert?: boolean
  lucky?: boolean
  /** Can move through the space of a larger enemy. */
  nimble?: boolean
  /** What sets the character apart, for the sheet. */
  traits: string[]
}

export const PROFICIENCY = 2

export const modifier = (score: number): number => Math.floor((score - 10) / 2)
