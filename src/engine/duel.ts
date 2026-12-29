/**
 * One-on-one combat on a lane of 5-foot squares. The rules of the fight are
 * Five Floors Down's; this is the arena, who is in it, and how a duel ends.
 */
import { Actor } from '../../five-floors-down/src/engine/actor'
import type { Character } from '../../five-floors-down/src/engine/characters'
import { Fight, type Option, type Preview } from '../../five-floors-down/src/engine/fight'
import { type Floor, HEIGHT, WIDTH, apart } from '../../five-floors-down/src/engine/grid'
import { random } from '../../five-floors-down/src/engine/rng'

export type Side = 0 | 1
export const other = (side: Side): Side => (side === 0 ? 1 : 0)

/** The arena is a lane 60 feet long. */
export const SQUARES = 13
export const START: readonly [number, number] = [3, 9]
/** A fight still going after this many rounds is a draw. */
export const MAX_ROUNDS = 100

/** The lane, along the top edge of a map that's otherwise solid. A combatant's square is their x. */
const LANE: Floor = {
  depth: 0, start: { x: 0, y: 0 }, items: [], seen: Array<boolean>(WIDTH * HEIGHT).fill(true),
  tiles: Array.from({ length: WIDTH * HEIGHT }, (_, i) => (i < SQUARES ? 'floor' : 'wall')),
}

export class Duel extends Fight {
  readonly combatants: [Actor, Actor]
  winner: Actor | null = null
  draw = false

  constructor(a: Character, b: Character) {
    super()
    this.floor = LANE
    // The rules tell the sides apart by who is a "hero": here, the first.
    this.combatants = [new Actor(0, a, true, { x: START[0], y: 0 }), new Actor(1, b, false, { x: START[1], y: 0 })]
    if (a.id === b.id) this.combatants[1].name += ' II'
    this.mode = 'combat'
    this.round = 1
    for (const c of this.combatants) {
      c.awake = true
      this.rollInitiative(c, c.character.athlete ? 1 : 0)
      this.log('info', `${c.name} rolls ${c.initiative} for Initiative`, undefined, c)
    }
    const [x, y] = this.combatants
    const lead = x.initiative - y.initiative || x.mod('dex') - y.mod('dex') || random() - 0.5
    this.order = lead >= 0 ? [0, 1] : [1, 0]
    this.startTurn()
  }

  // ---- what the rules need to know ----

  byId(id: number): Actor {
    return this.combatants[id]
  }

  protected get everyone(): Actor[] {
    return this.combatants
  }

  enemiesOf(a: Actor): Actor[] {
    return [this.foeOf(a)]
  }

  protected sideOf(a: Actor): Actor[] {
    return [a]
  }

  protected down(foe: Actor, me: Actor): void {
    this.stopConcentrating(foe)
    this.winner = me
    this.mode = 'won'
    this.log('down', `${foe.name} falls. ${me.name} wins!`, undefined, foe)
  }

  protected override next(): void {
    if (this.turn === 1 && this.round === MAX_ROUNDS) {
      this.draw = true
      this.mode = 'dead'
    } else super.next()
  }

  // ---- for the screens and the computer player ----

  foeOf(a: Actor): Actor {
    return this.combatants[a === this.combatants[0] ? 1 : 0]
  }

  /** Whose turn it is. */
  get current(): Side {
    return this.order[this.turn] as Side
  }

  /** Feet between them. */
  get distance(): number {
    return apart(...this.combatants) * 5
  }

  /** What the current combatant could do now. */
  get choices(): Option[] {
    return this.options(this.foeOf(this.actor))
  }

  override perform(o: Option): void {
    super.perform(o, this.foeOf(this.actor))
  }

  /** Imagine a combatant some feet from the enemy, even if there's no such square in the arena. */
  private from<T>(me: Actor, feet: number, look: (foe: Actor) => T): T {
    const { x } = me
    const foe = this.foeOf(me)
    me.x = foe.x + feet / 5
    try {
      return look(foe)
    } finally {
      me.x = x
    }
  }

  /** Everything a combatant could do from some feet away. */
  optionsAt(me: Actor, feet: number): Option[] {
    return this.over ? [] : this.from(me, feet, (foe) => this.allOptions(me, foe, me))
  }

  /** The odds and average result of an option from some feet away, or null if it does no harm or healing. */
  odds(me: Actor, o: Option, feet: number): Preview | null {
    return this.from(me, feet, (foe) => this.preview(o, foe, me))
  }

  /** The Opportunity Attack a combatant would make, if any. */
  parting(me: Actor): Option | null {
    return this.from(me, 5, (foe) => (this.wouldStrike(me) ? this.bestMelee(me, foe) : null))
  }

  /** A caster waiting to cast Shield saves the Reaction for that. */
  private wouldStrike(me: Actor): boolean {
    return me.canReact && !me.canShield
  }

  /** Whether a combatant can move through the enemy's space. */
  canPass(me: Actor): boolean {
    return this.passing(me, this.foeOf(me)).pass
  }

  /** Feet of movement to walk between two squares. The enemy's space is Difficult Terrain. */
  walkCost(me: Actor, from: number, to: number): number {
    const foe = this.foeOf(me).x
    return (Math.abs(to - from) + ((from < foe) !== (to < foe) ? 1 : 0)) * 5
  }

  /** Squares the current combatant can move to, by square, with the feet it takes and whether the enemy would strike. */
  get squares(): Map<number, { feet: number; risky: boolean }> {
    const strikes = this.wouldStrike(this.foeOf(this.actor))
    return new Map([...this.moves].map(([i, m]) => [i, { feet: m.feet, risky: m.risky && strikes }] as const).sort(([a], [b]) => a - b))
  }

  moveTo(square: number): void {
    this.move({ x: square, y: 0 })
  }
}

