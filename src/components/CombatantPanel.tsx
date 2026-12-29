import type { Arena, Controller } from '../app/arena'
import { ABILITIES, modifier } from '../../five-floors-down/src/engine/characters'
import type { Actor } from '../../five-floors-down/src/engine/actor'
import type { Side } from '../engine/duel'
import { diceText, signed } from '../../five-floors-down/src/engine/dice'
import { spellNames } from '../../five-floors-down/src/engine/spells'

function conditions(f: Actor, foe: Actor): string[] {
  const out: string[] = []
  if (foe.openings.length) out.push('Advantage on next attack')
  if (f.sappedBy.size) out.push('Disadvantage on next attack')
  if (f.dodging) out.push('Dodging')
  if (f.disengaged) out.push('Disengaged')
  if (f.slows.size) out.push('Slowed')
  if (f.prone) out.push('Prone')
  if (f.poisoned) out.push('Poisoned')
  if (!f.canHeal) out.push('Can’t heal')
  if (f.noReactions) out.push('No Opportunity Attacks')
  if (f.shieldUp) out.push('Shield')
  if (f.raging) out.push('Raging')
  if (f.favored) out.push('Divine Favor')
  if (f.burning) out.push('On fire')
  if (f.concentration) out.push(f.character.spells.find((s) => s.id === f.concentration)!.name)
  return out
}

/** Things with limited uses that matter in a duel. */
const POOLS = { giant: 'Giant’s boon', breath: 'Breath Weapon', secondWind: 'Second Wind', rush: 'Adrenaline Rush', rage: 'Rage', hands: 'Lay on Hands' }

function resources(f: Actor): string[] {
  const c = f.character
  const out: string[] = []
  if (c.slots[0]) out.push(`Spell slots ${f.slots[0]}/${c.slots[0]}`)
  if (c.freeSpells.length) out.push(`Magic Initiate ${f.freeSpells.size ? 'ready' : 'used'}`)
  for (const [pool, name] of Object.entries(POOLS)) if (c.pools[pool]) out.push(`${name} ${f.left(pool)}/${c.pools[pool]}`)
  if (c.inspired) out.push(`Heroic Inspiration ${f.inspired ? 'ready' : 'used'}`)
  if (c.relentless) out.push(`Relentless Endurance ${f.relentlessLeft ? 'ready' : 'used'}`)
  for (const w of c.weapons) if (w.thrown && w.count) out.push(`${w.name}s ${f.carried.get(w.id)}/${w.count}`)
  return out
}

export default function CombatantPanel({ arena, side }: { arena: Arena; side: Side }) {
  const c = arena.characters[side]
  const f = arena.combat?.combatants[side]
  const hp = f?.hp ?? c.hp
  const states = f ? conditions(f, arena.combat!.foeOf(f)) : []

  return (
    <section className={`panel side-${side}`} aria-label={`Character ${side + 1}`}>
      <div className="choose">
        <select aria-label={`Character ${side + 1}`} value={c.id} onChange={(e) => arena.choose(side, e.target.value)}>
          {arena.roster.map((x) => <option key={x.id} value={x.id}>{x.name}, {x.className}</option>)}
        </select>
        <select aria-label={`Who controls character ${side + 1}`} value={arena.controllers[side]}
          onChange={(e) => arena.setController(side, e.target.value as Controller)}>
          <option value="player">Played by you</option>
          <option value="computer">Played by computer</option>
        </select>
      </div>
      <p className="muted">Level 1 {c.species} {c.className}, {c.background}</p>

      <div className="vitals">
        <div className="hp">
          <span><b>{hp}</b> / {c.hp} HP{f && f.tempHp > 0 && ` + ${f.tempHp} temporary`}</span>
          <div className="bar"><div style={{ width: `${(hp / c.hp) * 100}%` }} /></div>
        </div>
        <span className="ac"><b>{f?.ac ?? c.ac}</b> AC</span>
      </div>
      {states.length > 0 && <p className="states">{states.map((s) => <span key={s}>{s}</span>)}</p>}
      {f && <p className="resources">{resources(f).join(' · ')}</p>}
      {c.shield && f && (
        <label className="auto-shield">
          <input type="checkbox" checked={f.autoShield} onChange={(e) => arena.setAutoShield(side, e.target.checked)} />
          {' '}Cast Shield when it would stop a hit
        </label>
      )}

      <details>
        <summary>Character sheet</summary>
        <table className="abilities">
          <thead><tr>{ABILITIES.map((a) => <th key={a} scope="col">{a.toUpperCase()}</th>)}</tr></thead>
          <tbody><tr>{ABILITIES.map((a) => <td key={a}>{c.abilities[a]} <small>{signed(modifier(c.abilities[a]))}</small></td>)}</tr></tbody>
        </table>
        <p>{c.armor}. Speed {c.speed} ft.</p>
        <p>{c.weapons.map((w) => `${w.name} ${diceText(w.dice, modifier(c.abilities[w.ability]))}${w.mastery ? ` (${w.mastery})` : ''}`).join(', ')}.</p>
        {c.spells.length > 0 && <p>Spells: {spellNames(c).join(', ')}.</p>}
        <ul>{c.traits.map((t) => <li key={t}>{t}</li>)}</ul>
      </details>
    </section>
  )
}
