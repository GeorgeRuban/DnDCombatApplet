import { useEffect, useRef } from 'react'
import type { Duel } from '../engine/duel'

export default function CombatLog({ combat }: { combat: Duel | null }) {
  const list = useRef<HTMLOListElement>(null)
  const count = combat?.events.length ?? 0
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [count])

  return (
    <section className="log" aria-label="Combat log">
      <h2>Log</h2>
      {!combat ? <p className="muted">Every roll will be written here.</p> : (
        <ol ref={list} tabIndex={0}>
          {combat.events.map((e, i) => (
            <li key={e.id} className={`side-${e.hero ? 0 : 1} ${e.kind}`}>
              <span className="round">{e.round !== combat.events[i - 1]?.round && `Round ${e.round}`}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
