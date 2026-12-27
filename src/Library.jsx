import React, { useState } from 'react'
import { ArrowLeft, BookHeart, MapPin, Pencil, Plus, StickyNote, Trash2 } from 'lucide-react'
import { Photo } from './Canvas'
import { Swatches } from './Dialogs'
import { themes } from './model'

const colors = [
  { id: 'butter', name: 'חמאה', color: '#f6e5ac' },
  { id: 'pink', name: 'ורוד', color: '#f3cedd' },
  { id: 'mint', name: 'מרווה', color: '#dee9ce' },
  { id: 'lilac', name: 'לבנדר', color: '#e5d7f4' },
]
const noteDate = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short' })

function AlbumCard({ album, records, open }) {
  const theme = themes.find(entry => entry.id === album.theme) ?? themes[0]
  const pages = records.pages.filter(page => page.album_id === album.id)
  const pageIds = new Set(pages.map(page => page.id))
  const coverPhoto = records.items.find(item => pageIds.has(item.page_id) && (item.data.kind === 'photo' || (item.data.kind === 'video' && item.data.path)))
  return <button className="album-card" onClick={() => open(album.id)} style={{ '--cover': theme.paper, '--cover-dark': theme.color, '--cover-ink': theme.ink }}>
    <div className="album-cover">
      {coverPhoto ? <div className="cover-photo"><Photo data={coverPhoto.data} /></div> : <BookHeart size={52} strokeWidth={1.15} />}
      <div className="album-binding" aria-hidden="true" />
    </div>
    <div className="album-card-body">
      <div><h2>{album.title}</h2><span>{pages.length === 1 ? 'עמוד אחד' : `${pages.length} עמודים`}</span></div>
      <span className="album-open" aria-hidden="true"><ArrowLeft size={17} /></span>
    </div>
  </button>
}

function Notes({ notes, viewerId, onOpen, onDelete }) {
  const ordered = [...notes].sort((a, b) => b.created_at.localeCompare(a.created_at))
  return <section id="shared-notes" className="shared-notes" aria-labelledby="shared-notes-title">
    <div className="notes-heading">
      <h2 id="shared-notes-title"><StickyNote size={22} strokeWidth={1.7} /> פתקים בינינו</h2>
      <button className="secondary" onClick={() => onOpen()}><Plus size={17} /> פתק חדש</button>
    </div>
    {ordered.length ? <div className="shared-notes-grid">
      {ordered.map(note => <article key={note.id} className={`shared-note note-${note.color}`}>
        <p dir="auto">{note.body}</p>
        <footer>
          <div><strong>{note.author_id === viewerId ? 'אני' : note.author_name}</strong>
            <time dateTime={note.created_at}>{noteDate.format(new Date(note.created_at))}</time></div>
          {note.author_id === viewerId && <div className="note-actions">
            <button className="icon-button small" aria-label="עריכת פתק" onClick={() => onOpen(note)}><Pencil size={14} /></button>
            <button className="icon-button small" aria-label="מחיקת פתק" onClick={() => onDelete(note)}><Trash2 size={15} /></button>
          </div>}
        </footer>
      </article>)}
    </div> : <p className="empty-notes">כאן אפשר להשאיר הודעה קטנה אחד לשנייה.</p>}
  </section>
}

export function NoteForm({ note, onSave }) {
  const [color, setColor] = useState(note?.color ?? 'butter')
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    const field = event.currentTarget.elements.body
    const body = field.value.trim()
    if (!body) {
      field.setCustomValidity('כתבו כמה מילים כדי לשמור את הפתק.')
      field.reportValidity()
      return
    }
    onSave({ body, color })
  }}>
    <label>מה תרצו לכתוב?
      <textarea name="body" rows={4} dir="auto" maxLength={600} required autoFocus defaultValue={note?.body}
        onChange={event => event.currentTarget.setCustomValidity('')} />
    </label>
    <Swatches colors={colors} selected={color} onChange={setColor} />
    <button className="primary submit">שמירת פתק</button>
  </form>
}

export default function Library({ records, viewerId, openAlbum, create, importByPlace, openNote, deleteNote }) {
  return <main className="workspace album-library">
    <div className="workspace-heading" id="album-gallery">
      <h1>האלבומים שלנו</h1>
      <div className="workspace-actions">
        <button className="secondary" onClick={importByPlace}><MapPin size={17} /> ייבוא לפי מקום</button>
        <button className="primary" onClick={create}><Plus size={18} /> אלבום חדש</button>
      </div>
    </div>
    {records.albums.length ? <div className="album-grid">{records.albums.map(album =>
      <AlbumCard key={album.id} album={album} records={records} open={openAlbum} />)}</div>
      : <div className="empty-library">
        <span className="empty-mark"><BookHeart size={34} strokeWidth={1.3} /></span>
        <h2>מקום לכל הרגעים שלכם</h2>
        <button className="primary" onClick={create}><Plus size={17} /> יצירת אלבום ראשון</button>
      </div>}
    <Notes notes={records.shared_notes} viewerId={viewerId} onOpen={openNote} onDelete={deleteNote} />
  </main>
}
