import { useEffect, useRef, useState } from 'react'
import { simulate } from '../engine/ai'
import type { Character } from '../../five-floors-down/src/engine/characters'

const FIGHTS = 1000
const BATCH = 25

interface Tally {
  fights: number
  wins: [number, number]
  draws: number
  rounds: number
}

/** Has the computer fight the matchup many times, a batch at a time so the page stays responsive. */
export default function Odds({ characters: [a, b] }: { characters: [Character, Character] }) {
  const [tally, setTally] = useState<Tally | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const run = () => {
    let t: Tally = { fights: 0, wins: [0, 0], draws: 0, rounds: 0 }
    const batch = () => {
      const r = simulate(a, b, BATCH)
      t = {
        fights: t.fights + BATCH,
        wins: [t.wins[0] + r.wins[0], t.wins[1] + r.wins[1]],
        draws: t.draws + r.draws,
        rounds: t.rounds + r.rounds * BATCH,
      }
      setTally(t)
      if (t.fights < FIGHTS) timer.current = window.setTimeout(batch)
    }
    clearTimeout(timer.current)
    batch()
  }

  const share = (n: number) => `${((n / tally!.fights) * 100).toFixed(0)}%`
  return (
    <section className="odds" aria-label="Odds">
      <h2>Who usually wins?</h2>
      <p className="muted">The computer plays both sides {FIGHTS.toLocaleString()} times.</p>
      <button onClick={run} disabled={!!tally && tally.fights < FIGHTS}>Run {FIGHTS.toLocaleString()} fights</button>
      {tally && (
        <>
          <dl>
            <div className="side-0"><dt>{a.name}</dt><dd>{share(tally.wins[0])}</dd></div>
            <div className="side-1"><dt>{b.name}{a.id === b.id && ' II'}</dt><dd>{share(tally.wins[1])}</dd></div>
          </dl>
          <p className="muted">
            {(tally.rounds / tally.fights).toFixed(1)} rounds on average{tally.draws > 0 && `, ${tally.draws} draws`}
          </p>
        </>
      )}
    </section>
  )
}
