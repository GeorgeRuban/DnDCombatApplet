import { beforeEach, describe, expect, test } from 'vitest'
import { decide, fightOut, simulate, step } from './ai'
import { CHARACTERS } from '../../five-floors-down/src/engine/build'
import { modifier } from '../../five-floors-down/src/engine/characters'
import type { Actor } from '../../five-floors-down/src/engine/actor'
import type { Option } from '../../five-floors-down/src/engine/fight'
import { Duel } from './duel'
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
function fight(a: string, b: string, gap = 6): { duel: Duel; me: Actor; foe: Actor } {
  rolls([20, 20], [2, 20])
  const duel = new Duel(who(a), who(b))
  const [me, foe] = duel.combatants
  expect(duel.actor).toBe(me)
  me.x = 3
  foe.x = 3 + gap
  return { duel, me, foe }
}

function option(duel: Duel, id: string, offhand = false): Option {
  const found = duel.choices.find((o) =>
    o.kind === 'weapon' ? o.weapon.id === id && o.offhand === offhand : o.kind === 'spell' ? o.spell.id === id : o.kind === id)
  if (!found) throw new Error(`no option ${id}`)
  return found
}
const has = (duel: Duel, id: string, offhand = false) => {
  try {
    return !!option(duel, id, offhand)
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
    const { duel, foe } = fight('fighter', 'cleric', 1)
    rolls([11, 20], [1, 6], [2, 6], [3, 6], [1, 6]) // 11+5 = AC 16
    duel.perform(option(duel, 'greatsword'))
    expect(foe.hp).toBe(11 - (4 + 3))
  })

  test('Graze hurts on a miss', () => {
    const { duel, foe } = fight('fighter', 'cleric', 1)
    rolls([10, 20])
    duel.perform(option(duel, 'greatsword'))
    expect(foe.hp).toBe(8)
  })

  test('a critical hit doubles the dice but not the modifier', () => {
    const { duel, foe } = fight('cleric', 'fighter', 1)
    rolls([20, 20], [2, 6], [3, 6])
    duel.perform(option(duel, 'mace'))
    expect(foe.hp).toBe(12 - (5 + 1))
  })

  test('Vex sets up a Sneak Attack with the off hand', () => {
    const { duel, foe } = fight('rogue', 'fighter', 1)
    expect(has(duel, 'dagger', true)).toBe(false)
    rolls([12, 20], [1, 6])
    duel.perform(option(duel, 'shortsword'))
    expect(foe.hp).toBe(8)
    expect(foe.openings[0].turns).toBe(2)
    rolls([5, 20], [15, 20], [2, 4], [1, 6]) // Advantage; no modifier on the off hand
    duel.perform(option(duel, 'dagger', true))
    expect(foe.hp).toBe(5)
    expect(foe.openings).toEqual([])
  })

  test('Vex lasts to the end of the next turn', () => {
    const { duel, foe } = fight('rogue', 'fighter', 1)
    rolls([12, 20], [1, 6])
    duel.perform(option(duel, 'shortsword'))
    duel.endTurn()
    duel.endTurn()
    expect(foe.openings[0].turns).toBe(1)
    duel.endTurn()
    expect(foe.openings).toEqual([])
  })

  test('Advantage and Disadvantage cancel, so no Sneak Attack', () => {
    const { duel, me, foe } = fight('rogue', 'fighter', 1)
    foe.openings = [{ by: me.id, anyone: false, turns: 1 }]
    foe.dodging = true
    const p = duel.odds(me, option(duel, 'shortsword'), 5)!
    expect(p.edge).toBe(0)
    expect(p.dice).not.toContain('+ 1d6')
  })

  test('shooting at close quarters has Disadvantage', () => {
    const { duel, me } = fight('rogue', 'fighter', 1)
    expect(duel.odds(me, option(duel, 'shortbow'), 5)!.edge).toBe(-1)
    expect(duel.odds(me, option(duel, 'shortbow'), 30)!.edge).toBe(0)
  })

  test('thrown daggers run out, and long range has Disadvantage', () => {
    const { duel, me } = fight('wizard', 'fighter', 6)
    expect(duel.odds(me, option(duel, 'dagger'), 30)!.edge).toBe(-1)
    rolls([2, 20], [2, 20])
    duel.perform(option(duel, 'dagger'))
    rolls([2, 20], [2, 20])
    duel.perform(option(duel, 'dagger', true))
    duel.endTurn()
    duel.endTurn()
    expect(has(duel, 'dagger')).toBe(false)
  })

  test('Sap gives Disadvantage on one attack', () => {
    const { duel, foe, me } = fight('fighter', 'cleric', 1)
    rolls([15, 20], [1, 8], [1, 8])
    duel.perform(option(duel, 'flail'))
    duel.endTurn()
    expect(foe.sappedBy.size).toBe(1)
    rolls([19, 20], [2, 20])
    duel.perform(option(duel, 'mace'))
    expect(me.hp).toBe(12)
    expect(foe.sappedBy.size).toBe(0)
  })
})

describe('movement', () => {
  test('limited by speed, the walls and the enemy', () => {
    const { duel } = fight('fighter', 'rogue', 4)
    expect([...duel.squares.keys()]).toEqual([0, 1, 2, 4, 5, 6])
  })

  test('leaving reach provokes an Opportunity Attack, unless Disengaged', () => {
    const { duel, me, foe } = fight('rogue', 'cleric', 1)
    expect(duel.squares.get(2)!.risky).toBe(true)
    rolls([15, 20], [2, 6])
    duel.moveTo(1)
    expect(me.hp).toBe(10 - 3)
    expect(me.x).toBe(1)
    expect(foe.reactionUsed).toBe(true)

    const b = fight('rogue', 'cleric', 1)
    b.duel.perform({ kind: 'disengage' })
    expect(b.duel.squares.get(1)!.risky).toBe(false)
  })

  test('a halfling slips past a larger enemy, whose space costs double', () => {
    const { duel, me, foe } = fight('rogue', 'cleric', 1) // squares 3 and 4
    expect([...duel.squares.keys()]).toContain(5)
    expect([...duel.squares.keys()]).not.toContain(4)
    expect(duel.squares.get(5)!.risky).toBe(false) // never out of reach
    expect(duel.squares.get(6)!.risky).toBe(true)
    duel.moveTo(5)
    expect(me.movement).toBe(15)
    expect(foe.reactionUsed).toBe(false)
  })

  test('running past an enemy provokes on the far side', () => {
    const { duel, me, foe } = fight('rogue', 'cleric', 2) // squares 3 and 5
    me.hp = 2
    rolls([15, 20], [6, 6])
    duel.moveTo(8)
    expect(foe.reactionUsed).toBe(true)
    expect(duel.winner).toBe(foe)
    expect(me.x).toBe(6)
  })

  test('nobody else can, and not past another halfling', () => {
    expect([...fight('fighter', 'rogue', 1).duel.squares.keys()]).not.toContain(5)
    expect([...fight('rogue', 'rogue', 1).duel.squares.keys()]).not.toContain(5)
  })

  test('Dash doubles movement and Slow reduces it', () => {
    const { duel, me } = fight('fighter', 'rogue')
    duel.perform({ kind: 'dash' })
    expect(me.movement).toBe(60)
    me.slows.set('mastery', 1)
    expect(me.movement).toBe(40)
  })
})

describe('spells', () => {
  test('one slot a turn, but Magic Initiate’s spell needs none', () => {
    const { duel, me } = fight('cleric', 'fighter')
    me.hp = 3
    rolls([2, 20])
    duel.perform(option(duel, 'guiding-bolt'))
    expect(me.slots[0]).toBe(1)
    expect(has(duel, 'shield-of-faith')).toBe(false)
    rolls([1, 4], [1, 4])
    duel.perform(option(duel, 'healing-word'))
    expect(me.hp).toBe(8)
    expect(me.slots[0]).toBe(1)
    expect(me.freeSpells.size).toBe(0)
  })

  test('half damage on a save, rounded down; none from a cantrip', () => {
    const { duel, foe } = fight('cleric', 'fighter', 1)
    rolls([4, 10], [5, 10], [20, 20])
    duel.perform(option(duel, 'inflict-wounds'))
    expect(foe.hp).toBe(12 - 4)
    const b = fight('cleric', 'fighter')
    rolls([8, 8], [20, 20])
    b.duel.perform(option(b.duel, 'sacred-flame'))
    expect(b.foe.hp).toBe(12)
  })

  test('Shield is cast when it turns a hit, and not when it can’t', () => {
    const { duel, foe } = fight('fighter', 'wizard', 1)
    rolls([14, 20]) // 19 hits AC 15, misses 20
    duel.perform(option(duel, 'flail'))
    expect(foe.hp).toBe(8)
    expect(foe.ac).toBe(20)
    expect(foe.slots[0]).toBe(1)
    duel.endTurn()
    expect(foe.ac).toBe(15)

    const b = fight('fighter', 'wizard', 1)
    rolls([15, 20], [1, 8], [1, 8]) // 20 hits anyway
    b.duel.perform(option(b.duel, 'flail'))
    expect(b.foe.slots[0]).toBe(2)
    expect(b.foe.hp).toBe(4)
  })

  test('damage can break Concentration', () => {
    const { duel, me } = fight('cleric', 'fighter', 1)
    duel.perform(option(duel, 'shield-of-faith'))
    expect(me.ac).toBe(18)
    duel.endTurn()
    rolls([15, 20], [1, 8], [1, 8], [7, 20]) // 7+2 is under DC 10
    duel.perform(option(duel, 'flail'))
    expect(me.ac).toBe(16)
  })

  test('Thunderwave pushes, and the wall stops it', () => {
    const { duel, foe } = fight('wizard', 'fighter', 1)
    foe.x = 12
    duel.combatants[0].x = 11
    foe.x = 12
    rolls([1, 8], [1, 8], [1, 20])
    duel.perform(option(duel, 'thunderwave'))
    expect(foe.x).toBe(12)
    const b = fight('wizard', 'fighter', 1)
    rolls([1, 8], [1, 8], [1, 20])
    b.duel.perform(option(b.duel, 'thunderwave'))
    expect(b.foe.x).toBe(6)
  })
})

test('Relentless Endurance works once', () => {
  const { duel, foe } = fight('cleric', 'fighter', 1)
  foe.hp = 2
  rolls([15, 20], [6, 6])
  duel.perform(option(duel, 'mace'))
  expect(foe.hp).toBe(1)
  expect(duel.over).toBe(false)
  duel.endTurn()
  duel.endTurn()
  rolls([15, 20], [6, 6])
  duel.perform(option(duel, 'mace'))
  expect(duel.winner?.name).toBe('Hilda Stonevow')
  expect(duel.choices).toEqual([])
})

test('a round is a turn each, even if nobody does anything', () => {
  const { duel } = fight('fighter', 'rogue')
  duel.endTurn()
  expect(duel.round).toBe(1)
  duel.endTurn()
  expect(duel.round).toBe(2)
})

describe('the computer', () => {
  test('takes a certain kill with Graze', () => {
    const { duel, foe } = fight('fighter', 'fighter', 1)
    foe.hp = 1
    foe.relentlessLeft = false
    foe.dodging = true
    duel.actor.bonusUsed = true
    expect(decide(duel)).toMatchObject({ kind: 'act', option: { weapon: { id: 'greatsword' } } })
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
    const duel = new Duel(who('wizard'), who('cleric'))
    for (let i = 0; i < 40 && !duel.over; i++) {
      const before = JSON.stringify(duel)
      decide(duel)
      expect(JSON.stringify(duel)).toBe(before)
      step(duel)
    }
  })

  test('the same seed fights the same fight', () => {
    const run = () => {
      setRandomSource(mulberry32(42))
      const duel = new Duel(who('fighter'), who('wizard'))
      fightOut(duel)
      return duel.events.map((e) => e.text)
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

describe('Barbarians and Paladins', () => {
  test('a Rage takes a Bonus Action, halves blows and outlasts an idle turn', () => {
    const { duel, me, foe } = fight('barbarian', 'fighter', 1)
    me.uses.set('giant', 0)
    duel.perform(option(duel, 'rage'))
    expect(me.bonusUsed).toBe(true)
    expect(me.left('rage')).toBe(1)
    expect(has(duel, 'rage')).toBe(false)
    duel.endTurn()
    foe.character.savageAttacker = false
    rolls([15, 20], [4, 6], [4, 6])
    duel.perform(option(duel, 'greatsword'))
    expect(me.maxHp - me.hp).toBe(5) // half of 4 + 4 + 3
    duel.endTurn()
    duel.endTurn()
    expect(me.raging).toBe(1)
  })

  test('a smite needs a melee hit first, and can win with its flames', () => {
    const { duel, me, foe } = fight('paladin', 'wizard', 1)
    me.character.savageAttacker = false
    expect(has(duel, 'searing-smite')).toBe(false)
    foe.autoShield = false
    foe.hp = 12
    rolls([15, 20], [1, 8], [6, 6])
    duel.perform(option(duel, 'longsword'))
    duel.perform(option(duel, 'searing-smite'))
    expect(foe.hp).toBe(2)
    expect(me.slots[0]).toBe(1)
    rolls([5, 6])
    duel.endTurn()
    expect(duel.winner).toBe(me)
  })

  test('the computer uses what they have', () => {
    const said = (a: string) => {
      setRandomSource(mulberry32(3))
      const texts: string[] = []
      for (let i = 0; i < 40; i++) {
        const duel = new Duel(who(a), who('fighter'))
        fightOut(duel)
        texts.push(...duel.events.map((e) => e.text))
      }
      return texts.join('\n')
    }
    expect(said('barbarian')).toMatch(/flies into a Rage/)
    expect(said('paladin')).toMatch(/Searing Smite/)
    expect(said('paladin')).toMatch(/Lay on Hands/)
  })
})
