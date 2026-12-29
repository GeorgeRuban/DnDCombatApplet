import { describe, expect, test } from 'vitest'
import { simulate, step } from './ai'
import {
  BACKGROUNDS, type Build, CLASSES, CLASS_NAMES, FEATS, type FeatId, PRESETS, SPECIES, STANDARD_ARRAY, STYLES,
  type StyleId, goldFor, goldSpent, makeCharacter, problems, spellsOn,
} from '../../five-floors-down/src/engine/build'
import { ABILITIES, type Ability } from '../../five-floors-down/src/engine/characters'
import type { Actor } from '../../five-floors-down/src/engine/actor'
import type { Option } from '../../five-floors-down/src/engine/fight'
import { Duel } from './duel'
import { ARMOR, WEAPONS } from '../../five-floors-down/src/engine/equipment'
import { mulberry32, random, setRandomSource } from '../../five-floors-down/src/engine/rng'

function rolls(...dice: [number, number][]): void {
  const queue = [...dice]
  setRandomSource(() => {
    const next = queue.shift()
    if (!next) throw new Error('rolled more dice than expected')
    return (next[0] - 0.5) / next[1]
  })
}

/** One of the ready-made characters, changed, facing another. The first has won Initiative. */
function fight(a: Build, b: Build, gap = 1): { duel: Duel; me: Actor; foe: Actor } {
  for (const x of [a, b]) expect(problems(x)).toEqual([])
  setRandomSource(mulberry32(1))
  const [ca, cb] = [makeCharacter(a), makeCharacter(b)]
  let duel: Duel
  do duel = new Duel(ca, cb)
  while (duel.current !== 0)
  const [me, foe] = duel.combatants
  me.x = 3
  foe.x = 3 + gap
  return { duel, me, foe }
}
const use = (duel: Duel, id: string, offhand = false) => {
  const o = duel.choices.find((x) =>
    x.kind === 'weapon' ? x.weapon.id === id && x.offhand === offhand : x.kind === 'spell' ? x.spell.id === id : x.kind === id)
  if (!o) throw new Error(`no option ${id}`)
  return o
}
const { Fighter, Rogue, Cleric, Wizard } = PRESETS
const goliath = (lineage: string): Build => ({ ...Fighter, species: 'goliath', lineage })

describe('rules that created characters bring', () => {
  test('Resistance halves damage, rounding down', () => {
    const { duel, foe } = fight(Wizard, { ...Fighter, species: 'tiefling', lineage: 'infernal' }, 6)
    rolls([19, 20], [9, 10])
    duel.perform(use(duel, 'fire-bolt'))
    expect(foe.hp).toBe(12 - 4)
  })

  test('a breath weapon goes by Constitution and runs out', () => {
    const { duel, foe, me } = fight({ ...Fighter, species: 'dragonborn', lineage: 'red' }, Cleric, 3)
    rolls([7, 10], [10, 20]) // 10+1 is under DC 12
    duel.perform(use(duel, 'breath-weapon'))
    expect(foe.hp).toBe(4)
    expect(me.left('breath')).toBe(1)
  })

  test('Fire’s Burn adds to a hit, and Frost’s Chill slows as well', () => {
    const a = fight(goliath('fire'), Cleric)
    rolls([15, 20], [1, 8], [1, 8], [2, 10])
    a.duel.perform(use(a.duel, 'flail'))
    expect(a.foe.hp).toBe(11 - 4 - 2)
    const b = fight(goliath('frost'), Cleric)
    rolls([15, 20], [1, 6], [1, 6], [2, 6])
    b.duel.perform(use(b.duel, 'javelin'))
    expect(b.foe.speed).toBe(10) // with the javelin's Slow
  })

  test('Hill’s Tumble knocks down; getting up costs half the Speed', () => {
    const { duel, me, foe } = fight(goliath('hill'), Cleric)
    rolls([15, 20], [1, 8], [1, 8])
    duel.perform(use(duel, 'flail'))
    expect(foe.prone).toBe(true)
    const club = { kind: 'weapon', weapon: me.character.weapons[0], thrown: false, offhand: false } as Option
    expect(duel.odds(me, club, 5)!.edge).toBe(1)
    expect(duel.odds(me, club, 10)!.edge).toBe(-1)
    duel.endTurn()
    expect(foe.prone).toBe(false)
    expect(foe.movement).toBe(15)
  })

  test('Stone’s Endurance takes off damage; Storm’s Thunder answers it', () => {
    const a = fight(Cleric, goliath('stone'))
    rolls([18, 20], [6, 6], [3, 12]) // 7 damage, less 3+2
    a.duel.perform(use(a.duel, 'mace'))
    expect(a.foe.hp).toBe(12 - 2)
    const b = fight(Cleric, goliath('storm'))
    rolls([18, 20], [6, 6], [8, 8])
    b.duel.perform(use(b.duel, 'mace'))
    expect(b.foe.hp).toBe(12 - 7)
    expect(b.me.hp).toBe(11 - 8)
  })

  test('Cloud’s Jaunt teleports past the enemy without provoking', () => {
    const { duel, me, foe } = fight(goliath('cloud'), Cleric)
    duel.perform({ kind: 'jaunt' })
    expect([...duel.squares.keys()]).toEqual([0, 1, 2, 5, 6, 7, 8, 9])
    duel.moveTo(9)
    expect(foe.reactionUsed).toBe(false)
    expect(me.movement).toBe(35)
  })

  test('Heroic Inspiration rerolls a miss, once', () => {
    const human: Build = { ...Fighter, species: 'human', humanFeat: 'alert' }
    const { duel, me, foe } = fight(human, Cleric)
    rolls([2, 20], [15, 20], [1, 8], [1, 8])
    duel.perform(use(duel, 'flail'))
    expect(foe.hp).toBe(7)
    expect(me.inspired).toBe(false)
  })

  test('Nick leaves the Bonus Action free, for one extra attack', () => {
    const { duel, me } = fight({ ...Rogue, masteries: ['shortsword', 'dagger'] }, Fighter)
    rolls([2, 20])
    duel.perform(use(duel, 'shortsword'))
    rolls([2, 20])
    duel.perform(use(duel, 'dagger', true))
    expect(me.bonusUsed).toBe(false)
    expect(duel.choices.filter((o) => o.kind === 'weapon')).toEqual([])
  })

  test('Topple allows a save, and Push moves the enemy', () => {
    const { duel, foe } = fight({ ...Fighter, weapons: { maul: 1 }, masteries: ['maul'] }, Cleric)
    rolls([15, 20], [1, 6], [1, 6], [1, 6], [1, 6], [10, 20]) // 10+2 is under DC 13
    duel.perform(use(duel, 'maul'))
    expect(foe.prone).toBe(true)
    const b = fight({ ...Fighter, weapons: { warhammer: 1 }, masteries: ['warhammer'] }, Cleric)
    rolls([15, 20], [1, 10], [1, 10])
    b.duel.perform(use(b.duel, 'warhammer'))
    expect(b.foe.x).toBe(6)
  })

  test('Bless adds a d4, and takes over from Shield of Faith', () => {
    const { duel, me, foe } = fight({ ...Cleric, spells: ['sacred-flame', 'bless', 'shield-of-faith'] }, Fighter)
    duel.perform(use(duel, 'shield-of-faith'))
    expect(me.ac).toBe(18)
    duel.endTurn()
    duel.endTurn()
    duel.perform(use(duel, 'bless'))
    expect(me.ac).toBe(16)
    duel.endTurn()
    duel.endTurn()
    expect(duel.odds(me, use(duel, 'mace'), 5)!.chance).toBeCloseTo((0.4 + 0.45 + 0.5 + 0.55) / 4)
    rolls([12, 20], [2, 4], [1, 6]) // 12+3+2 = 17
    duel.perform(use(duel, 'mace'))
    expect(foe.hp).toBe(10)
  })

  test('Resistance is offered against what the enemy can do, and takes 1d4 off once a turn', () => {
    const { duel, me } = fight(Cleric, Rogue)
    const ids = duel.choices.flatMap((o) => (o.kind === 'spell' ? [o.spell.id] : []))
    expect(ids.filter((id) => id.startsWith('resistance'))).toEqual(['resistance-piercing'])
    expect(ids).not.toContain('spare-the-dying') // nobody to save
    duel.perform(use(duel, 'resistance-piercing'))
    duel.endTurn()
    rolls([15, 20], [5, 6], [3, 4], [20, 20]) // 5+3 damage, less 3; then a save to keep Concentration
    duel.perform(use(duel, 'shortsword'))
    expect(me.hp).toBe(11 - 5)
    rolls([15, 20], [10, 20], [2, 4], [2, 6], [20, 20]) // Vex gives Advantage, and so Sneak Attack
    duel.perform(use(duel, 'dagger', true)) // no second reduction
    expect(me.hp).toBe(11 - 5 - 4)
  })

  test('Chill Touch stops healing and Ray of Sickness spoils aim, to the end of the caster’s next turn', () => {
    const wizard: Build = { ...Wizard, spells: ['chill-touch', 'ray-of-sickness'] }
    const { duel, foe } = fight(wizard, Fighter)
    rolls([19, 20], [3, 10])
    duel.perform(use(duel, 'chill-touch'))
    duel.endTurn()
    expect(duel.choices.some((o) => o.kind === 'secondWind')).toBe(false)
    duel.endTurn()
    duel.endTurn()
    expect(duel.choices.some((o) => o.kind === 'secondWind')).toBe(true)
    const b = fight(wizard, Fighter, 6)
    rolls([19, 20], [1, 8], [1, 8])
    b.duel.perform(use(b.duel, 'ray-of-sickness'))
    b.duel.endTurn()
    expect(b.duel.odds(b.foe, use(b.duel, 'javelin'), 30)!.edge).toBe(-1)
    expect(foe.poisoned).toBe(false)
  })

  test('Sneak Attack needs a finesse or ranged weapon', () => {
    const { duel, me, foe } = fight({ ...Rogue, weapons: { club: 1, dart: 5 }, masteries: [] }, Fighter)
    foe.openings = [{ by: me.id, anyone: false, turns: 1 }]
    expect(duel.odds(me, use(duel, 'club'), 5)!.dice).not.toContain('1d6')
    expect(duel.odds(me, use(duel, 'dart'), 20)!.dice).toContain('+ 1d6')
    rolls([2, 20], [2, 20])
    duel.perform(use(duel, 'dart'))
    expect(me.carried.get('dart')).toBe(4)
  })

  test('True Strike with a thrown weapon uses it up', () => {
    const wizard: Build = { ...Wizard, spells: ['true-strike'] }
    const { duel, me } = fight(wizard, Fighter, 3)
    rolls([2, 20])
    duel.perform(use(duel, 'true-strike-dagger'))
    expect(me.carried.get('dagger')).toBe(1)
    expect(me.lightAttack).toBeNull()
  })
})

// ---- characters nobody thought of ----

const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length)]
const some = <T>(from: readonly T[], most: number): T[] => [...from].sort(() => random() - 0.5).slice(0, most)

function randomBuild(): Build {
  for (;;) {
    const className = pick(CLASS_NAMES)
    const cls = CLASSES[className]
    const species = pick(Object.keys(SPECIES))
    const background = pick(Object.keys(BACKGROUNDS))
    const feat = BACKGROUNDS[background].feat
    const humanFeat = species === 'human' ? pick(Object.keys(FEATS) as FeatId[]) : null
    const raise = some(BACKGROUNDS[background].abilities, 2)
    const known = (f: FeatId | null) => {
      const list = f && FEATS[f].list
      return list ? [...some(spellsOn(list).filter((s) => !s.level), 2), ...some(spellsOn(list).filter((s) => s.level), 1)].map((s) => s.id) : []
    }
    const weapons = some(WEAPONS.filter(cls.wields), 3)
    const own = cls.spells ? spellsOn(cls.spells.list) : []
    const b: Build = {
      id: 'x', name: 'Test', className, species, background, humanFeat,
      lineage: SPECIES[species].lineages ? pick(Object.keys(SPECIES[species].lineages!)) : null,
      scores: Object.fromEntries(some(STANDARD_ARRAY, 6).map((n, i) => [ABILITIES[i], n])) as Record<Ability, number>,
      plusTwo: raise[0], plusOne: raise[1],
      style: className === 'Fighter' ? pick(Object.keys(STYLES) as StyleId[]) : null,
      armor: pick([null, ...ARMOR.map((a) => a.id)]), shield: random() < 0.3,
      weapons: Object.fromEntries(weapons.map((w) => [w.id, 1 + Math.floor(random() * 3)])),
      masteries: some(weapons.map((w) => w.id), cls.masteries),
      spells: [...some(own.filter((s) => !s.level), 3), ...some(own.filter((s) => s.level), 4)].map((s) => s.id),
      featSpells: known(feat), humanSpells: known(humanFeat),
      elfCantrip: pick(spellsOn('Wizard').filter((s) => !s.level)).id,
    }
    if (problems(b).length === 0) return b
  }
}

test('random legal characters fight to a finish, with a player who tries everything', { timeout: 60000 }, () => {
  setRandomSource(mulberry32(11))
  let draws = 0
  for (let i = 0; i < 1500; i++) {
    const [a, b] = [randomBuild(), randomBuild()]
    expect(goldSpent(a)).toBeLessThanOrEqual(goldFor(a))
    const [ca, cb] = [makeCharacter(a), makeCharacter(b)]
    if (i % 3 === 0) {
      draws += simulate(ca, cb, 1).draws
      continue
    }
    // One side does anything it's allowed to.
    const duel = new Duel(ca, cb)
    while (!duel.over) {
      if (duel.current === 0) step(duel)
      else {
        const choice = random()
        if (choice < 0.5 && duel.choices.length) duel.perform(pick(duel.choices))
        else if (choice < 0.8 && duel.squares.size) duel.moveTo(pick([...duel.squares.keys()]))
        else duel.endTurn()
      }
      const [x, y] = duel.combatants
      expect(x.x).not.toBe(y.x)
      for (const f of [x, y]) {
        expect(f.hp).toBeGreaterThanOrEqual(0)
        expect(f.hp).toBeLessThanOrEqual(f.character.hp)
        expect(f.slots[0]).toBeGreaterThanOrEqual(0)
        for (const n of [...f.uses.values(), ...f.carried.values()]) expect(n).toBeGreaterThanOrEqual(0)
      }
    }
  }
  expect(draws).toBeLessThan(5)
})
