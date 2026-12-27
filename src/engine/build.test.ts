import { describe, expect, test } from 'vitest'
import { simulate, step } from './ai'
import {
  BACKGROUNDS, type Build, CHARACTERS, CLASSES, CLASS_NAMES, FEATS, type FeatId, PRESETS, SPECIES, STANDARD_ARRAY, STYLES,
  type StyleId, goldFor, goldSpent, makeCharacter, pointsSpent, problems, readBuild, spellsOn,
} from './build'
import { ABILITIES, type Ability, type Character } from './characters'
import { Combat, type Combatant, type Option } from './combat'
import { averageBestOfTwo, averageOf } from './dice'
import { ARMOR, WEAPONS } from './equipment'
import { mulberry32, random, setRandomSource } from './rng'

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

describe('building', () => {
  test('the ready-made characters come out as they were written by hand', () => {
    const row = (c: Character) => [c.hp, c.ac, c.speed, c.slots, c.spellAbility, ...ABILITIES.map((a) => c.abilities[a])]
    expect(CHARACTERS.map(row)).toEqual([
      [12, 17, 30, 0, undefined, 17, 13, 15, 8, 12, 10],
      [10, 14, 30, 0, undefined, 8, 17, 15, 13, 12, 10],
      [11, 16, 30, 2, 'wis', 13, 12, 14, 8, 17, 11],
      [8, 15, 30, 2, 'int', 8, 14, 14, 17, 12, 10],
    ])
    const weapons = CHARACTERS.flatMap((c) => c.weapons.map((w) => `${w.name} ${w.dice.join('d')} ${w.ability} ${w.mastery ?? '-'} ${w.count ?? 1}`))
    expect(weapons.sort()).toEqual([
      'Dagger 1d4 dex - 2', 'Dagger 1d4 dex - 4', 'Flail 1d8 str Sap 1', 'Greatsword 2d6 str Graze 1', 'Javelin 1d6 str Slow 8',
      'Mace 1d6 str - 1', 'Quarterstaff 1d8 str - 1', 'Shortbow 1d6 dex Vex 1', 'Shortsword 1d6 dex Vex 1',
    ])
    for (const b of Object.values(PRESETS)) expect(problems(b)).toEqual([])
  })

  test('the standard array costs all 27 points', () => {
    expect(pointsSpent(Object.fromEntries(ABILITIES.map((a, i) => [a, STANDARD_ARRAY[i]])) as Record<Ability, number>)).toBe(27)
  })

  test('illegal choices are explained', () => {
    const wrong = (b: Partial<Build>, base = Fighter) => problems({ ...base, ...b }).join(' ')
    expect(wrong({ name: ' ' })).toMatch(/name/)
    expect(wrong({ scores: { ...Fighter.scores, cha: 15 } })).toMatch(/only 27/)
    expect(wrong({ scores: { ...Fighter.scores, str: 16 } })).toMatch(/8 to 15/)
    expect(wrong({ plusOne: 'cha' })).toMatch(/can’t raise/)
    expect(wrong({ plusOne: 'str' })).toMatch(/two different/)
    expect(wrong({ plusOne: null })).toMatch(/two different/)
    expect(wrong({ plusTwo: null, plusOne: null })).toBe('')
    expect(wrong({ shield: true })).toMatch(/two hands/)
    expect(wrong({ armor: 'splint' })).toMatch(/cost/)
    expect(wrong({ species: 'elf' })).toMatch(/lineage/)
    expect(wrong({ species: 'human', humanFeat: 'savage-attacker' })).toMatch(/already/)
    expect(wrong({ armor: 'leather' }, Wizard)).toMatch(/trained/)
    expect(wrong({ weapons: { longsword: 1 } }, Rogue)).toMatch(/proficient/)
    expect(wrong({ spells: ['fire-bolt'] })).toMatch(/Fighter/)
    expect(wrong({ masteries: ['mace'] }, Cleric)).toMatch(/master/)
    expect(wrong({ style: 'archery' }, Rogue)).toMatch(/Only a Fighter/)
  })

  test('armor class, speed and hit points', () => {
    const c = (b: Partial<Build>, base = Fighter) => makeCharacter({ ...base, ...b })
    expect(c({ armor: null }).ac).toBe(11) // Defense needs armor
    expect(c({ armor: 'scale-mail', style: 'archery', scores: { ...Fighter.scores, dex: 15 }, plusOne: 'dex' }).ac).toBe(16) // Dexterity counts for at most 2
    expect(c({ scores: { ...Fighter.scores, str: 10 } }).speed).toBe(20) // too weak for chain mail
    expect(c({ species: 'elf', lineage: 'wood' }).speed).toBe(35)
    expect(c({ species: 'dwarf' }).hp).toBe(13)
    expect(c({ spells: ['fire-bolt'] }, Wizard).ac).toBe(12) // no Mage Armor
  })

  test('weapons follow how they’re held', () => {
    const w = (b: Partial<Build>, id: string) => makeCharacter({ ...Fighter, weapons: { [id]: 2 }, masteries: [], ...b }).weapons[0]
    expect(w({}, 'longsword').dice).toEqual([1, 10])
    expect(w({ shield: true }, 'longsword').dice).toEqual([1, 8])
    expect(w({}, 'spear')).toMatchObject({ dice: [1, 8], thrownDice: [1, 6] })
    expect(w({ style: 'archery' }, 'longbow').bonus).toBe(2)
    expect(w({ style: 'archery' }, 'javelin').bonus).toBeUndefined() // thrown, but a melee weapon
    expect(w({ style: 'great-weapon' }, 'longsword').minDie).toBe(3)
    expect(w({ style: 'great-weapon', shield: true }, 'longsword').minDie).toBeUndefined()
    expect(w({ scores: { ...Fighter.scores, dex: 8 } }, 'longbow').clumsy).toBe(true)
    expect(w({ masteries: ['greataxe'] }, 'greataxe').mastery).toBeUndefined()
  })

  test('spells from feats and species', () => {
    const sage: Build = { ...Fighter, background: 'sage', plusTwo: 'con', plusOne: 'int', armor: null, featSpells: ['true-strike', 'mage-armor'] }
    expect(problems(sage)).toEqual([])
    const c = makeCharacter(sage)
    expect(c.ac).toBe(14)
    expect(c.freeSpells).toEqual([]) // already cast
    expect(c.spellAbility).toBe('wis') // the best of the three
    expect(c.weapons.filter((w) => w.trueStrike).map((w) => w.ability)).toEqual(['wis', 'wis', 'wis'])
    const t = makeCharacter({ ...Fighter, species: 'tiefling', lineage: 'infernal' })
    expect(t.spells.map((s) => s.id)).toEqual(['fire-bolt'])
    expect(t.resist).toEqual(['fire'])
  })

  test('a saved character reads back the same, and nonsense is refused', () => {
    for (const b of Object.values(PRESETS)) expect(readBuild(JSON.parse(JSON.stringify(b)))).toEqual(b)
    const bad: unknown[] = [
      null, 7, {}, [], { ...Fighter, species: 'toString' }, { ...Fighter, weapons: { club: -1 } }, { ...Fighter, weapons: { nuke: 1 } },
      { ...Fighter, spells: 'fire-bolt' }, { ...Fighter, scores: {} }, { ...Fighter, armor: 'plate' }, { ...Fighter, elfCantrip: ['x'] },
    ]
    for (const b of bad) expect(() => readBuild(b)).toThrow()
  })
})

describe('new rules', () => {
  test('dice averages with Great Weapon Fighting', () => {
    expect(averageOf([2, 6], 3)).toBeCloseTo(8)
    expect(averageBestOfTwo([1, 4], 3)).toBeCloseTo(3 * (9 / 16) + 4 * (7 / 16))
  })

  test('Resistance halves damage, rounding down', () => {
    const { combat, foe } = fight(Wizard, { ...Fighter, species: 'tiefling', lineage: 'infernal' }, 6)
    rolls([19, 20], [9, 10])
    combat.perform(use(combat, 'fire-bolt'))
    expect(foe.hp).toBe(12 - 4)
  })

  test('a breath weapon goes by Constitution and runs out', () => {
    const { combat, foe, me } = fight({ ...Fighter, species: 'dragonborn', lineage: 'red' }, Cleric, 6)
    rolls([10, 20], [7, 10]) // 10+1 is under DC 12
    combat.perform(use(combat, 'breath-weapon'))
    expect(foe.hp).toBe(4)
    expect(me.uses.get('breath-weapon')).toBe(1)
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
