/**
 * The computer player. For its action it weighs every square it could act
 * from and every square it could end on: damage done now, against damage it
 * is likely to take next turn. Called again after each step until it ends
 * its turn, so it reacts to how the dice fell.
 */
import type { Actor } from '../../five-floors-down/src/engine/actor'
import type { Character } from '../../five-floors-down/src/engine/characters'
import { type Option, isBonus, isHarm } from '../../five-floors-down/src/engine/fight'
import { Duel, SQUARES } from './duel'

export type Decision = { kind: 'act'; option: Option } | { kind: 'move'; to: number } | { kind: 'end' }

/** How much a point of damage next turn counts against one now. */
const FUTURE = 0.5
/** Extra worth of a blow that could finish the fight. */
const FINISH = 4
/** Turns of Temporary Hit Points to expect from Heroism. */
const HEROISM = 1

/** Average harm of the off-hand attack that a Light weapon attack would open up. */
function followUp(duel: Duel, me: Actor, option: Option, distance: number, chance: number): number {
  if (option.kind !== 'weapon' || !option.weapon.light || option.offhand) return 0
  const foe = duel.foeOf(me)
  const saved = [me.lightAttack, foe.openings] as const
  me.lightAttack = { id: option.weapon.id, thrown: false }
  const best = (advantage: boolean) => {
    foe.openings = advantage ? [{ by: me.id, anyone: false, turns: 2 }] : []
    let most = 0
    for (const o of duel.optionsAt(me, distance)) {
      if (o.kind === 'weapon' && o.offhand) most = Math.max(most, duel.odds(me, o, distance)!.average)
    }
    return most
  }
  try {
    // The first attack uses up any Advantage; Vex gives it back on a hit.
    return option.weapon.mastery === 'Vex' ? chance * best(true) + (1 - chance) * best(false) : best(false)
  } finally {
    ;[me.lightAttack, foe.openings] = saved
  }
}

/** Worth of an option in hit points: harm to the enemy or healing. */
function worth(duel: Duel, me: Actor, option: Option, distance: number): number {
  const foe = duel.foeOf(me)
  if (option.kind === 'spell' && option.spell.id === 'heroism') return me.spellMod * HEROISM
  // Better than nothing for a slot, but not than a smite.
  if (option.kind === 'spell' && option.spell.kind === 'favor') return me.character.spells.some((s) => s.kind === 'smite') ? 0 : 3
  const p = duel.odds(me, option, distance)
  if (!p) return 0
  const heals = option.kind === 'secondWind' || option.kind === 'layOnHands' || (option.kind === 'spell' && option.spell.kind === 'heal')
  if (heals) return Math.min(p.average, me.character.hp - me.hp) * 0.9
  if (option.kind === 'spell' && option.spell.kind === 'tempHp') return p.average * 0.6
  let value = Math.min(p.average + followUp(duel, me, option, distance, p.chance), foe.hp + foe.tempHp)
  if (p.onMiss >= foe.hp + foe.tempHp) value += FINISH
  else if (p.onHit >= foe.hp + foe.tempHp) value += FINISH * p.chance
  if (option.kind === 'spell') {
    if (option.spell.rider === 'edge' || option.spell.rider === 'poison') value += p.chance
    // Between equals, keep the slot.
    if (option.spell.level > 0) value -= 0.5
  }
  if (option.kind === 'weapon' && option.weapon.mastery && ['Vex', 'Sap', 'Topple'].includes(option.weapon.mastery)) value += p.chance
  return value
}

/** The most damage a combatant could expect to do from this distance, as if its turn were fresh. */
function bestHarm(duel: Duel, me: Actor, distance: number): number {
  const saved = [me.actionUsed, me.bonusUsed, me.slotSpentThisTurn] as const
  me.actionUsed = me.bonusUsed = me.slotSpentThisTurn = false
  try {
    let best = 0
    for (const o of duel.optionsAt(me, distance)) {
      if (isBonus(o) || !isHarm(o)) continue
      const p = duel.odds(me, o, distance)
      if (p) best = Math.max(best, p.average + followUp(duel, me, o, distance, p.chance))
    }
    return best
  } finally {
    ;[me.actionUsed, me.bonusUsed, me.slotSpentThisTurn] = saved
  }
}

/** Harm by distance when the attacker may first walk up. */
function threatTable(duel: Duel, me: Actor): number[] {
  const still = Array.from({ length: SQUARES }, (_, gap) => (gap === 0 ? 0 : bestHarm(duel, me, gap * 5)))
  const steps = me.speed / 5
  return still.map((harm, gap) => {
    let best = harm
    for (let g = Math.max(1, gap - steps); g < gap; g++) best = Math.max(best, still[g])
    return best
  })
}

export function decide(duel: Duel): Decision {
  const me = duel.actor
  const foe = duel.foeOf(me)
  if (duel.over) return { kind: 'end' }
  const here = duel.choices

  // A Rage lasts as long as the fight does, so start with it.
  const rage = here.find((o) => o.kind === 'rage')
  if (rage) return { kind: 'act', option: rage }

  // Bonus actions come first where they can: healing, a rush, an off-hand attack.
  let bonus: Option | null = null
  let bonusWorth = 0
  for (const o of here) {
    if (!isBonus(o) || o.kind === 'adrenalineRush') continue
    let value = worth(duel, me, o, duel.distance)
    const p = duel.odds(me, o, duel.distance)
    // Don't waste healing on a scratch.
    if (p && !isHarm(o) && me.character.hp - me.hp < p.average * 0.8) value = 0
    // A slot spent on this can't pay for an attack this turn.
    if (o.kind === 'spell' && !me.hasFree(o.spell) && !me.actionUsed && me.character.spells.some((s) => s.level > 0 && s.time === 'action')) value = 0
    if (value > bonusWorth) {
      bonusWorth = value
      bonus = o
    }
  }
  if (!bonus && me.tempHp === 0) bonus = here.find((o) => o.kind === 'adrenalineRush') ?? null
  if (bonus) return { kind: 'act', option: bonus }

  const threat = threatTable(duel, foe)
  const promise = threatTable(duel, me)
  const strike = duel.parting(foe)
  const strikeCost = strike ? duel.odds(foe, strike, 5)!.average : 0
  // Dodging loses its appeal as the fight drags on, so two cautious combatants don't dodge forever.
  const dodgeFactor = Math.min(1, 0.6 + duel.round * 0.02)
  const wounded = 1 + (1 - me.hp / me.character.hp)
  const gapOf = (square: number) => Math.abs(square - foe.x)

  /** What ending the turn on this square is worth. */
  const standing = (square: number, dodging: boolean) =>
    FUTURE * (promise[gapOf(square)] - threat[gapOf(square)] * wounded * (dodging ? dodgeFactor : 1)) - gapOf(square) * 0.01

  const crosses = (from: number, to: number) => (from < foe.x) !== (to < foe.x)
  const leaving = (from: number, to: number, safe: boolean) =>
    !safe && !me.disengaged && (gapOf(from) === 1 || crosses(from, to)) && gapOf(to) > 1 ? strikeCost : 0

  const squares: number[] = []
  const passes = duel.canPass(me)
  for (let s = 0; s < SQUARES; s++) if (s !== foe.x && (passes || !crosses(me.x, s))) squares.push(s)
  const feet = (a: number, b: number) => duel.walkCost(me, a, b)

  let best: Decision = { kind: 'end' }
  let bestValue = -Infinity
  for (const from of squares) {
    const walked = feet(me.x, from)
    if (walked > me.movement) continue
    const approach = leaving(me.x, from, false)
    const options: (Option | null)[] = [null]
    if (from === me.x) options.push(...here.filter((o) => !isBonus(o)))
    else options.push(...duel.optionsAt(me, gapOf(from) * 5).filter((o) => !isBonus(o)))
    for (const option of options) {
      const gain = option ? worth(duel, me, option, gapOf(from) * 5) : 0
      const range = me.movement - walked + (option?.kind === 'dash' ? me.speed : 0)
      const safe = option?.kind === 'disengage'
      for (const to of squares) {
        if (feet(from, to) > range) continue
        const value = gain - approach - leaving(from, to, safe) + standing(to, me.dodging || option?.kind === 'dodge')
          // Don't pace about for nothing, and between equals act before moving.
          - (2 * walked + feet(from, to)) * 0.0001
        if (value <= bestValue) continue
        bestValue = value
        if (from !== me.x) best = { kind: 'move', to: from }
        else if (option) best = { kind: 'act', option }
        else best = to === me.x ? { kind: 'end' } : { kind: 'move', to }
      }
    }
  }
  return best
}

/** Carry out one decision for the current combatant. */
export function step(duel: Duel): void {
  const d = decide(duel)
  if (d.kind === 'act') duel.perform(d.option)
  else if (d.kind === 'move') duel.moveTo(d.to)
  else duel.endTurn()
}

export function fightOut(duel: Duel): void {
  while (!duel.over) step(duel)
}

/** Let the computer fight a matchup many times over. */
export function simulate(a: Character, b: Character, fights: number): { wins: [number, number]; draws: number; rounds: number } {
  const wins: [number, number] = [0, 0]
  let draws = 0
  let rounds = 0
  for (let i = 0; i < fights; i++) {
    const duel = new Duel(a, b)
    fightOut(duel)
    if (duel.winner) wins[duel.winner.id]++
    else draws++
    rounds += duel.round
  }
  return { wins, draws, rounds: rounds / fights }
}
