import { useEffect, useRef } from 'react'
import type { Combat } from '../engine/combat'

export default function CombatLog({ combat }: { combat: Combat | null }) {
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
            <li key={e.id} className={`side-${e.side} ${e.kind}`}>
              <span className="round">{e.round !== combat.events[i - 1]?.round && `Round ${e.round}`}</span>
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
