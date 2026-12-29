import { beforeEach, describe, expect, test } from 'vitest'
import { decide, fightOut, simulate, step } from './ai'
import { CHARACTERS } from '../../five-floors-down/src/engine/build'
import { modifier } from '../../five-floors-down/src/engine/characters'
import { Combat, type Combatant, type Option } from './combat'
import { mulberry32, setRandomSource } from '../../five-floors-down/src/engine/rng'

const who = (id: string) => CHARACTERS.find((c) => c.id === id)!

/** Make the next dice show these faces: [face, sides]. Runs out loudly. */
function rolls(...dice: [number, number][]): void {
  const queue = [...dice]
  setRandomSource(() => {
    const next = queue.shift()
    if (!next) throw new Error('rolled more dice than expected')
    return (next[0] - 0.5) / next[1]
  })
}

/** A fight in which the first combatant won Initiative. */
function fight(a: string, b: string, gap = 6): { combat: Combat; me: Combatant; foe: Combatant } {
  rolls([20, 20], [2, 20])
  const combat = new Combat(who(a), who(b))
  const [me, foe] = combat.combatants
  expect(combat.actor).toBe(me)
  me.square = 3
  foe.square = 3 + gap
  return { combat, me, foe }
}

function option(combat: Combat, id: string, offhand = false): Option {
  const found = combat.options.find((o) =>
    o.kind === 'weapon' ? o.weapon.id === id && o.offhand === offhand : o.kind === 'spell' ? o.spell.id === id : o.kind === id)
  if (!found) throw new Error(`no option ${id}`)
  return found
}
const has = (combat: Combat, id: string, offhand = false) => {
  try {
    return !!option(combat, id, offhand)
  } catch {
    return false
  }
}

beforeEach(() => setRandomSource(mulberry32(1)))

test('character sheets add up', () => {
  const con = (id: string) => modifier(who(id).abilities.con)
  expect(who('fighter').hp).toBe(10 + con('fighter'))
  expect(who('rogue').hp).toBe(8 + con('rogue'))
  expect(who('cleric').hp).toBe(8 + con('cleric') + 1) // Dwarven Toughness
  expect(who('wizard').hp).toBe(6 + con('wizard'))
  for (const c of CHARACTERS) {
    // the standard array totals 72, and a background adds 3
    expect(Object.values(c.abilities).reduce((x, y) => x + y)).toBe(75)
  }
})

describe('attacks', () => {
  test('a hit adds the ability modifier, and Savage Attacker keeps the better roll', () => {
    const { combat, foe } = fight('fighter', 'cleric', 1)
    rolls([11, 20], [1, 6], [2, 6], [3, 6], [1, 6]) // 11+5 = AC 16
    combat.perform(option(combat, 'greatsword'))
    expect(foe.hp).toBe(11 - (4 + 3))
  })

  test('Graze hurts on a miss', () => {
    const { combat, foe } = fight('fighter', 'cleric', 1)
    rolls([10, 20])
    combat.perform(option(combat, 'greatsword'))
    expect(foe.hp).toBe(8)
  })

  test('a critical hit doubles the dice but not the modifier', () => {
    const { combat, foe } = fight('cleric', 'fighter', 1)
    rolls([20, 20], [2, 6], [3, 6])
    combat.perform(option(combat, 'mace'))
    expect(foe.hp).toBe(12 - (5 + 1))
  })

  test('Vex sets up a Sneak Attack with the off hand', () => {
    const { combat, me, foe } = fight('rogue', 'fighter', 1)
    expect(has(combat, 'dagger', true)).toBe(false)
    rolls([12, 20], [1, 6])
    combat.perform(option(combat, 'shortsword'))
    expect(foe.hp).toBe(8)
    expect(me.advantageTurns).toBe(2)
    rolls([5, 20], [15, 20], [2, 4], [1, 6]) // Advantage; no modifier on the off hand
    combat.perform(option(combat, 'dagger', true))
    expect(foe.hp).toBe(5)
    expect(me.advantageTurns).toBe(0)
  })

  test('Vex lasts to the end of the next turn', () => {
    const { combat, me } = fight('rogue', 'fighter', 1)
    rolls([12, 20], [1, 6])
    combat.perform(option(combat, 'shortsword'))
    combat.endTurn()
    combat.endTurn()
    expect(me.advantageTurns).toBe(1)
    combat.endTurn()
    expect(me.advantageTurns).toBe(0)
  })

  test('Advantage and Disadvantage cancel, so no Sneak Attack', () => {
    const { combat, me, foe } = fight('rogue', 'fighter', 1)
    me.advantageTurns = 1
    foe.dodging = true
    const p = combat.preview(me, option(combat, 'shortsword'), 5)!
    expect(p.edge).toBe(0)
    expect(p.dice).not.toContain('+ 1d6')
  })

  test('shooting at close quarters has Disadvantage', () => {
    const { combat, me } = fight('rogue', 'fighter', 1)
    expect(combat.preview(me, option(combat, 'shortbow'), 5)!.edge).toBe(-1)
    expect(combat.preview(me, option(combat, 'shortbow'), 30)!.edge).toBe(0)
  })

  test('thrown daggers run out, and long range has Disadvantage', () => {
    const { combat, me } = fight('wizard', 'fighter', 6)
    expect(combat.preview(me, option(combat, 'dagger'), 30)!.edge).toBe(-1)
    rolls([2, 20], [2, 20])
    combat.perform(option(combat, 'dagger'))
    rolls([2, 20], [2, 20])
    combat.perform(option(combat, 'dagger', true))
    combat.endTurn()
    combat.endTurn()
    expect(has(combat, 'dagger')).toBe(false)
  })

  test('Sap gives Disadvantage on one attack', () => {
    const { combat, foe, me } = fight('fighter', 'cleric', 1)
    rolls([15, 20], [1, 8], [1, 8])
    combat.perform(option(combat, 'flail'))
    combat.endTurn()
    expect(foe.sapped).toBe(true)
    rolls([19, 20], [2, 20])
    combat.perform(option(combat, 'mace'))
    expect(me.hp).toBe(12)
    expect(foe.sapped).toBe(false)
  })
})

describe('movement', () => {
  test('limited by speed, the walls and the enemy', () => {
    const { combat } = fight('fighter', 'rogue', 4)
    expect(combat.moves).toEqual([0, 1, 2, 4, 5, 6])
  })

  test('leaving reach provokes an Opportunity Attack, unless Disengaged', () => {
    const { combat, me, foe } = fight('rogue', 'cleric', 1)
    expect(combat.provokes(2)).toBe(true)
    rolls([15, 20], [2, 6])
    combat.move(1)
    expect(me.hp).toBe(10 - 3)
    expect(me.square).toBe(1)
    expect(foe.reactionUsed).toBe(true)

    const b = fight('rogue', 'cleric', 1)
    b.combat.perform({ kind: 'disengage' })
    expect(b.combat.provokes(1)).toBe(false)
  })

  test('a halfling slips past a larger enemy, whose space costs double', () => {
    const { combat, me, foe } = fight('rogue', 'cleric', 1) // squares 3 and 4
    expect(combat.moves).toContain(5)
    expect(combat.moves).not.toContain(4)
    expect(combat.provokes(5)).toBe(false) // never out of reach
    expect(combat.provokes(6)).toBe(true)
    combat.move(5)
    expect(me.movement).toBe(15)
    expect(foe.reactionUsed).toBe(false)
  })

  test('running past an enemy provokes on the far side', () => {
    const { combat, me, foe } = fight('rogue', 'cleric', 2) // squares 3 and 5
    me.hp = 2
    rolls([15, 20], [6, 6])
    combat.move(8)
    expect(foe.reactionUsed).toBe(true)
    expect(combat.winner).toBe(foe)
    expect(me.square).toBe(6)
  })

  test('nobody else can, and not past another halfling', () => {
    expect(fight('fighter', 'rogue', 1).combat.moves).not.toContain(5)
    expect(fight('rogue', 'rogue', 1).combat.moves).not.toContain(5)
  })

  test('Dash doubles movement and Slow reduces it', () => {
    const { combat, me } = fight('fighter', 'rogue')
    combat.perform({ kind: 'dash' })
    expect(me.movement).toBe(60)
    me.slows.add('mastery')
    expect(me.movement).toBe(40)
  })
})

describe('spells', () => {
  test('one slot a turn, but Magic Initiate’s spell needs none', () => {
    const { combat, me } = fight('cleric', 'fighter')
    me.hp = 3
    rolls([2, 20])
    combat.perform(option(combat, 'guiding-bolt'))
    expect(me.slots).toBe(1)
    expect(has(combat, 'shield-of-faith')).toBe(false)
    rolls([1, 4], [1, 4])
    combat.perform(option(combat, 'healing-word'))
    expect(me.hp).toBe(8)
    expect(me.slots).toBe(1)
    expect(me.freeSpells.size).toBe(0)
  })

  test('half damage on a save, rounded down; none from a cantrip', () => {
    const { combat, foe } = fight('cleric', 'fighter', 1)
    rolls([20, 20], [4, 10], [5, 10])
    combat.perform(option(combat, 'inflict-wounds'))
    expect(foe.hp).toBe(12 - 4)
    const b = fight('cleric', 'fighter')
    rolls([20, 20], [8, 8])
    b.combat.perform(option(b.combat, 'sacred-flame'))
    expect(b.foe.hp).toBe(12)
  })

  test('Shield is cast when it turns a hit, and not when it can’t', () => {
    const { combat, foe } = fight('fighter', 'wizard', 1)
    rolls([14, 20]) // 19 hits AC 15, misses 20
    combat.perform(option(combat, 'flail'))
    expect(foe.hp).toBe(8)
    expect(foe.ac).toBe(20)
    expect(foe.slots).toBe(1)
    combat.endTurn()
    expect(foe.ac).toBe(15)

    const b = fight('fighter', 'wizard', 1)
    rolls([15, 20], [1, 8], [1, 8]) // 20 hits anyway
    b.combat.perform(option(b.combat, 'flail'))
    expect(b.foe.slots).toBe(2)
    expect(b.foe.hp).toBe(4)
  })

  test('damage can break Concentration', () => {
    const { combat, me } = fight('cleric', 'fighter', 1)
    combat.perform(option(combat, 'shield-of-faith'))
    expect(me.ac).toBe(18)
    combat.endTurn()
    rolls([15, 20], [1, 8], [1, 8], [7, 20]) // 7+2 is under DC 10
    combat.perform(option(combat, 'flail'))
    expect(me.ac).toBe(16)
  })

  test('Thunderwave pushes, and the wall stops it', () => {
    const { combat, foe } = fight('wizard', 'fighter', 1)
    foe.square = 12
    combat.combatants[0].square = 11
    foe.square = 12
    rolls([1, 20], [1, 8], [1, 8])
    combat.perform(option(combat, 'thunderwave'))
    expect(foe.square).toBe(12)
    const b = fight('wizard', 'fighter', 1)
    rolls([1, 20], [1, 8], [1, 8])
    b.combat.perform(option(b.combat, 'thunderwave'))
    expect(b.foe.square).toBe(6)
  })
})

test('Relentless Endurance works once', () => {
  const { combat, foe } = fight('cleric', 'fighter', 1)
  foe.hp = 2
  rolls([15, 20], [6, 6])
  combat.perform(option(combat, 'mace'))
  expect(foe.hp).toBe(1)
  expect(combat.over).toBe(false)
  combat.endTurn()
  combat.endTurn()
  rolls([15, 20], [6, 6])
  combat.perform(option(combat, 'mace'))
  expect(combat.winner?.name).toBe('Hilda Stonevow')
  expect(combat.options).toEqual([])
})

test('a round is a turn each, even if nobody does anything', () => {
  const { combat } = fight('fighter', 'rogue')
  combat.endTurn()
  expect(combat.round).toBe(1)
  combat.endTurn()
  expect(combat.round).toBe(2)
})

describe('the computer', () => {
  test('takes a certain kill with Graze', () => {
    const { combat, foe } = fight('fighter', 'fighter', 1)
    foe.hp = 1
    foe.relentlessLeft = false
    foe.dodging = true
    combat.actor.bonusUsed = true
    expect(decide(combat)).toMatchObject({ kind: 'act', option: { weapon: { id: 'greatsword' } } })
  })

  test('finishes every matchup without a draw', { timeout: 30000 }, () => {
    for (const a of CHARACTERS) {
      for (const b of CHARACTERS) {
        const r = simulate(a, b, 60)
        expect(r.wins[0] + r.wins[1]).toBe(60)
        expect(r.rounds).toBeLessThan(15)
      }
    }
  })

  test('weighing its options changes nothing', () => {
    const combat = new Combat(who('wizard'), who('cleric'))
    for (let i = 0; i < 40 && !combat.over; i++) {
      const before = JSON.stringify(combat)
      decide(combat)
      expect(JSON.stringify(combat)).toBe(before)
      step(combat)
    }
  })

  test('the same seed fights the same fight', () => {
    const run = () => {
      setRandomSource(mulberry32(42))
      const combat = new Combat(who('fighter'), who('wizard'))
      fightOut(combat)
      return combat.events.map((e) => e.text)
    }
    expect(run()).toEqual(run())
  })
})

test('the sides are treated alike', { timeout: 30000 }, () => {
  for (const c of CHARACTERS) {
    const r = simulate(c, c, 1000)
    expect(Math.abs(r.wins[0] / 1000 - 0.5)).toBeLessThan(0.06)
  }
})
