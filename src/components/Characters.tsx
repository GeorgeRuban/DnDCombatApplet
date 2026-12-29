import { useState } from 'react'
import type { Arena } from '../app/arena'
import { download, newId, readFile } from '../../five-floors-down/src/app/builds'
import { type Build, PRESETS } from '../../five-floors-down/src/engine/build'
import Creator from '../../five-floors-down/src/components/Creator'

/** The user's own characters: make, change, share and delete them. */
export default function Characters({ arena }: { arena: Arena }) {
  const [editing, setEditing] = useState<Build | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = async (file: File | undefined) => {
    if (!file) return
    try {
      arena.saveBuild(await readFile(file))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <section className="characters" aria-label="Your characters">
      <h2>Your characters</h2>
      {arena.builds.length === 0 && <p className="muted">None yet. They’re kept in this browser.</p>}
      <ul>
        {arena.builds.map((b) => (
          <li key={b.id}>
            <span><strong>{b.name}</strong>, {b.className}</span>
            <button onClick={() => setEditing(b)} aria-label={`Edit ${b.name}`}>Edit</button>
            <button onClick={() => download(b)} aria-label={`Save ${b.name} to a file`}>Save to file</button>
            <button onClick={() => confirm(`Delete ${b.name}? This can’t be undone.`) && arena.deleteBuild(b.id)} aria-label={`Delete ${b.name}`}>Delete</button>
          </li>
        ))}
      </ul>
      {!arena.saved && <p className="error" role="alert">This browser won’t store characters, so save them to files to keep them.</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="character-actions">
        <button className="primary" onClick={() => setEditing({ ...PRESETS.Fighter, id: newId(), name: '' })}>Create a character</button>
        <label className="file-button">
          Load from file
          <input type="file" accept=".json,application/json" onChange={(e) => {
            void load(e.target.files?.[0])
            e.target.value = ''
          }} />
        </label>
      </div>
      {editing && (
        <Creator
          start={editing}
          duel
          onClose={() => setEditing(null)}
          onSave={(b) => {
            arena.saveBuild(b)
            setEditing(null)
          }}
        />
      )}
    </section>
  )
}
