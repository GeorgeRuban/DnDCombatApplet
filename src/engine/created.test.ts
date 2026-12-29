import { describe, expect, test } from 'vitest'
import { simulate, step } from './ai'
import {
  BACKGROUNDS, type Build, CLASSES, CLASS_NAMES, FEATS, type FeatId, PRESETS, SPECIES, STANDARD_ARRAY, STYLES,
  type StyleId, goldFor, goldSpent, makeCharacter, problems, spellsOn,
} from '../../five-floors-down/src/engine/build'
import { ABILITIES, type Ability } from '../../five-floors-down/src/engine/characters'
import { Combat, type Combatant, type Option } from './combat'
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
function fight(a: Build, b: Build, gap = 1): { combat: Combat; me: Combatant; foe: Combatant } {
  for (const x of [a, b]) expect(problems(x)).toEqual([])
  setRandomSource(mulberry32(1))
  const [ca, cb] = [makeCharacter(a), makeCharacter(b)]
  let combat: Combat
  do combat = new Combat(ca, cb)
  while (combat.current !== 0)
  const [me, foe] = combat.combatants
  me.square = 3
  foe.square = 3 + gap
  return { combat, me, foe }
}
const use = (combat: Combat, id: string, offhand = false) => {
  const o = combat.options.find((x) =>
    x.kind === 'weapon' ? x.weapon.id === id && x.offhand === offhand : x.kind === 'spell' ? x.spell.id === id : x.kind === id)
  if (!o) throw new Error(`no option ${id}`)
  return o
}
const { Fighter, Rogue, Cleric, Wizard } = PRESETS
const goliath = (lineage: string): Build => ({ ...Fighter, species: 'goliath', lineage })

describe('rules that created characters bring', () => {
  test('Resistance halves damage, rounding down', () => {
    const { combat, foe } = fight(Wizard, { ...Fighter, species: 'tiefling', lineage: 'infernal' }, 6)
    rolls([19, 20], [9, 10])
    combat.perform(use(combat, 'fire-bolt'))
    expect(foe.hp).toBe(12 - 4)
  })

  test('a breath weapon goes by Constitution and runs out', () => {
    const { combat, foe, me } = fight({ ...Fighter, species: 'dragonborn', lineage: 'red' }, Cleric, 3)
    rolls([10, 20], [7, 10]) // 10+1 is under DC 12
    combat.perform(use(combat, 'breath-weapon'))
    expect(foe.hp).toBe(4)
    expect(me.left('breath')).toBe(1)
  })

  test('Fire’s Burn adds to a hit, and Frost’s Chill slows as well', () => {
    const a = fight(goliath('fire'), Cleric)
    rolls([15, 20], [1, 8], [1, 8], [2, 10])
    a.combat.perform(use(a.combat, 'flail'))
    expect(a.foe.hp).toBe(11 - 4 - 2)
    const b = fight(goliath('frost'), Cleric)
    rolls([15, 20], [1, 6], [1, 6], [2, 6])
    b.combat.perform(use(b.combat, 'javelin'))
    expect(b.foe.speed).toBe(10) // with the javelin's Slow
  })

  test('Hill’s Tumble knocks down; getting up costs half the Speed', () => {
    const { combat, me, foe } = fight(goliath('hill'), Cleric)
    rolls([15, 20], [1, 8], [1, 8])
    combat.perform(use(combat, 'flail'))
    expect(foe.prone).toBe(true)
    const club = { kind: 'weapon', weapon: me.character.weapons[0], thrown: false, offhand: false } as Option
    expect(combat.preview(me, club, 5)!.edge).toBe(1)
    expect(combat.preview(me, club, 10)!.edge).toBe(-1)
    combat.endTurn()
    expect(foe.prone).toBe(false)
    expect(foe.movement).toBe(15)
  })

  test('Stone’s Endurance takes off damage; Storm’s Thunder answers it', () => {
    const a = fight(Cleric, goliath('stone'))
    rolls([18, 20], [6, 6], [3, 12]) // 7 damage, less 3+2
    a.combat.perform(use(a.combat, 'mace'))
    expect(a.foe.hp).toBe(12 - 2)
    const b = fight(Cleric, goliath('storm'))
    rolls([18, 20], [6, 6], [8, 8])
    b.combat.perform(use(b.combat, 'mace'))
    expect(b.foe.hp).toBe(12 - 7)
    expect(b.me.hp).toBe(11 - 8)
  })

  test('Cloud’s Jaunt teleports past the enemy without provoking', () => {
    const { combat, me, foe } = fight(goliath('cloud'), Cleric)
    combat.perform({ kind: 'jaunt' })
    expect(combat.moves).toEqual([0, 1, 2, 5, 6, 7, 8, 9])
    combat.move(9)
    expect(foe.reactionUsed).toBe(false)
    expect(me.movement).toBe(35)
  })

  test('Heroic Inspiration rerolls a miss, once', () => {
    const human: Build = { ...Fighter, species: 'human', humanFeat: 'alert' }
    const { combat, me, foe } = fight(human, Cleric)
    rolls([2, 20], [15, 20], [1, 8], [1, 8])
    combat.perform(use(combat, 'flail'))
    expect(foe.hp).toBe(7)
    expect(me.inspired).toBe(false)
  })

  test('Nick leaves the Bonus Action free, for one extra attack', () => {
    const { combat, me } = fight({ ...Rogue, masteries: ['shortsword', 'dagger'] }, Fighter)
    rolls([2, 20])
    combat.perform(use(combat, 'shortsword'))
    rolls([2, 20])
    combat.perform(use(combat, 'dagger', true))
    expect(me.bonusUsed).toBe(false)
    expect(combat.options.filter((o) => o.kind === 'weapon')).toEqual([])
  })

  test('Topple allows a save, and Push moves the enemy', () => {
    const { combat, foe } = fight({ ...Fighter, weapons: { maul: 1 }, masteries: ['maul'] }, Cleric)
    rolls([15, 20], [1, 6], [1, 6], [1, 6], [1, 6], [10, 20]) // 10+2 is under DC 13
    combat.perform(use(combat, 'maul'))
    expect(foe.prone).toBe(true)
    const b = fight({ ...Fighter, weapons: { warhammer: 1 }, masteries: ['warhammer'] }, Cleric)
    rolls([15, 20], [1, 10], [1, 10])
    b.combat.perform(use(b.combat, 'warhammer'))
    expect(b.foe.square).toBe(6)
  })

  test('Bless adds a d4, and takes over from Shield of Faith', () => {
    const { combat, me, foe } = fight({ ...Cleric, spells: ['sacred-flame', 'bless', 'shield-of-faith'] }, Fighter)
    combat.perform(use(combat, 'shield-of-faith'))
    expect(me.ac).toBe(18)
    combat.endTurn()
    combat.endTurn()
    combat.perform(use(combat, 'bless'))
    expect(me.ac).toBe(16)
    combat.endTurn()
    combat.endTurn()
    expect(combat.preview(me, use(combat, 'mace'), 5)!.chance).toBeCloseTo((0.4 + 0.45 + 0.5 + 0.55) / 4)
    rolls([12, 20], [2, 4], [1, 6]) // 12+3+2 = 17
    combat.perform(use(combat, 'mace'))
    expect(foe.hp).toBe(10)
  })

  test('Resistance is offered against what the enemy can do, and takes 1d4 off once a turn', () => {
    const { combat, me } = fight(Cleric, Rogue)
    const ids = combat.options.flatMap((o) => (o.kind === 'spell' ? [o.spell.id] : []))
    expect(ids.filter((id) => id.startsWith('resistance'))).toEqual(['resistance-piercing'])
    expect(ids).not.toContain('spare-the-dying') // nobody to save
    combat.perform(use(combat, 'resistance-piercing'))
    combat.endTurn()
    rolls([15, 20], [5, 6], [3, 4], [20, 20]) // 5+3 damage, less 3; then a save to keep Concentration
    combat.perform(use(combat, 'shortsword'))
    expect(me.hp).toBe(11 - 5)
    rolls([15, 20], [10, 20], [2, 4], [2, 6], [20, 20]) // Vex gives Advantage, and so Sneak Attack
    combat.perform(use(combat, 'dagger', true)) // no second reduction
    expect(me.hp).toBe(11 - 5 - 4)
  })

  test('Chill Touch stops healing and Ray of Sickness spoils aim, to the end of the caster’s next turn', () => {
    const wizard: Build = { ...Wizard, spells: ['chill-touch', 'ray-of-sickness'] }
    const { combat, foe } = fight(wizard, Fighter)
    rolls([19, 20], [3, 10])
    combat.perform(use(combat, 'chill-touch'))
    combat.endTurn()
    expect(combat.options.some((o) => o.kind === 'secondWind')).toBe(false)
    combat.endTurn()
    combat.endTurn()
    expect(combat.options.some((o) => o.kind === 'secondWind')).toBe(true)
    const b = fight(wizard, Fighter, 6)
    rolls([19, 20], [1, 8], [1, 8])
    b.combat.perform(use(b.combat, 'ray-of-sickness'))
    b.combat.endTurn()
    expect(b.combat.preview(b.foe, use(b.combat, 'javelin'), 30)!.edge).toBe(-1)
    expect(foe.poisonedTurns).toBe(0)
  })

  test('Sneak Attack needs a finesse or ranged weapon', () => {
    const { combat, me } = fight({ ...Rogue, weapons: { club: 1, dart: 5 }, masteries: [] }, Fighter)
    me.advantageTurns = 1
    expect(combat.preview(me, use(combat, 'club'), 5)!.dice).not.toContain('1d6')
    expect(combat.preview(me, use(combat, 'dart'), 20)!.dice).toContain('+ 1d6')
    rolls([2, 20], [2, 20])
    combat.perform(use(combat, 'dart'))
    expect(me.carried.get('dart')).toBe(4)
  })

  test('True Strike with a thrown weapon uses it up', () => {
    const wizard: Build = { ...Wizard, spells: ['true-strike'] }
    const { combat, me } = fight(wizard, Fighter, 3)
    rolls([2, 20])
    combat.perform(use(combat, 'true-strike-dagger'))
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
    const combat = new Combat(ca, cb)
    while (!combat.over) {
      if (combat.current === 0) step(combat)
      else {
        const choice = random()
        if (choice < 0.5 && combat.options.length) combat.perform(pick(combat.options))
        else if (choice < 0.8 && combat.moves.length) combat.move(pick(combat.moves))
        else combat.endTurn()
      }
      const [x, y] = combat.combatants
      expect(x.square).not.toBe(y.square)
      for (const f of [x, y]) {
        expect(f.hp).toBeGreaterThanOrEqual(0)
        expect(f.hp).toBeLessThanOrEqual(f.character.hp)
        expect(f.slots).toBeGreaterThanOrEqual(0)
        for (const n of [...f.uses.values(), ...f.carried.values()]) expect(n).toBeGreaterThanOrEqual(0)
      }
    }
  }
  expect(draws).toBeLessThan(5)
})
