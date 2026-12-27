import { useEffect, useState, useSyncExternalStore } from 'react'
import { Arena, SPEEDS } from './app/arena'
import ActionBar from './components/ActionBar'
import BattleMat from './components/BattleMat'
import Characters from './components/Characters'
import CombatLog from './components/CombatLog'
import CombatantPanel from './components/CombatantPanel'
import Odds from './components/Odds'

export default function App() {
  const [arena] = useState(() => new Arena())
  const version = useSyncExternalStore(arena.subscribe, arena.getVersion)
  const { combat, computersTurn, paused, stepDelay } = arena

  useEffect(() => {
    if (!computersTurn || paused) return
    const timer = setTimeout(() => arena.computerStep(), stepDelay)
    return () => clearTimeout(timer)
  }, [arena, version, computersTurn, paused, stepDelay])

  const status = !combat ? 'Choose two characters, then press Roll for Initiative to start'
    : combat.winner ? `${combat.winner.name} wins in round ${combat.round}`
      : combat.draw ? 'Neither can finish it: a draw'
        : `Round ${combat.round}: ${combat.actor.name}’s turn`

  return (
    <div className="app">
      <header className="masthead">
        <h1>D20 Combat</h1>
        <p>First-level characters fight it out, one on one.</p>
      </header>

      <main>
        <section className="fight" aria-label="Fight">
          <div className="fight-bar">
            <button className="primary" onClick={() => arena.start()}>
              {combat ? 'Fight again' : 'Roll for Initiative'}
            </button>
            <strong aria-live="polite">{status}</strong>
            <div className="playback">
              {computersTurn && (
                <>
                  <button onClick={() => arena.togglePause()}>{paused ? 'Resume' : 'Pause'}</button>
                  {paused && <button onClick={() => arena.computerStep()}>Step</button>}
                </>
              )}
              <label>
                Speed{' '}
                <select value={arena.speed} onChange={(e) => arena.setSpeed(Number(e.target.value))}>
                  {SPEEDS.map((s) => <option key={s} value={s}>{s}×</option>)}
                </select>
              </label>
            </div>
          </div>
          <BattleMat arena={arena} />
          {arena.playersTurn && <ActionBar arena={arena} />}
        </section>

        <div className="panels">
          <CombatantPanel arena={arena} side={0} />
          <CombatantPanel arena={arena} side={1} />
        </div>

        <div className="lower">
          <CombatLog combat={combat} />
          <Odds key={arena.characters.map((c) => JSON.stringify(c)).join()} characters={arena.characters} />
        </div>
        <Characters arena={arena} />
      </main>

      <footer>
        This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC,
        available at <a href="https://www.dndbeyond.com/srd">https://www.dndbeyond.com/srd</a>. The SRD 5.2.1 is licensed
        under the Creative Commons Attribution 4.0 International License, available at{' '}
        <a href="https://creativecommons.org/licenses/by/4.0/legalcode">https://creativecommons.org/licenses/by/4.0/legalcode</a>.
      </footer>
    </div>
  )
}
