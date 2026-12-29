import type { Arena } from '../app/arena'
import { type Option, isBonus, optionName } from '../../five-floors-down/src/engine/fight'

const NOTES: Partial<Record<Option['kind'], string>> = {
  dash: 'Move again this turn',
  disengage: 'Leave reach safely',
  dodge: 'Attacks against you have Disadvantage',
  adrenalineRush: 'Dash and 2 Temporary HP',
  rage: 'Half damage from weapons, +2 damage with Strength, but no spells',
  jaunt: 'Then click a square within 30 ft',
}

/** What the player's character can do now, with the odds. */
export default function ActionBar({ arena }: { arena: Arena }) {
  const combat = arena.combat!
  const me = combat.actor
  const options = combat.choices

  const button = (o: Option) => {
    const p = combat.preview(o, combat.foeOf(me))
    const notes: string[] = []
    if (p) {
      if (p.chance < 1) notes.push(`${Math.round(p.chance * 100)}%`)
      notes.push(p.dice)
      if (p.soak < 1) notes.push('Resisted')
      if (p.why) notes.push(p.why)
    }
    const extra = o.kind === 'spell' ? o.spell.note : o.kind === 'weapon' ? !o.offhand && o.weapon.mastery !== 'Cleave' && o.weapon.mastery : NOTES[o.kind]
    if (extra) notes.push(extra)
    if (o.kind === 'spell' && o.spell.pool) notes.push(`${me.left(o.spell.pool)} left`)
    if (o.kind === 'spell' && o.spell.level > 0) notes.push(me.hasFree(o.spell) ? 'free' : '1 slot')
    if (o.kind === 'rage') notes.push(`${me.left('rage')} left`)
    const key = `${optionName(o)}${isBonus(o)}`
    return (
      <button key={key} className="option" onClick={() => arena.perform(o)}>
        <strong>{optionName(o)}</strong>
        <small>{notes.join(' · ')}</small>
      </button>
    )
  }

  const actions = options.filter((o) => !isBonus(o))
  const bonuses = options.filter(isBonus)
  return (
    <div className={`action-bar side-${me.id}`}>
      <section aria-label="Action">
        <h2>Action</h2>
        <div className="options">
          {actions.length ? actions.map(button) : <span className="muted">Used</span>}
        </div>
      </section>
      <section aria-label="Bonus Action">
        <h2>Bonus Action</h2>
        <div className="options">
          {bonuses.length ? bonuses.map(button) : <span className="muted">{me.bonusUsed ? 'Used' : 'None available'}</span>}
        </div>
      </section>
      <button className="end-turn" onClick={() => arena.endTurn()}>End turn</button>
    </div>
  )
}
