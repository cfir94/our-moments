import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, BookHeart, ChevronDown, ChevronUp, GripVertical, ListOrdered, MapPin, Pencil, Plus, StickyNote, Trash2 } from 'lucide-react'
import { Photo } from './Canvas'
import { Swatches } from './Dialogs'
import { albumCoverChoices, clamp, coverKey, orderAlbums, themes } from './model'
import { ItemPreview } from './MoveItemsForm'

const colors = [
  { id: 'butter', name: 'חמאה', color: '#f6e5ac' },
  { id: 'pink', name: 'ורוד', color: '#f3cedd' },
  { id: 'mint', name: 'מרווה', color: '#dee9ce' },
  { id: 'lilac', name: 'לבנדר', color: '#e5d7f4' },
]
const noteDate = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short' })
const arrowSteps = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }

function AlbumCard({ album, records, open }) {
  const theme = themes.find(entry => entry.id === album.theme) ?? themes[0]
  const pages = records.pages.filter(page => page.album_id === album.id)
  const choices = albumCoverChoices(records.items, pages)
  const coverPhoto = choices.find(photo => coverKey(photo) === album.cover_path) ?? choices[0]
  return <button className="album-card" onClick={() => open(album.id)} style={{ '--cover': theme.paper, '--cover-dark': theme.color, '--cover-ink': theme.ink }}>
    <div className="album-cover">
      {coverPhoto ? <div className="cover-photo"><Photo data={coverPhoto} /></div> : <BookHeart size={52} strokeWidth={1.15} />}
      <div className="album-binding" aria-hidden="true" />
    </div>
    <div className="album-card-body">
      <div><h2>{album.title}</h2><span>{pages.length === 1 ? 'עמוד אחד' : `${pages.length} עמודים`}</span></div>
      <span className="album-open" aria-hidden="true"><ArrowLeft size={17} /></span>
    </div>
  </button>
}

export function AlbumCoverForm({ album, items, pages, onSave, onCancel }) {
  const [selected, setSelected] = useState(album.cover_path ?? null)
  const choices = albumCoverChoices(items, pages)
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    onSave(selected)
  }}>
    {!choices.length && <p className="album-order-hint">הוסיפו תמונה לאלבום כדי לבחור אותה כתמונת נושא.</p>}
    <div className="cover-picker" aria-label="בחירת תמונת נושא">
      <button className="cover-choice cover-auto" type="button" aria-pressed={selected === null} onClick={() => setSelected(null)}>
        <BookHeart size={22} /> תמונה אוטומטית
      </button>
      {choices.map((photo, index) => {
        const key = coverKey(photo)
        return <button className="cover-choice" type="button" key={key} aria-pressed={key === selected}
          aria-label={photo.label ? `תמונה ${index + 1} · ${photo.label}` : `תמונה ${index + 1}`} onClick={() => setSelected(key)}>
          <ItemPreview data={photo} />
        </button>
      })}
    </div>
    <div className="dialog-actions">
      <button className="primary" disabled={selected === (album.cover_path ?? null)}>שמירת תמונת נושא</button>
      <button className="secondary" type="button" onClick={onCancel}>ביטול</button>
    </div>
  </form>
}

export function AlbumOrderForm({ albums, order, onSave, onCancel }) {
  const [draft, setDraft] = useState(null)
  const saved = orderAlbums(albums, order)
  const ordered = draft ? orderAlbums(albums, draft) : saved
  const changed = ordered.some((album, index) => album.id !== saved[index].id)

  function move(index, step, button) {
    const target = index + step
    if (target < 0 || target >= ordered.length) return
    const next = ordered.map(album => album.id)
    const [id] = next.splice(index, 1)
    next.splice(target, 0, id)
    setDraft(next)
    requestAnimationFrame(() => button.focus())
  }

  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    if (changed) onSave(ordered.map(album => album.id))
  }}>
    <p className="album-order-hint">השתמשו בחצים כדי להזיז אלבום למעלה או למטה.</p>
    <ol className="album-order-list" role="list">
      {ordered.map((album, index) => {
        const theme = themes.find(entry => entry.id === album.theme) ?? themes[0]
        return <li key={album.id}>
          <span className="album-order-color" style={{ '--album-color': theme.paper, '--album-ink': theme.ink }} aria-hidden="true"><BookHeart size={17} /></span>
          <span className="album-order-title" dir="auto">{album.title}</span>
          <button type="button" className="icon-button" aria-label={`העברת ${album.title} למעלה`}
            aria-disabled={index === 0} onClick={event => move(index, -1, event.currentTarget)}><ChevronUp size={20} /></button>
          <button type="button" className="icon-button" aria-label={`העברת ${album.title} למטה`}
            aria-disabled={index === ordered.length - 1} onClick={event => move(index, 1, event.currentTarget)}><ChevronDown size={20} /></button>
        </li>
      })}
    </ol>
    <div className="dialog-actions">
      <button className="primary" disabled={!changed}>שמירת הסדר</button>
      <button type="button" className="secondary" onClick={onCancel}>ביטול</button>
    </div>
  </form>
}

function Note({ note, owned, open, remove, startDrag, moveByKey, style, floating = false, ghost = false }) {
  return <article className={`shared-note note-${note.color}${floating ? ' floating-note' : ''}${ghost ? ' note-ghost' : ''}${note.width_px ? ' sized-note' : ''}`}
    style={{ ...style, '--note-width': note.width_px ? `${note.width_px}px` : undefined }}
    aria-hidden={ghost || undefined} data-note={note.id}>
    <p dir="auto">{note.body}</p>
    {!ghost && <footer>
      <div><strong>{owned ? 'אני' : note.author_name}</strong>
        <time dateTime={note.created_at}>{noteDate.format(new Date(note.created_at))}</time></div>
      {owned && <div className="note-actions">
        <button className="icon-button small note-grip" aria-label="הזזת פתק" title="גרירה או חיצים להזזת הפתק"
          onPointerDown={event => startDrag(event, note)} onKeyDown={event => moveByKey(event, note)}><GripVertical size={17} /></button>
        <button className="icon-button small" aria-label="עריכת פתק" onClick={() => open(note)}><Pencil size={14} /></button>
        <button className="icon-button small" aria-label="מחיקת פתק" onClick={() => remove(note)}><Trash2 size={15} /></button>
      </div>}
    </footer>}
  </article>
}

export function NoteForm({ note, draft, onSave }) {
  const initial = note ?? draft
  const [color, setColor] = useState(initial?.color ?? 'butter')
  const [width, setWidth] = useState(initial?.width_px ?? null)
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    const field = event.currentTarget.elements.body
    const body = field.value.trim()
    if (!body) {
      field.setCustomValidity('כתבו כמה מילים כדי לשמור את הפתק.')
      field.reportValidity()
      return
    }
    onSave({ body, color, width_px: width })
  }}>
    <label>מה תרצו לכתוב?
      <textarea name="body" rows={4} dir="auto" maxLength={600} required autoFocus defaultValue={initial?.body}
        onChange={event => event.currentTarget.setCustomValidity('')} />
    </label>
    <Swatches colors={colors} selected={color} onChange={setColor} />
    <label>גודל הפתק
      <input type="range" dir="ltr" min="150" max="560" step="5" value={width ?? 235}
        onChange={event => setWidth(Number(event.target.value))} />
    </label>
    <button className="primary submit">{note ? 'שמירת פתק' : 'בחירת מקום להדבקה'}</button>
  </form>
}

export default function Library({ records, viewerId, openAlbum, create, sortAlbums, importByPlace, openNote, deleteNote, moveNote, pending, placeNote, cancelPlacement }) {
  const surface = useRef(null)
  const notesSection = useRef(null)
  const placementButton = useRef(null)
  const drag = useRef(null)
  const [moving, setMoving] = useState(null)
  const [preview, setPreview] = useState(null)
  const albums = orderAlbums(records.albums, records.albumOrder)
  const ordered = [...records.shared_notes].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const positioned = ordered.filter(note => note.x_position != null)
  const unplaced = ordered.filter(note => note.x_position == null)
  const extraHeight = positioned.reduce((bottom, note) => Math.max(bottom, note.y_position + 360), 0)

  useEffect(() => {
    if (!pending) {
      setPreview(null)
      return
    }
    placementButton.current?.focus({ preventScroll: true })
    const escape = event => {
      if (event.key === 'Escape') cancelPlacement()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [pending, cancelPlacement])

  function noteWidth(note) {
    const width = surface.current.clientWidth
    return Math.min(width, note.width_px ?? clamp(width * .24, 176, 264))
  }

  function at(clientX, clientY, offsetX, offsetY, note) {
    const bounds = surface.current.getBoundingClientRect()
    const travel = Math.max(1, bounds.width - noteWidth(note))
    return {
      x_position: Math.round(clamp((clientX - bounds.left - offsetX) / travel, 0, 1) * 10000),
      y_position: Math.round(clamp(clientY - bounds.top - offsetY, 0, Math.min(100000, surface.current.offsetHeight - 48))),
    }
  }

  function putAtClick(event) {
    if (!pending || event.target.closest('[data-placement-controls]') || event.detail === 0) return
    event.preventDefault()
    event.stopPropagation()
    placeNote(at(event.clientX, event.clientY, noteWidth(pending) / 2, 20, pending))
  }

  function putOnBoard() {
    const rect = notesSection.current.getBoundingClientRect()
    placeNote(at(rect.right - noteWidth(pending) / 2, rect.top + 70, noteWidth(pending) / 2, 0, pending))
  }

  function startDrag(event, note) {
    if (pending || event.button !== 0) return
    const bounds = event.currentTarget.closest('article').getBoundingClientRect()
    drag.current = {
      note, pointer: event.pointerId, x: event.clientX, y: event.clientY,
      offsetX: (event.clientX - bounds.left) * noteWidth(note) / bounds.width, offsetY: event.clientY - bounds.top,
    }
    surface.current.setPointerCapture(event.pointerId)
  }

  function movePointer(event) {
    if (pending && event.pointerType === 'mouse') {
      setPreview(at(event.clientX, event.clientY, noteWidth(pending) / 2, 20, pending))
      return
    }
    const active = drag.current
    if (active?.pointer !== event.pointerId) return
    if (!active.position && Math.hypot(event.clientX - active.x, event.clientY - active.y) < 4) return
    active.position = at(event.clientX, event.clientY, active.offsetX, active.offsetY, active.note)
    setMoving({ ...active.note, ...active.position })
  }

  function finishDrag(event, cancelled) {
    const active = drag.current
    if (active?.pointer !== event.pointerId) return
    drag.current = null
    if (!cancelled && active.position) moveNote(active.note, at(event.clientX, event.clientY, active.offsetX, active.offsetY, active.note))
    setMoving(null)
  }

  function moveByKey(event, note) {
    const direction = arrowSteps[event.key]
    if (!direction || pending) return
    event.preventDefault()
    const [dx, dy] = direction
    const step = event.shiftKey ? 38 : 10
    const rect = event.currentTarget.closest('article').getBoundingClientRect()
    moveNote(note, at(rect.left + dx * step, rect.top + dy * step, 0, 0, note))
    requestAnimationFrame(() => surface.current?.querySelector(`[data-note="${CSS.escape(note.id)}"] .note-grip`)?.focus({ preventScroll: true }))
  }

  function noteTile(note, props = {}) {
    return <Note key={note.id} note={note} owned={note.author_id === viewerId} open={openNote} remove={deleteNote}
      startDrag={startDrag} moveByKey={moveByKey} {...props} />
  }

  function floatingStyle(note, active) {
    const x = note.x_position / 100
    return { left: `${x}%`, transform: `translateX(-${x}%)`, top: note.y_position, zIndex: active ? 2 : undefined }
  }

  return <main ref={surface} className={`workspace album-library${pending ? ' placing-note' : ''}`} style={{ '--notes-height': `${extraHeight}px` }}
    onClickCapture={putAtClick} onPointerMove={movePointer} onPointerLeave={() => setPreview(null)}
    onPointerUp={event => finishDrag(event, false)} onPointerCancel={event => finishDrag(event, true)}
    onLostPointerCapture={event => finishDrag(event, true)}>
    <div className="workspace-heading" id="album-gallery">
      <h1>האלבומים שלנו</h1>
      <div className="workspace-actions">
        {albums.length > 1 && <button className="secondary" onClick={sortAlbums}><ListOrdered size={17} /> סידור אלבומים</button>}
        <button className="secondary" onClick={importByPlace}><MapPin size={17} /> ייבוא לפי מקום</button>
        <button className="primary" onClick={create}><Plus size={18} /> אלבום חדש</button>
      </div>
    </div>
    {albums.length ? <div className="album-grid">{albums.map(album =>
      <AlbumCard key={album.id} album={album} records={records} open={openAlbum} />)}</div>
      : <div className="empty-library">
        <span className="empty-mark"><BookHeart size={34} strokeWidth={1.3} /></span>
        <h2>מקום לכל הרגעים שלכם</h2>
        <button className="primary" onClick={create}><Plus size={17} /> יצירת אלבום ראשון</button>
      </div>}
    <section ref={notesSection} id="shared-notes" className="shared-notes" aria-labelledby="shared-notes-title">
      <div className="notes-heading">
        <h2 id="shared-notes-title"><StickyNote size={22} strokeWidth={1.7} /> פתקים בינינו</h2>
        <button className="secondary" onClick={() => openNote()}><Plus size={17} /> פתק חדש</button>
      </div>
      {unplaced.length ? <div className="shared-notes-grid">
        {unplaced.map(note => noteTile(note, { style: moving?.id === note.id ? { opacity: 0 } : undefined }))}
      </div> : !positioned.length && <p className="empty-notes">כאן אפשר להשאיר הודעה קטנה אחד לשנייה.</p>}
    </section>
    <div className="floating-notes">
      {positioned.map(note => noteTile(note, { floating: true, style: floatingStyle(moving?.id === note.id ? moving : note, moving?.id === note.id) }))}
      {moving && moving.x_position != null && unplaced.some(note => note.id === moving.id) &&
        noteTile(moving, { floating: true, ghost: true, style: floatingStyle(moving, true) })}
      {pending && preview && noteTile({ ...pending, ...preview, id: 'placement-preview' },
        { floating: true, ghost: true, style: floatingStyle(preview, true) })}
    </div>
    {pending && <div className="note-placement-controls" data-placement-controls>
      <p role="status">בחרו מקום להדביק בו את הפתק.</p>
      <button className="secondary" ref={placementButton} onClick={putOnBoard}>הדבקה באזור הפתקים</button>
      <button className="text-action" onClick={cancelPlacement}>חזרה לעריכה</button>
    </div>}
  </main>
}
