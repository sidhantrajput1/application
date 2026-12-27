import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const categories = ['Personal', 'Work', 'Ideas']

async function request(path, options) {
  let response
  try {
    response = await fetch(`/api${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    })
  } catch {
    throw new Error('Cannot reach the Notes API. Run `npm run dev` from the frontend folder to start both services.')
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}))
    if (response.status === 502 || response.status === 503) {
      throw new Error('The Notes API is unavailable. Restart the app with `npm run dev` from the frontend folder.')
    }
    throw new Error(body.error || 'Something went wrong. Please try again.')
  }

  return response.status === 204 ? null : response.json()
}

function Icon({ name, size = 18 }) {
  const paths = {
    plus: <><path d="M12 5v14M5 12h14" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    pin: <><path d="m16 3 5 5-4 1-4 4-1 5-2-2-4 5 1-7-2-2 5-1 4-4 2-4Z" /></>,
    trash: <><path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    note: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8m-8 4h8" /></>,
    arrow: <><path d="M7 17 17 7M7 7h10v10" /></>,
  }

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  )
}

function formatDate(value) {
  const date = new Date(value)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) {
    return `Today, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

function App() {
  const [notes, setNotes] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [saveState, setSaveState] = useState('saved')
  const [dirtyIds, setDirtyIds] = useState(() => new Set())
  const revisions = useRef(new Map())

  useEffect(() => {
    request('/notes')
      .then((items) => {
        setNotes(items)
        setSelectedId(items[0]?.id ?? null)
      })
      .catch((cause) => setError(cause.message))
      .finally(() => setLoading(false))
  }, [])

  const visibleNotes = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return notes
      .filter((note) => {
        if (filter === 'pinned' && !note.pinned) return false
        if (categories.includes(filter) && note.category !== filter) return false
        return !needle || `${note.title} ${note.content}`.toLowerCase().includes(needle)
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || new Date(b.updatedAt) - new Date(a.updatedAt))
  }, [notes, filter, query])

  const selectedNote = notes.find((note) => note.id === selectedId) ?? null

  useEffect(() => {
    const timeouts = [...dirtyIds].map((id) => {
      const note = notes.find((item) => item.id === id)
      if (!note) return null

      const revision = revisions.current.get(id)
      return window.setTimeout(() => {
        request(`/notes/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: note.title,
            content: note.content,
            category: note.category,
            pinned: note.pinned,
          }),
        })
          .then(() => {
            if (revisions.current.get(id) !== revision) return
            setDirtyIds((current) => {
              const next = new Set(current)
              next.delete(id)
              return next
            })
            if (selectedId === id) setSaveState('saved')
          })
          .catch((cause) => {
            setError(cause.message)
            if (selectedId === id) setSaveState('error')
          })
      }, 500)
    })

    return () => timeouts.forEach((timeout) => {
      if (timeout !== null) window.clearTimeout(timeout)
    })
  }, [dirtyIds, notes, selectedId])

  function updateSelected(changes) {
    setSaveState('saving')
    revisions.current.set(selectedId, (revisions.current.get(selectedId) ?? 0) + 1)
    setDirtyIds((current) => new Set(current).add(selectedId))
    setNotes((current) =>
      current.map((note) =>
        note.id === selectedId ? { ...note, ...changes, updatedAt: new Date().toISOString() } : note,
      ),
    )
  }

  async function createNote() {
    setError('')
    try {
      const note = await request('/notes', {
        method: 'POST',
        body: JSON.stringify({ title: '', content: '', category: 'Personal' }),
      })
      setNotes((current) => [note, ...current])
      setSelectedId(note.id)
      setFilter('all')
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function deleteSelected() {
    if (!selectedNote) return
    try {
      await request(`/notes/${selectedNote.id}`, { method: 'DELETE' })
      const remaining = notes.filter((note) => note.id !== selectedNote.id)
      setNotes(remaining)
      setSelectedId(remaining[0]?.id ?? null)
    } catch (cause) {
      setError(cause.message)
    }
  }

  async function togglePinned(note) {
    try {
      const updated = await request(`/notes/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned: !note.pinned }),
      })
      setNotes((current) => current.map((item) => item.id === updated.id ? updated : item))
    } catch (cause) {
      setError(cause.message)
    }
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="Morrow home">
          <span className="brand-mark"><Icon name="note" size={19} /></span>
          <span>morrow<span className="brand-period">.</span></span>
        </a>

        <button className="new-note-button" onClick={createNote}>
          <Icon name="plus" size={17} /> <span>New note</span>
          <kbd>⌘ N</kbd>
        </button>

        <div className="nav-section">
          <p className="section-label">WORKSPACE</p>
          <button className={`nav-item ${filter === 'all' ? 'active' : ''}`} onClick={() => setFilter('all')}>
            <Icon name="note" size={17} /><span>All notes</span><span className="nav-count">{notes.length}</span>
          </button>
          <button className={`nav-item ${filter === 'pinned' ? 'active' : ''}`} onClick={() => setFilter('pinned')}>
            <Icon name="pin" size={17} /><span>Pinned</span>
          </button>
        </div>

        <div className="nav-section category-section">
          <p className="section-label">YOUR SPACES</p>
          {categories.map((category, index) => (
            <button
              className={`nav-item ${filter === category ? 'active' : ''}`}
              key={category}
              onClick={() => setFilter(category)}
            >
              <span className={`category-dot dot-${index}`} /><span>{category}</span>
              <span className="nav-count">{notes.filter((note) => note.category === category).length || ''}</span>
            </button>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="avatar">S</div>
          <div className="profile-copy"><strong>Sid</strong><span>Personal space</span></div>
          <button className="profile-more" aria-label="Profile options">···</button>
        </div>
      </aside>

      <section className="notes-panel" aria-label="Notes list">
        <div className="notes-heading">
          <div>
            <p className="eyebrow">YOUR LIBRARY</p>
            <h1>{filter === 'all' ? 'All notes' : filter}</h1>
          </div>
          <button className="icon-button mobile-new" aria-label="Create note" onClick={createNote}><Icon name="plus" /></button>
        </div>
        <label className="search-box">
          <Icon name="search" size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your notes..." />
          <kbd>/</kbd>
        </label>
        <div className="list-meta"><span>{visibleNotes.length} {visibleNotes.length === 1 ? 'note' : 'notes'}</span><span>RECENT</span></div>

        <div className="note-list">
          {loading && <p className="list-message">Loading your notes...</p>}
          {!loading && visibleNotes.length === 0 && (
            <div className="empty-list">
              <span className="empty-icon"><Icon name="note" size={19} /></span>
              <strong>{query ? 'No notes found' : filter === 'pinned' ? 'Nothing pinned yet' : 'A little room to think'}</strong>
              <p>{query ? 'Try another search.' : 'Capture an idea whenever it finds you.'}</p>
              {!query && filter !== 'pinned' && <button onClick={createNote}>Write your first note <Icon name="arrow" size={14} /></button>}
            </div>
          )}
          {visibleNotes.map((note) => (
            <button
              className={`note-card ${selectedId === note.id ? 'selected' : ''}`}
              key={note.id}
              onClick={() => setSelectedId(note.id)}
            >
              <span className="note-card-top">
                <span className={`note-category category-${categories.indexOf(note.category)}`} />
                <span>{note.category}</span>
                {note.pinned && <Icon name="pin" size={13} />}
              </span>
              <strong>{note.title.trim() || 'Untitled note'}</strong>
              <span className="note-preview">{note.content.trim() || 'Start writing something wonderful...'}</span>
              <span className="note-date">{formatDate(note.updatedAt)}</span>
            </button>
          ))}
        </div>
        <div className="list-footer"><span className="sync-dot" /> Everything is in its place</div>
      </section>

      <section className="editor-panel" aria-label="Note editor">
        {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error"><Icon name="close" size={15} /></button></div>}
        {selectedNote ? (
          <div className="editor-content">
            <header className="editor-toolbar">
              <div className="toolbar-leading">
                <button className="icon-button mobile-back" aria-label="Back to notes" onClick={() => setSelectedId(null)}>
                  <Icon name="close" size={17} />
                </button>
                <div className="breadcrumbs"><span>My notes</span><span className="crumb-slash">/</span><span>{selectedNote.category}</span></div>
              </div>
              <div className="toolbar-actions">
                <span className={`save-status ${saveState === 'error' ? 'save-error' : ''}`}>
                  <span className="save-dot" />{saveState === 'saving' ? 'Saving...' : saveState === 'error' ? 'Not saved' : 'Saved'}
                </span>
                <button className={`icon-button ${selectedNote.pinned ? 'is-pinned' : ''}`} aria-label={selectedNote.pinned ? 'Unpin note' : 'Pin note'} onClick={() => togglePinned(selectedNote)}><Icon name="pin" size={17} /></button>
                <button className="icon-button delete-button" aria-label="Delete note" onClick={deleteSelected}><Icon name="trash" size={17} /></button>
              </div>
            </header>
            <div className="editor-document">
              <div className="document-meta">
                <span className={`document-category category-${categories.indexOf(selectedNote.category)}`}>
                  <select aria-label="Note category" value={selectedNote.category} onChange={(event) => updateSelected({ category: event.target.value })}>
                    {categories.map((category) => <option key={category}>{category}</option>)}
                  </select>
                </span>
                <span className="meta-divider">·</span>
                <span>Edited {formatDate(selectedNote.updatedAt)}</span>
              </div>
              <input
                className="title-input"
                aria-label="Note title"
                placeholder="Untitled note"
                value={selectedNote.title}
                onChange={(event) => updateSelected({ title: event.target.value })}
              />
              <div className="editor-rule" />
              <textarea
                className="content-input"
                aria-label="Note content"
                placeholder={"Every good thought starts somewhere...\n\nWrite it down before it wanders off."}
                value={selectedNote.content}
                onChange={(event) => updateSelected({ content: event.target.value })}
                spellCheck="true"
              />
              <div className="editor-hint"><span>Take your time. This space is yours.</span><span>JUST FOR YOU</span></div>
            </div>
          </div>
        ) : (
          <div className="editor-empty">
            <span className="large-note-icon"><Icon name="note" size={25} /></span>
            <p className="eyebrow">A FRESH PAGE</p>
            <h2>Your thoughts,<br />all in one place.</h2>
            <p className="editor-empty-copy">A quiet little corner for all the things you don't want to forget.</p>
            <button className="new-note-button empty-cta" onClick={createNote}><Icon name="plus" size={17} /> Create a note</button>
            <span className="empty-footnote">Made for the thoughts that matter.</span>
          </div>
        )}
      </section>
    </main>
  )
}

export default App
