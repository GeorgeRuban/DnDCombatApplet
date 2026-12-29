/**
 * One-on-one combat by the 2024 rules (SRD 5.2.1), on a lane of 5-foot squares.
 * The engine offers the current combatant's legal options and carries out the
 * chosen one; who chooses (a player or ai.ts) is not its business.
 */
import { type Character, type Giant, type Spell, type Weapon, PROFICIENCY, type Ability, modifier } from '../../five-floors-down/src/engine/characters'
import {
  type D20, type Dice, type Edge, averageBestOfTwo, averageOf, critChance, diceText, die, hitChance, roll, rollD20,
  saveFailChance, signed,
} from '../../five-floors-down/src/engine/dice'
import { random } from '../../five-floors-down/src/engine/rng'
import { RESISTANCE } from '../../five-floors-down/src/engine/spells'

export type Side = 0 | 1
export const other = (side: Side): Side => (side === 0 ? 1 : 0)

/** The arena is a lane 60 feet long. */
export const SQUARES = 13
const START: readonly [number, number] = [3, 9]
/** Feet a cloud giant's descendant can teleport. */
const JAUNT = 30
/** A fight still going after this many rounds is a draw. */
export const MAX_ROUNDS = 100

export type Option =
  /** `nick`: an off-hand attack that is part of the Attack action. */
  | { kind: 'weapon'; weapon: Weapon; thrown: boolean; offhand: boolean; nick?: boolean }
  | { kind: 'spell'; spell: Spell }
  | { kind: 'dash' | 'disengage' | 'dodge' | 'secondWind' | 'adrenalineRush' | 'jaunt' }

export const isBonus = (o: Option): boolean =>
  o.kind === 'weapon' ? o.offhand && !o.nick
    : o.kind === 'spell' ? o.spell.time === 'bonus'
      : o.kind === 'secondWind' || o.kind === 'adrenalineRush' || o.kind === 'jaunt'

/** Whether an option is an attempt to hurt the enemy. */
export const isHarm = (o: Option): boolean =>
  o.kind === 'weapon' || (o.kind === 'spell' && ['attack', 'save', 'missiles'].includes(o.spell.kind))

export type EventKind = 'info' | 'hit' | 'crit' | 'miss' | 'heal' | 'move' | 'down'

export interface CombatEvent {
  id: number
  round: number
  side: Side
  kind: EventKind
  text: string
  /** Where a floating number should appear, and what it says. */
  pop?: { side: Side; text: string }
}

/** What to expect of an option: the chance it works and its average result. */
export interface Preview {
  chance: number
  /** Average damage or healing, counting misses. */
  average: number
  /** Average damage when it hits. */
  onHit: number
  /** Average damage when it misses: Graze, or half on a save. */
  onMiss: number
  dice: string
  edge: Edge
  /** The target has Resistance to it. */
  resisted?: boolean
}

interface Damage {
  amount: number
  type: string
}

/** A character in a fight. */
export class Combatant {
  readonly character: Character
  readonly side: Side
  name: string
  hp: number
  tempHp = 0
  square: number
  initiative = 0
  slots: number
  /** Magic Initiate spells not yet cast for free. */
  freeSpells: Set<string>
  /** Uses left of things with their own limit, by pool. */
  uses: Map<string, number>
  inspired: boolean
  relentlessLeft: boolean
  /** Remaining throwing weapons, by weapon id. */
  carried = new Map<string, number>()

  actionUsed = false
  bonusUsed = false
  reactionUsed = false
  slotSpentThisTurn = false
  moved = 0
  dashes = 0
  disengaged = false
  dodging = false
  sneakUsed = false
  savageUsed = false
  /** The Resistance cantrip has helped this turn. */
  resisted = false
  /** The Light weapon attacked with this turn, which allows an off-hand attack. */
  lightAttack: { id: string; thrown: boolean } | null = null

  /** Turns' ends left in which the next attack has Advantage (Vex, Guiding Bolt). */
  advantageTurns = 0
  sapped = false
  /** What has slowed it; each takes 10 feet off its Speed. */
  slows = new Set<string>()
  prone = false
  /** Turns' ends (the enemy's) until these wear off. */
  poisonedTurns = 0
  noHealingTurns = 0
  /** Has called on Cloud's Jaunt, and not yet teleported. */
  jaunting = false
  noReactions = false
  shieldUp = false
  /** The spell being concentrated on, by id. */
  concentration: string | null = null
  /** Whether to cast Shield whenever it would stop a hit. */
  autoShield = true

  constructor(character: Character, side: Side) {
    this.character = character
    this.side = side
    this.name = character.name
    this.hp = character.hp
    this.square = START[side]
    this.slots = character.slots[0]
    this.uses = new Map(Object.entries(character.pools))
    this.freeSpells = new Set(character.freeSpells)
    this.inspired = character.inspired ?? false
    this.relentlessLeft = character.relentless ?? false
    for (const w of character.weapons) if (w.count) this.carried.set(w.id, w.count)
  }

  mod(ability: Ability): number {
    return modifier(this.character.abilities[ability])
  }

  saveBonus(ability: Ability): number {
    return this.mod(ability) + (this.character.saves.includes(ability) ? PROFICIENCY : 0)
  }

  get lucky(): boolean {
    return this.character.lucky ?? false
  }

  get ac(): number {
    return this.character.ac + (this.shieldUp ? 5 : 0) + (this.concentration === 'shield-of-faith' ? 2 : 0)
  }

  get speed(): number {
    return Math.max(0, this.character.speed - 10 * this.slows.size)
  }

  /** Feet of movement left this turn. */
  get movement(): number {
    return this.prone ? 0 : this.walkLeft
  }

  private get walkLeft(): number {
    return Math.max(0, this.speed * (1 + this.dashes) - this.moved)
  }

  get blessed(): boolean {
    return this.concentration === 'bless'
  }

  /** Get up, if there's movement for it: half the fighter's Speed. */
  standUp(): number | null {
    const cost = Math.floor(this.speed / 2)
    if (!this.prone || cost === 0 || cost > this.walkLeft) return null
    this.prone = false
    this.moved += cost
    return cost
  }

  get spellMod(): number {
    return this.character.spellAbility ? this.mod(this.character.spellAbility) : 0
  }

  dcOf(spell: Spell): number {
    return 8 + PROFICIENCY + (spell.ability ? this.mod(spell.ability) : this.spellMod)
  }

  canPayFor(spell: Spell): boolean {
    if (spell.pool) return this.left(spell.pool) > 0
    return spell.level === 0 || this.hasFree(spell) || (this.slots > 0 && !this.slotSpentThisTurn)
  }

  hasFree(spell: Spell): boolean {
    return this.freeSpells.has(spell.id)
  }

  get canShield(): boolean {
    const paid = this.freeSpells.has('shield') || (this.slots > 0 && !this.slotSpentThisTurn)
    return !!this.character.shield && this.autoShield && !this.shieldUp && !this.reactionUsed && paid
  }

  /** Whether it can make an Opportunity Attack. */
  get canReact(): boolean {
    return this.hp > 0 && !this.reactionUsed && !this.noReactions
  }

  /** Whether it can use this giant's boon now. */
  hasBoon(giant: Giant): boolean {
    return this.hp > 0 && this.character.giant === giant && this.left('giant') > 0
  }

  /** Uses left in a pool. */
  left(pool: string): number {
    return this.uses.get(pool) ?? 0
  }

  spend(pool: string): void {
    this.uses.set(pool, this.left(pool) - 1)
  }

  /** How many of a weapon are to hand. */
  held(weapon: Weapon): number {
    return this.carried.get(weapon.stock ?? weapon.id) ?? 1
  }
}

interface AttackRoll {
  name: string
  bonus: number
  ranged: boolean
  edge: Edge
}

export class Combat {
  readonly combatants: [Combatant, Combatant]
  current: Side = 0
  round = 1
  winner: Combatant | null = null
  draw = false
  events: CombatEvent[] = []
  private nextId = 1
  /** Who won Initiative; a round starts with their turn. */
  private firstSide: Side = 0

  constructor(a: Character, b: Character) {
    this.combatants = [new Combatant(a, 0), new Combatant(b, 1)]
    if (a.id === b.id) this.combatants[1].name += ' II'
    for (const f of this.combatants) {
      const bonus = f.mod('dex') + (f.character.alert ? PROFICIENCY : 0)
      const d20 = rollD20(0, f.lucky)
      f.initiative = d20.value + bonus
      this.log(f, 'info', `${f.name} rolls ${f.initiative} for Initiative`)
    }
    const [x, y] = this.combatants
    const lead = x.initiative - y.initiative || x.mod('dex') - y.mod('dex') || random() - 0.5
    this.current = this.firstSide = lead >= 0 ? 0 : 1
    this.startTurn()
  }

  get actor(): Combatant {
    return this.combatants[this.current]
  }

  get over(): boolean {
    return this.winner !== null || this.draw
  }

  foeOf(f: Combatant): Combatant {
    return this.combatants[other(f.side)]
  }

  get distance(): number {
    return Math.abs(this.combatants[0].square - this.combatants[1].square) * 5
  }

  // ---- what a combatant may do ----

  /** Everything the combatant could do with an action or bonus action at this distance. */
  optionsAt(me: Combatant, distance: number): Option[] {
    const out: Option[] = []
    if (this.over) return out
    const c = me.character
    if (!me.actionUsed) {
      for (const weapon of c.weapons) out.push(...this.weaponUses(me, weapon, distance, false))
      for (const spell of c.spells) {
        if (spell.time === 'action' && this.castable(me, spell, distance)) out.push({ kind: 'spell', spell })
      }
      out.push({ kind: 'dash' }, { kind: 'disengage' }, { kind: 'dodge' })
    }
    if (me.lightAttack && !c.offHandFull) {
      for (const weapon of c.weapons) {
        const nick = weapon.mastery === 'Nick'
        if (!weapon.light || (me.bonusUsed && !nick)) continue
        // A second dagger will do, but not the same one again.
        const held = me.held(weapon) + (me.lightAttack.thrown ? 1 : 0)
        if (weapon.id === me.lightAttack.id && held < 2) continue
        for (const use of this.weaponUses(me, weapon, distance, true)) out.push(nick ? { ...use, nick } : use)
      }
    }
    if (!me.bonusUsed) {
      for (const spell of c.spells) {
        if (spell.time === 'bonus' && this.castable(me, spell, distance)) out.push({ kind: 'spell', spell })
      }
      if (me.left('secondWind') > 0 && me.hp < c.hp && me.noHealingTurns === 0) out.push({ kind: 'secondWind' })
      if (me.left('rush') > 0) out.push({ kind: 'adrenalineRush' })
      if (me.hasBoon('cloud')) out.push({ kind: 'jaunt' })
    }
    return out
  }

  get options(): Option[] {
    return this.optionsAt(this.actor, this.distance)
  }

  private weaponUses(me: Combatant, weapon: Weapon, distance: number, offhand: boolean): (Option & { kind: 'weapon' })[] {
    if (me.held(weapon) < 1) return []
    if (weapon.melee && distance <= 5) return [{ kind: 'weapon', weapon, thrown: false, offhand }]
    if (weapon.range && distance <= weapon.range[1]) {
      return [{ kind: 'weapon', weapon, thrown: !!weapon.thrown, offhand }]
    }
    return []
  }

  private castable(me: Combatant, spell: Spell, distance: number): boolean {
    if (!me.canPayFor(spell)) return false
    if (spell.kind === 'spare') return false // there's nobody to save
    if (spell.id.startsWith(RESISTANCE) && !doesDamage(this.foeOf(me).character, spell.type!)) return false
    if (spell.kind === 'heal') return me.hp < me.character.hp && me.noHealingTurns === 0
    if (spell.kind === 'tempHp') return me.tempHp === 0
    if (spell.kind === 'concentration') return me.concentration !== spell.id
    return distance <= spell.range
  }

  /** Whether a combatant can move through the enemy's space: Halfling Nimbleness needs a larger enemy. */
  canPass(me: Combatant): boolean {
    return !!me.character.nimble && this.foeOf(me).character.size > me.character.size
  }

  /** Feet of movement to walk between two squares. The enemy's space is Difficult Terrain. */
  walkCost(me: Combatant, from: number, to: number): number {
    const foe = this.foeOf(me).square
    return (Math.abs(to - from) + ((from < foe) !== (to < foe) ? 1 : 0)) * 5
  }

  /** Squares the current combatant can move to. */
  get moves(): number[] {
    if (this.over) return []
    const me = this.actor
    const foe = this.foeOf(me)
    const out: number[] = []
    for (let s = 0; s < SQUARES; s++) {
      if (s === me.square || s === foe.square) continue
      if (me.jaunting) {
        if (Math.abs(s - me.square) * 5 <= JAUNT) out.push(s)
        continue
      }
      if (this.walkCost(me, me.square, s) > me.movement) continue
      if ((s < foe.square) !== (me.square < foe.square) && !this.canPass(me)) continue
      out.push(s)
    }
    return out
  }

  /** Whether moving there would let the enemy strike as the combatant leaves. */
  provokes(to: number): boolean {
    const me = this.actor
    const foe = this.foeOf(me)
    const inReach = this.distance <= 5 || (to < foe.square) !== (me.square < foe.square)
    return !me.disengaged && !me.jaunting && foe.canReact && inReach && Math.abs(to - foe.square) > 1
  }

  // ---- odds ----

  private edgeFor(me: Combatant, foe: Combatant, ranged: boolean, distance: number, normalRange = Infinity, clumsy = false): Edge {
    const good = me.advantageTurns > 0 || (foe.prone && distance <= 5)
    const bad = foe.dodging || me.sapped || me.prone || me.poisonedTurns > 0 || clumsy || (foe.prone && distance > 5) || (ranged && (distance <= 5 || distance > normalRange))
    return good === bad ? 0 : good ? 1 : -1
  }

  private weaponRoll(me: Combatant, foe: Combatant, o: Option & { kind: 'weapon' }, distance: number): AttackRoll {
    const ranged = o.thrown || !o.weapon.melee
    return {
      name: o.weapon.name,
      bonus: me.mod(o.weapon.ability) + PROFICIENCY + (o.weapon.bonus ?? 0),
      ranged,
      edge: this.edgeFor(me, foe, ranged, distance, o.weapon.range?.[0], o.weapon.clumsy),
    }
  }

  private spellRoll(me: Combatant, foe: Combatant, spell: Spell, distance: number): AttackRoll {
    return {
      name: spell.name,
      bonus: me.spellMod + PROFICIENCY,
      ranged: !spell.melee,
      edge: this.edgeFor(me, foe, !spell.melee, distance),
    }
  }

  /** The odds and average result of an option, or null if it does no harm or healing. */
  preview(me: Combatant, o: Option, distance: number): Preview | null {
    const foe = this.foeOf(me)
    const sure = (average: number, dice: string): Preview => ({ chance: 1, average, onHit: average, onMiss: average, dice, edge: 0 })
    if (o.kind === 'secondWind') return sure(6.5, '1d10+1')
    if (o.kind === 'weapon') {
      const r = this.weaponRoll(me, foe, o, distance)
      const mod = this.damageMod(me, o)
      const chance = this.chanceToHit(me, foe, r)
      const crit = critChance(r.edge, me.lucky)
      const savage = me.character.savageAttacker && !me.savageUsed
      const sneak = this.sneaks(me, o.weapon, r.edge)
      const thrown = diceOf(o)
      const weaponDice = savage ? averageBestOfTwo(thrown, o.weapon.minDie) : averageOf(thrown, o.weapon.minDie)
      const dice = weaponDice + (sneak ? 3.5 : 0)
      const graze = o.weapon.mastery === 'Graze' ? Math.max(0, me.mod(o.weapon.ability)) : 0
      const soak = resists(foe, o.weapon.type) ? 0.5 : 1
      const boon = this.averageBoon(me, foe)
      return {
        chance, average: soak * (chance * (dice + mod) + crit * dice + (1 - chance) * graze) + chance * boon,
        onHit: soak * (dice + mod) + boon, onMiss: soak * graze,
        dice: diceText(thrown, mod) + (sneak ? ' + 1d6' : ''), edge: r.edge, resisted: soak < 1,
      }
    }
    if (o.kind !== 'spell' || !o.spell.dice) return null
    const { spell } = o
    const soak = resists(foe, spell.type) ? 0.5 : 1
    const average = averageOf(spell.dice!) * soak
    const resisted = soak < 1
    if (spell.kind === 'tempHp') return sure(average + 4, diceText(spell.dice!, 4))
    if (spell.kind === 'heal') return sure(average + me.spellMod, diceText(spell.dice!, me.spellMod))
    if (spell.kind === 'missiles') return sure(foe.shieldUp ? 0 : 7.5 + 3, '3 × 1d4+1')
    if (spell.kind === 'save') {
      const edge = this.saveEdge(foe, spell.save!)
      const chance = withBless(foe, (extra) => saveFailChance(foe.saveBonus(spell.save!) + extra, me.dcOf(spell), edge, foe.lucky))
      return {
        chance, average: average * (chance + (spell.half ? (1 - chance) / 2 : 0)), onHit: average, onMiss: spell.half ? average / 2 : 0,
        dice: diceText(spell.dice!), edge: 0, resisted,
      }
    }
    const r = this.spellRoll(me, foe, spell, distance)
    const chance = this.chanceToHit(me, foe, r)
    const boon = this.averageBoon(me, foe)
    return {
      chance, average: average * (chance + critChance(r.edge, me.lucky)) + chance * boon, onHit: average + boon, onMiss: 0,
      dice: diceText(spell.dice!), edge: r.edge, resisted,
    }
  }

  private chanceToHit(me: Combatant, foe: Combatant, r: AttackRoll): number {
    return withBless(me, (extra) => hitChance(r.bonus + extra, foe.ac, r.edge, me.lucky))
  }

  /** What a fire or frost giant's boon adds to a hit, on average. */
  private averageBoon(me: Combatant, foe: Combatant): number {
    if (me.hasBoon('fire')) return resists(foe, 'fire') ? 2.75 : 5.5
    if (me.hasBoon('frost')) return resists(foe, 'cold') ? 1.75 : 3.5
    return 0
  }

  /** The ability modifier to damage, which an off-hand attack leaves out unless it's a penalty. */
  private damageMod(me: Combatant, o: Option & { kind: 'weapon' }): number {
    const mod = me.mod(o.weapon.ability)
    return o.offhand && !me.character.twoWeaponStyle ? Math.min(0, mod) : mod
  }

  private sneaks(me: Combatant, weapon: Weapon, edge: Edge): boolean {
    return !!me.character.sneakAttack && !me.sneakUsed && edge > 0 && (!!weapon.finesse || !weapon.melee)
  }

  private saveEdge(f: Combatant, ability: Ability): Edge {
    return ability === 'dex' && f.dodging ? 1 : 0
  }

  /** The melee weapon a combatant would use for an Opportunity Attack. */
  bestMelee(me: Combatant): (Option & { kind: 'weapon' }) | null {
    let best: (Option & { kind: 'weapon' }) | null = null
    let most = -Infinity
    for (const weapon of me.character.weapons) {
      if (!weapon.melee || weapon.trueStrike || me.held(weapon) < 1) continue
      const o = { kind: 'weapon' as const, weapon, thrown: false, offhand: false }
      const { average } = this.preview(me, o, 5)!
      if (average > most) {
        most = average
        best = o
      }
    }
    return best
  }

  // ---- carrying it out ----

  private log(f: Combatant, kind: EventKind, text: string, pop?: CombatEvent['pop']): void {
    this.events.push({ id: this.nextId++, round: this.round, side: f.side, kind, text, pop })
  }

  /** Move the current combatant, provoking an Opportunity Attack if it leaves reach. */
  move(to: number): void {
    if (!this.moves.includes(to)) throw new Error(`Can't move to square ${to}`)
    const me = this.actor
    const foe = this.foeOf(me)
    if (me.jaunting) {
      me.jaunting = false
      this.log(me, 'move', `${me.name} teleports ${Math.abs(to - me.square) * 5} ft`)
      me.square = to
      return
    }
    if (this.provokes(to)) {
      const strike = this.bestMelee(foe)
      if (strike) {
        // The strike comes just before leaving reach, which for someone slipping past is on the far side.
        const brink = foe.square + Math.sign(to - foe.square)
        if (brink !== me.square) this.walk(me, brink)
        foe.reactionUsed = true
        this.log(foe, 'info', `${foe.name} makes an Opportunity Attack`)
        this.weaponAttack(foe, me, strike)
        // The strike may end the fight, slow the runner or knock it over.
        this.getUp(me)
        if (this.over || !this.moves.includes(to)) return
      }
    }
    this.walk(me, to)
  }

  private getUp(f: Combatant): void {
    const cost = f.standUp()
    if (cost !== null) this.log(f, 'info', `${f.name} stands up, using ${cost} ft of movement`)
  }

  private walk(me: Combatant, to: number): void {
    const past = (to < this.foeOf(me).square) !== (me.square < this.foeOf(me).square)
    const feet = Math.abs(to - me.square) * 5
    me.moved += this.walkCost(me, me.square, to)
    me.square = to
    this.log(me, 'move', `${me.name} moves ${feet} ft${past ? `, slipping past ${this.foeOf(me).name}` : ''}`)
  }

  perform(o: Option): void {
    const legal = this.options.some((x) => sameOption(x, o))
    if (!legal) throw new Error(`Not possible now: ${optionName(o)}`)
    const me = this.actor
    const foe = this.foeOf(me)
    if (isBonus(o)) me.bonusUsed = true
    else me.actionUsed = true
    switch (o.kind) {
      case 'weapon':
        me.lightAttack = o.weapon.light && !o.offhand ? { id: o.weapon.id, thrown: o.thrown } : null
        this.weaponAttack(me, foe, o)
        break
      case 'spell':
        this.cast(me, foe, o.spell)
        break
      case 'dash':
        me.dashes++
        this.log(me, 'info', `${me.name} takes the Dash action`)
        this.getUp(me)
        break
      case 'disengage':
        me.disengaged = true
        this.log(me, 'info', `${me.name} takes the Disengage action`)
        break
      case 'dodge':
        me.dodging = true
        this.log(me, 'info', `${me.name} takes the Dodge action`)
        break
      case 'secondWind':
        me.spend('secondWind')
        this.heal(me, roll([1, 10]) + 1, 'Second Wind')
        break
      case 'adrenalineRush':
        me.spend('rush')
        me.dashes++
        me.tempHp = Math.max(me.tempHp, PROFICIENCY)
        this.log(me, 'info', `${me.name} uses Adrenaline Rush: Dash and ${PROFICIENCY} Temporary HP`)
        this.getUp(me)
        break
      case 'jaunt':
        me.spend('giant')
        me.jaunting = true
        this.log(me, 'info', `${me.name} calls on Cloud’s Jaunt`)
        break
    }
  }

  endTurn(): void {
    if (this.over) return
    const me = this.actor
    const foe = this.foeOf(me)
    me.advantageTurns = Math.max(0, me.advantageTurns - 1)
    foe.poisonedTurns = Math.max(0, foe.poisonedTurns - 1)
    foe.noHealingTurns = Math.max(0, foe.noHealingTurns - 1)
    me.jaunting = false
    const first = this.firstSide
    this.current = other(this.current)
    if (this.current === first) this.round++
    if (this.round > MAX_ROUNDS) {
      this.round = MAX_ROUNDS
      this.draw = true
      return
    }
    this.startTurn()
  }

  private startTurn(): void {
    const me = this.actor
    const foe = this.foeOf(me)
    me.actionUsed = me.bonusUsed = me.reactionUsed = me.disengaged = me.dodging = false
    me.noReactions = me.shieldUp = false
    me.moved = me.dashes = 0
    me.lightAttack = null
    // What this combatant did to the enemy lasts until the start of this turn.
    foe.sapped = false
    foe.slows.clear()
    // These are limits per turn, anyone's turn.
    for (const f of this.combatants) f.sneakUsed = f.savageUsed = f.resisted = f.slotSpentThisTurn = false
    this.getUp(me)
  }

  private weaponAttack(me: Combatant, foe: Combatant, o: Option & { kind: 'weapon' }): void {
    const { weapon } = o
    const r = this.weaponRoll(me, foe, o, this.distance)
    const mod = me.mod(weapon.ability)
    const sneak = this.sneaks(me, weapon, r.edge)
    if (o.thrown) me.carried.set(weapon.stock ?? weapon.id, me.held(weapon) - 1)
    const result = this.attackRoll(me, foe, r)
    if (!result.hit) {
      this.log(me, 'miss', `${me.name} misses ${foe.name} with ${weapon.name} (${result.text})`, { side: foe.side, text: 'Miss' })
      if (weapon.mastery === 'Graze' && mod > 0) this.damage(me, foe, [{ amount: mod, type: weapon.type }], `${weapon.name} grazes`)
      return
    }
    const [count, sides] = diceOf(o)
    const dice: Dice = [count * (result.crit ? 2 : 1), sides]
    let amount = roll(dice, weapon.minDie)
    if (me.character.savageAttacker && !me.savageUsed) {
      me.savageUsed = true
      amount = Math.max(amount, roll(dice, weapon.minDie))
    }
    amount += this.damageMod(me, o)
    if (sneak) {
      me.sneakUsed = true
      amount += roll([result.crit ? 2 : 1, 6])
    }
    amount = Math.max(0, amount)
    const how = `${me.name} ${result.crit ? 'critically hits' : 'hits'} ${foe.name} with ${weapon.name}${sneak ? ' and Sneak Attack' : ''} (${result.text})`
    const hurt = this.strike(me, foe, { amount, type: weapon.type }, how, result.crit)
    if (this.over) return
    if (weapon.mastery === 'Sap') foe.sapped = true
    if (weapon.mastery === 'Slow' && hurt) foe.slows.add('mastery')
    if (weapon.mastery === 'Vex' && hurt) this.giveAdvantage(me)
    if (weapon.mastery === 'Push') this.push(me, foe, 2)
    if (weapon.mastery === 'Topple' && !foe.prone) {
      const dc = 8 + mod + PROFICIENCY
      const save = this.savingThrow(foe, 'con')
      if (save.total < dc) this.knockDown(me, foe, ` (${save.text} vs DC ${dc})`)
    }
  }

  /** Damage from an attack roll that hit, with any giant's boon. Returns whether it hurt. */
  private strike(me: Combatant, foe: Combatant, damage: Damage, how: string, crit: boolean): boolean {
    const parts = [damage]
    let boon = ''
    if (damage.amount > 0 && (me.hasBoon('fire') || me.hasBoon('frost'))) {
      const fire = me.character.giant === 'fire'
      me.spend('giant')
      parts.push(fire ? { amount: roll([1, 10]), type: 'fire' } : { amount: roll([1, 6]), type: 'cold' })
      boon = fire ? ' and Fire’s Burn' : ' and Frost’s Chill'
      if (!fire) foe.slows.add('frost')
    }
    const hurt = this.damage(me, foe, parts, how + boon, crit)
    if (hurt && !this.over && !foe.prone && me.hasBoon('hill')) {
      me.spend('giant')
      this.knockDown(me, foe, ' with Hill’s Tumble')
    }
    return hurt
  }

  private knockDown(me: Combatant, foe: Combatant, how: string): void {
    foe.prone = true
    this.log(me, 'info', `${me.name} knocks ${foe.name} Prone${how}`, { side: foe.side, text: 'Prone' })
  }

  private savingThrow(f: Combatant, ability: Ability): { total: number; text: string } {
    const d20 = rollD20(this.saveEdge(f, ability), f.lucky)
    const bless = f.blessed ? die(4) : 0
    const total = d20.value + f.saveBonus(ability) + bless
    return { total, text: `${ability.toUpperCase()} save ${d20Text(d20)}${signed(f.saveBonus(ability))}${blessText(bless)} = ${total}` }
  }

  /** Advantage on the next attack, until the end of the combatant's next turn. */
  private giveAdvantage(me: Combatant): void {
    me.advantageTurns = me === this.actor ? 2 : 1
  }

  private attackRoll(me: Combatant, foe: Combatant, r: AttackRoll): { hit: boolean; crit: boolean; text: string } {
    let d20 = rollD20(r.edge, me.lucky)
    // Whatever was riding on the next attack roll is used up.
    me.advantageTurns = 0
    me.sapped = false
    const bless = me.blessed ? die(4) : 0
    const hits = () => d20.value === 20 || (d20.value > 1 && d20.value + r.bonus + bless >= foe.ac)
    let inspired = ''
    if (!hits() && me.inspired) {
      me.inspired = false
      d20 = rerollOne(d20)
      inspired = 'Heroic Inspiration: '
    }
    const total = d20.value + r.bonus + bless
    const crit = d20.value === 20
    let hit = hits()
    if (hit && !crit && total < foe.ac + 5 && foe.canShield) {
      this.castShield(foe)
      hit = false
    }
    return { hit, crit, text: `${inspired}${d20Text(d20)}${signed(r.bonus)}${blessText(bless)} = ${total} vs AC ${foe.ac}` }
  }

  private castShield(f: Combatant): void {
    f.reactionUsed = true
    if (!f.freeSpells.delete('shield')) {
      f.slotSpentThisTurn = true
      f.slots--
    }
    f.shieldUp = true
    this.log(f, 'info', `${f.name} casts Shield`, { side: f.side, text: 'Shield!' })
  }

  private cast(me: Combatant, foe: Combatant, spell: Spell): void {
    if (spell.pool) me.spend(spell.pool)
    else if (me.hasFree(spell)) me.freeSpells.delete(spell.id)
    else if (spell.level > 0) {
      me.slots--
      me.slotSpentThisTurn = true
    }
    switch (spell.kind) {
      case 'heal':
        this.heal(me, roll(spell.dice!) + me.spellMod, spell.name)
        return
      case 'tempHp': {
        const amount = roll(spell.dice!) + 4
        me.tempHp = Math.max(me.tempHp, amount)
        this.log(me, 'heal', `${me.name} casts ${spell.name} and gains ${amount} Temporary HP`, { side: me.side, text: `+${amount}` })
        return
      }
      case 'concentration':
        me.concentration = spell.id
        this.log(me, 'info', `${me.name} casts ${spell.name}`)
        return
      case 'missiles': {
        if (foe.canShield) this.castShield(foe)
        if (foe.shieldUp) {
          this.log(me, 'miss', `${me.name}’s Magic Missile breaks on ${foe.name}’s Shield`, { side: foe.side, text: 'Blocked' })
          return
        }
        // The darts strike at once, so they are one blow.
        this.damage(me, foe, [{ amount: roll([3, 4]) + 3, type: spell.type! }], `${me.name} hits ${foe.name} with Magic Missile`)
        return
      }
      case 'save': {
        const dc = me.dcOf(spell)
        const save = this.savingThrow(foe, spell.save!)
        const saved = save.total >= dc
        const text = `${save.text} vs DC ${dc}`
        const full = roll(spell.dice!)
        if (saved && !spell.half) {
          this.log(me, 'miss', `${foe.name} avoids ${me.name}’s ${spell.name} (${text})`, { side: foe.side, text: 'Saved' })
          return
        }
        const how = saved
          ? `${foe.name} resists part of ${me.name}’s ${spell.name} (${text})`
          : `${me.name}’s ${spell.name} catches ${foe.name} (${text})`
        this.damage(me, foe, [{ amount: saved ? Math.floor(full / 2) : full, type: spell.type! }], how)
        if (!saved && !this.over && spell.rider === 'push') this.push(me, foe, 2)
        return
      }
      case 'attack': {
        const result = this.attackRoll(me, foe, this.spellRoll(me, foe, spell, this.distance))
        if (!result.hit) {
          this.log(me, 'miss', `${me.name} misses ${foe.name} with ${spell.name} (${result.text})`, { side: foe.side, text: 'Miss' })
          return
        }
        const [count, sides] = spell.dice!
        const how = `${me.name} ${result.crit ? 'critically hits' : 'hits'} ${foe.name} with ${spell.name} (${result.text})`
        this.strike(me, foe, { amount: roll([count * (result.crit ? 2 : 1), sides]), type: spell.type! }, how, result.crit)
        if (this.over) return
        if (spell.rider === 'edge') this.giveAdvantage(me)
        if (spell.rider === 'slow') foe.slows.add(spell.id)
        if (spell.rider === 'poison') foe.poisonedTurns = 2
        if (spell.rider === 'noHealing') foe.noHealingTurns = 2
        if (spell.rider === 'noReactions') foe.noReactions = true
      }
    }
  }

  private push(me: Combatant, foe: Combatant, squares: number): void {
    const to = Math.min(SQUARES - 1, Math.max(0, foe.square + (foe.square > me.square ? squares : -squares)))
    if (to === foe.square) return
    this.log(me, 'move', `${foe.name} is pushed ${Math.abs(to - foe.square) * 5} ft`)
    foe.square = to
  }

  private heal(f: Combatant, amount: number, name: string): void {
    const healed = Math.min(amount, f.character.hp - f.hp)
    f.hp += healed
    this.log(f, 'heal', `${f.name} uses ${name} and regains ${healed} HP`, { side: f.side, text: `+${healed}` })
  }

  /** Deal damage, with whatever the target does to lessen or answer it. Returns whether any got through. */
  private damage(me: Combatant, foe: Combatant, parts: Damage[], how: string, crit = false): boolean {
    let dealt = parts
    if (parts.some((p) => p.amount > 0) && !foe.reactionUsed && foe.hasBoon('stone')) {
      foe.reactionUsed = true
      foe.spend('giant')
      let less = Math.max(0, roll([1, 12]) + foe.mod('con'))
      this.log(foe, 'info', `${foe.name} uses Stone’s Endurance to reduce the damage by ${less}`)
      dealt = parts.map((p) => {
        const off = Math.min(p.amount, less)
        less -= off
        return { ...p, amount: p.amount - off }
      })
    }
    const eased = foe.resisted ? undefined : dealt.find((p) => p.amount > 0 && foe.concentration === RESISTANCE + p.type)
    if (eased) {
      foe.resisted = true
      const less = Math.min(eased.amount, die(4))
      dealt = dealt.map((p) => (p === eased ? { ...p, amount: p.amount - less } : p))
      this.log(foe, 'info', `Resistance takes ${less} off the ${eased.type} damage to ${foe.name}`)
    }
    // Reductions come first, then Resistance to the damage type.
    dealt = dealt.map((p) => (resists(foe, p.type) ? { ...p, amount: Math.floor(p.amount / 2) } : p))
    const amount = dealt.reduce((sum, p) => sum + p.amount, 0)
    const absorbed = Math.min(foe.tempHp, amount)
    foe.tempHp -= absorbed
    const past = amount - absorbed - foe.hp
    foe.hp = Math.max(0, foe.hp - (amount - absorbed))
    this.log(me, crit ? 'crit' : 'hit', `${how} for ${dealt.map((p) => `${p.amount} ${p.type}`).join(' and ')} damage${dealt.some((p) => resists(foe, p.type)) ? ' (resisted)' : ''}`, { side: foe.side, text: `−${amount}` })
    // Damage left over that equals the hit point maximum kills outright.
    if (foe.hp === 0 && foe.relentlessLeft && past < foe.character.hp) {
      foe.relentlessLeft = false
      foe.hp = 1
      this.log(foe, 'info', `${foe.name} stays up at 1 HP through Relentless Endurance`)
    }
    if (foe.hp === 0) {
      foe.concentration = null
      this.winner = me
      this.log(foe, 'down', `${foe.name} falls. ${me.name} wins!`)
      return true
    }
    if (amount === 0) return false
    if (foe.concentration) {
      const dc = Math.min(30, Math.max(10, Math.floor(amount / 2)))
      const save = this.savingThrow(foe, 'con')
      if (save.total < dc) {
        const spell = foe.character.spells.find((s) => s.id === foe.concentration)!
        foe.concentration = null
        this.log(foe, 'info', `${foe.name} loses Concentration on ${spell.name} (${save.text} vs DC ${dc})`)
      }
    }
    if (!foe.reactionUsed && foe.hasBoon('storm') && this.distance <= 60) {
      foe.reactionUsed = true
      foe.spend('giant')
      this.damage(foe, me, [{ amount: roll([1, 8]), type: 'thunder' }], `${foe.name} answers with Storm’s Thunder`)
    }
    return true
  }
}

const diceOf = (o: Option & { kind: 'weapon' }): Dice => (o.thrown && o.weapon.thrownDice) || o.weapon.dice

const resists = (f: Combatant, type: string | undefined): boolean => type !== undefined && f.character.resist.includes(type)

const GIANT_DAMAGE: Partial<Record<Giant, string>> = { fire: 'fire', frost: 'cold', storm: 'thunder' }

/** Whether a character has any way to do a type of damage. */
const doesDamage = (c: Character, type: string): boolean =>
  c.weapons.some((w) => w.type === type) || c.spells.some((s) => !!s.dice && s.type === type) || (!!c.giant && GIANT_DAMAGE[c.giant] === type)

/** Average a chance over the d4 that Bless adds, if there is one. */
const withBless = (f: Combatant, chance: (extra: number) => number): number =>
  f.blessed ? (chance(1) + chance(2) + chance(3) + chance(4)) / 4 : chance(0)

const blessText = (bless: number): string => (bless ? `+${bless}` : '')

/** Reroll one die of a miss: the one that counted, or the lower of two with Advantage. */
function rerollOne({ dice, edge }: D20): D20 {
  const rerolled = [...dice]
  rerolled[dice.indexOf(Math.min(...dice))] = die(20)
  return { dice: rerolled, edge, value: edge < 0 ? Math.min(...rerolled) : Math.max(...rerolled) }
}

function d20Text({ value, dice, edge }: D20): string {
  return edge === 0 ? `${value}` : `${value} of [${dice.join(', ')}]`
}

export function sameOption(a: Option, b: Option): boolean {
  if (a.kind === 'weapon' && b.kind === 'weapon') {
    return a.weapon.id === b.weapon.id && a.thrown === b.thrown && a.offhand === b.offhand
  }
  if (a.kind === 'spell' && b.kind === 'spell') return a.spell.id === b.spell.id
  return a.kind === b.kind
}

export function optionName(o: Option): string {
  switch (o.kind) {
    case 'weapon': return `${o.thrown ? 'Throw ' : ''}${o.weapon.name}${o.offhand ? ' (off hand)' : ''}`
    case 'spell': return o.spell.name
    case 'dash': return 'Dash'
    case 'disengage': return 'Disengage'
    case 'dodge': return 'Dodge'
    case 'secondWind': return 'Second Wind'
    case 'adrenalineRush': return 'Adrenaline Rush'
    case 'jaunt': return 'Cloud’s Jaunt'
  }
}
