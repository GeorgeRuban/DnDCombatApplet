import type { Arena } from '../app/arena'
import { SQUARES, START } from '../engine/duel'

/** The lane the fight happens on. On a player's turn, squares in reach are buttons. */
export default function BattleMat({ arena }: { arena: Arena }) {
  const { combat } = arena
  const moves = combat && arena.playersTurn ? combat.squares : null
  const last = combat?.events.findLast((e) => e.pop)
  // Only the latest thing to happen floats; walking on clears it.
  const pop = last && combat!.events.slice(-3).includes(last) ? last : null

  return (
    <div className="mat">
      <div className="lane" style={{ gridTemplateColumns: `repeat(${SQUARES}, 1fr)` }}>
        {Array.from({ length: SQUARES }, (_, s) => {
          const move = moves?.get(s)
          if (!move) return <div key={s} className="square" />
          const { feet, risky } = move
          const label = `${combat!.actor.jaunting ? 'Teleport' : 'Move'} ${feet} ft${risky ? ', provoking an Opportunity Attack' : ''}`
          return (
            <button key={s} className={`square reach${risky ? ' risky' : ''}`} onClick={() => arena.move(s)} title={label} aria-label={`${label}, to square ${s + 1}`}>
              {feet}
            </button>
          )
        })}
        {arena.characters.map((c, side) => {
          const f = combat?.combatants[side]
          const square = f?.x ?? START[side]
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
              {pop?.pop!.x === square && (
                <b key={pop.id} className={`pop ${pop.kind}`} aria-hidden="true">{pop.pop!.text}</b>
              )}
            </div>
          )
        })}
      </div>
      <p className="scale">
        {combat ? `${combat.distance} ft apart` : '30 ft apart'} · each square is 5 ft
        {!!moves?.size && (combat!.actor.jaunting
          ? ' · click a square to teleport'
          : ` · ${combat!.actor.movement} ft of movement left, click a square to move`)}
      </p>
    </div>
  )
}
