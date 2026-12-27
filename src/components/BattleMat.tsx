import type { Arena } from '../app/arena'
import { SQUARES } from '../engine/combat'

/** The lane the fight happens on. On a player's turn, squares in reach are buttons. */
export default function BattleMat({ arena }: { arena: Arena }) {
  const { combat } = arena
  const moves = combat && arena.playersTurn ? combat.moves : []
  const last = combat?.events.findLast((e) => e.pop)
  // Only the latest thing to happen floats; walking on clears it.
  const pop = last && combat!.events.slice(-3).includes(last) ? last : null

  return (
    <div className="mat">
      <div className="lane" style={{ gridTemplateColumns: `repeat(${SQUARES}, 1fr)` }}>
        {Array.from({ length: SQUARES }, (_, s) => {
          if (!moves.includes(s)) return <div key={s} className="square" />
          const { actor } = combat!
          const feet = actor.jaunting ? Math.abs(s - actor.square) * 5 : combat!.walkCost(actor, actor.square, s)
          const risky = combat!.provokes(s)
          const label = `${actor.jaunting ? 'Teleport' : 'Move'} ${feet} ft${risky ? ', provoking an Opportunity Attack' : ''}`
          return (
            <button key={s} className={`square reach${risky ? ' risky' : ''}`} onClick={() => arena.move(s)} title={label} aria-label={`${label}, to square ${s + 1}`}>
              {feet}
            </button>
          )
        })}
        {arena.characters.map((c, side) => {
          const f = combat?.combatants[side]
          const square = f?.square ?? (side === 0 ? 3 : 9)
          const active = combat && !combat.over && combat.current === side
          return (
            <div
              key={side}
              className={`token side-${side}${active ? ' active' : ''}${f?.hp === 0 ? ' down' : ''}`}
              style={{ left: `${((square + 0.5) / SQUARES) * 100}%` }}
              role="img"
              aria-label={`${f?.name ?? c.name}, square ${square + 1}`}
            >
              <span>{c.className[0]}</span>
              {pop?.pop!.side === side && (
                <b key={pop.id} className={`pop ${pop.kind}`} aria-hidden="true">{pop.pop!.text}</b>
              )}
            </div>
          )
        })}
      </div>
      <p className="scale">
        {combat ? `${combat.distance} ft apart` : '30 ft apart'} · each square is 5 ft
        {moves.length > 0 && (combat!.actor.jaunting
          ? ' · click a square to teleport'
          : ` · ${combat!.actor.movement} ft of movement left, click a square to move`)}
      </p>
    </div>
  )
}
