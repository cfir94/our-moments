import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpToLine, BookHeart, BookOpen, Check, ChevronDown, ChevronLeft,
  ChevronRight, Cloud, CloudOff, Heart, ImagePlus, Layers2, LockKeyhole, LogOut, MapPin, MoreHorizontal,
  Move, NotebookPen, Pencil, PencilLine, Plus, Sparkles, StickyNote, Trash2, Type,
} from 'lucide-react'
import Canvas, { Photo } from './Canvas'
import ImportDialog from './ImportDialog'
import { DrawingTools } from './Drawing'
import { inks, makeDrawing } from './drawing'
import { AlbumForm, Dialog, ItemForm, Login, PageForm, StickerPicker, Swatches } from './Dialogs'
import { demoTitle, itemNames, newItem, themes } from './model'
import { prepareImage, removePhoto, savePhoto, supabase } from './storage'
import { useScrapbook } from './useScrapbook'

const tools = [
  { kind: 'photo', label: 'תמונה', icon: ImagePlus },
  { kind: 'text', label: 'טקסט', icon: Type },
  { kind: 'note', label: 'פתקית', icon: StickyNote },
  { kind: 'sticker', label: 'סטיקר', icon: Sparkles },
  { kind: 'drawing', label: 'ציור', icon: PencilLine },
]

function Thumb({ items, theme }) {
  const photos = items.filter(item => item.data.kind === 'photo').slice(0, 2)
  const hasNote = items.some(item => item.data.kind === 'note')
  return <span className="page-thumb" style={{ '--thumb-paper': theme.paper }}>
    {photos.map(({ id, data }) => <span className="mini-photo" key={id}><Photo data={data} /></span>)}
    {hasNote && <span className="mini-note" />}
    {!photos.length && !hasNote && <BookOpen size={16} strokeWidth={1.35} />}
  </span>
}

function Header({ title, view, go, user, people }) {
  const [account, setAccount] = useState(false)
  return <header className="site-header">
    <div className="header-content">
      <button className="brand" onClick={() => go('editor')}>
        <span className="brand-mark"><BookHeart size={23} strokeWidth={1.65} /></span>
        <span>{title}</span>
      </button>
      <nav className="main-nav" aria-label="ניווט ראשי">
        <button className={view === 'editor' ? 'current' : ''} aria-current={view === 'editor' ? 'page' : undefined} onClick={() => go('editor')}><BookOpen size={16} /> האלבום</button>
        <button className={view === 'albums' ? 'current' : ''} aria-current={view === 'albums' ? 'page' : undefined} onClick={() => go('albums')}><Layers2 size={16} /> האלבומים שלנו</button>
      </nav>
      <div className="account-wrap">
        <button className="account" aria-label="המרחב המשותף" aria-expanded={account} onClick={() => setAccount(!account)}>
          <span className="avatar-stack">{people.slice(0, 2).map((name, index) => <span key={`${name}-${index}`} className="avatar" title={name}>{name[0]}</span>)}</span>
          <ChevronDown size={14} />
        </button>
        {account && <div className="account-menu">
          <div><LockKeyhole size={15} /> {user ? 'אלבום משותף פרטי' : 'תצוגת הדגמה מקומית'}</div>
          {user && <button onClick={() => supabase.auth.signOut()}><LogOut size={15} /> יציאה מהחשבון</button>}
        </div>}
      </div>
    </div>
  </header>
}

function Sidebar({ album, albums, pages, page, records, theme, chooseAlbum, choosePage, setModal, setTheme }) {
  return <aside className="sidebar">
    <div className="sidebar-top">
      <div className="sidebar-heading"><h2><BookOpen size={18} /> האלבום שלנו</h2><button className="icon-button small" title="עריכת האלבום" aria-label="עריכת האלבום" onClick={() => setModal({ type: 'album', album })}><MoreHorizontal size={19} /></button></div>
      <div className="album-select">
        <select value={album.id} aria-label="בחירת אלבום" onChange={event => chooseAlbum(event.target.value)}>
          {albums.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <ChevronDown size={15} aria-hidden="true" />
      </div>
    </div>
    <div className="sidebar-pages">
      <div className="sidebar-heading"><h2>עמודי האלבום</h2><button className="icon-button small" title="הוספת עמוד" aria-label="הוספת עמוד" onClick={() => setModal({ type: 'page' })}><Plus size={18} /></button></div>
      <div className="page-list">
        {pages.map((entry, index) => <button key={entry.id} className={entry.id === page?.id ? 'current' : ''} onClick={() => choosePage(entry.id)}
          aria-current={entry.id === page?.id ? 'page' : undefined}>
          <Thumb theme={theme} items={records.items.filter(item => item.page_id === entry.id)} />
          <span className="page-name"><strong>{entry.title}</strong><small>עמוד {index + 1}</small></span>
          {entry.id === page?.id && <span className="current-dot" />}
        </button>)}
      </div>
      <button className="add-page" onClick={() => setModal({ type: 'page' })}><Plus size={15} /> הוספת עמוד</button>
    </div>
    <div className="sidebar-colors">
      <h2>צבע האלבום</h2>
      <Swatches selected={theme.id} onChange={setTheme} />
    </div>
  </aside>
}

function AlbumList({ albums, records, open, create, importByPlace }) {
  return <main className="workspace album-library">
    <div className="workspace-heading">
      <div><div className="heading-kicker"><BookOpen size={14} /> הספרייה שלנו</div><h1>האלבומים שלנו</h1></div>
      <div className="workspace-actions">
        <button className="secondary" onClick={importByPlace}><MapPin size={17} /> ייבוא לפי מקום</button>
        <button className="primary" onClick={create}><Plus size={18} /> אלבום חדש</button>
      </div>
    </div>
    {albums.length ? <div className="album-grid">{albums.map(album => {
      const theme = themes.find(entry => entry.id === album.theme) ?? themes[0]
      const pages = records.pages.filter(page => page.album_id === album.id)
      const pageIds = new Set(pages.map(page => page.id))
      const firstPhoto = records.items.find(item => pageIds.has(item.page_id) && item.data.kind === 'photo')
      return <button key={album.id} className="album-card" onClick={() => open(album.id)}>
        <div className="album-cover" style={{ '--cover': theme.paper }}>
          {firstPhoto ? <div className="cover-polaroid"><Photo data={firstPhoto.data} /></div> : <BookHeart size={49} strokeWidth={1.1} />}
        </div>
        <div className="album-card-body"><h2>{album.title}</h2><span>{pages.length} עמודים</span></div>
      </button>
    })}</div> : <div className="empty-library">
      <span className="empty-mark"><BookHeart size={34} strokeWidth={1.3} /></span>
      <h2>מקום לכל הרגעים שלכם</h2>
      <button className="primary" onClick={create}><Plus size={17} /> יצירת אלבום ראשון</button>
    </div>}
  </main>
}

function Scrapbook({ user }) {
  const [toast, setToast] = useState('')
  const toastTimer = useRef(null)
  const notify = useCallback(message => {
    clearTimeout(toastTimer.current)
    setToast(message)
    toastTimer.current = setTimeout(() => setToast(''), 3600)
  }, [])
  const book = useScrapbook(user, notify)
  const [view, setView] = useState('editor')
  const [albumId, setAlbumId] = useState(null)
  const [pageId, setPageId] = useState(null)
  const [selected, setSelected] = useState(null)
  const [modal, setModal] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [brush, setBrush] = useState({ tool: 'pen', color: inks[0].value, lineWidth: 6, penOnly: false })
  const [drawnHere, setDrawnHere] = useState([])
  const fileInput = useRef(null)
  const { records, status, saving } = book
  const album = records.albums.find(entry => entry.id === albumId) ?? records.albums[0]
  const pages = records.pages.filter(entry => entry.album_id === album?.id).sort((a, b) => a.position - b.position)
  const page = pages.find(entry => entry.id === pageId) ?? pages[0]
  const pageIndex = pages.findIndex(entry => entry.id === page?.id)
  const items = records.items.filter(item => item.page_id === page?.id)
  const selectedItem = items.find(item => item.id === selected)
  const lastDrawing = drawnHere.findLast(id => items.some(item => item.id === id))
  const theme = themes.find(option => option.id === album?.theme) ?? themes[0]
  const title = records.title ?? demoTitle
  const people = records.people ?? (import.meta.env.VITE_DEMO_PRIVATE_TITLE ? ['שירה', 'כפיר'] : ['אור', 'גל'])

  useEffect(() => { document.title = title }, [title])
  const close = () => setModal(null)
  const doChange = promise => promise.catch(() => {})
  function chooseAlbum(id) {
    setDrawing(false)
    setAlbumId(id)
    setPageId(null)
    setSelected(null)
    setView('editor')
  }
  function choosePage(id) {
    setDrawing(false)
    setPageId(id)
    setSelected(null)
  }
  function saveAlbum(values) {
    if (modal.album) doChange(book.update('albums', modal.album.id, values))
    else {
      const id = crypto.randomUUID()
      const nextPage = { id: crypto.randomUUID(), album_id: id, title: 'עמוד ראשון', position: 1 }
      doChange(book.createAlbum({ id, ...values, created_at: new Date().toISOString() }, nextPage))
      chooseAlbum(id)
      choosePage(nextPage.id)
    }
    close()
  }
  function savePage(name) {
    if (modal.page) doChange(book.update('pages', modal.page.id, { title: name }))
    else {
      const next = { id: crypto.randomUUID(), album_id: album.id, title: name, position: Math.max(0, ...pages.map(entry => entry.position)) + 1 }
      doChange(book.insert('pages', next))
      choosePage(next.id)
    }
    close()
  }
  function addItem(kind, extra) {
    const item = newItem(kind, page.id, items, extra)
    doChange(book.insert('items', item))
    setSelected(item.id)
    return item
  }
  function action(kind) {
    if (kind === 'drawing') {
      setSelected(null)
      setDrawing(!drawing)
      return
    }
    setDrawing(false)
    if (kind === 'photo') setModal({ type: 'upload' })
    if (kind === 'sticker') setModal({ type: 'stickers' })
    if (kind === 'note' || kind === 'text') {
      setModal({ type: 'item', item: newItem(kind, page.id, items), isNew: true })
    }
  }
  function saveDrawing(stroke) {
    const item = makeDrawing(page.id, items, stroke)
    setDrawnHere(previous => [...previous, item.id])
    doChange(book.insert('items', item))
  }
  function eraseDrawings(ids) {
    const removing = new Set(ids)
    setDrawnHere(previous => previous.filter(id => !removing.has(id)))
    doChange(book.removeDrawings(ids))
  }
  function edit(item) {
    setSelected(item.id)
    setModal({ type: 'item', item })
  }
  function saveItem(changes) {
    if (modal.isNew) {
      const item = { ...modal.item, data: { ...modal.item.data, ...changes } }
      doChange(book.insert('items', item))
      setSelected(item.id)
    } else doChange(book.updateItem(modal.item.id, changes))
    close()
  }
  async function deleteItem(item) {
    setSelected(null)
    close()
    try {
      await book.remove('items', item.id)
      await removePhoto(item.data.path)
    } catch {
      notify('המחיקה לא הושלמה.')
    }
  }
  async function upload(files) {
    if (!page || !files.length || uploading) return
    setUploading(true)
    close()
    const nextItems = [...items]
    let failures = 0
    let lastId
    for (const file of files) {
      let path
      try {
        path = await savePhoto(await prepareImage(file), user)
        const item = newItem('photo', page.id, nextItems, { path })
        await book.insert('items', item)
        nextItems.push(item)
        lastId = item.id
      } catch {
        failures++
        if (path) await removePhoto(path).catch(() => {})
      }
    }
    setUploading(false)
    if (lastId) setSelected(lastId)
    if (failures) notify(failures === 1 ? 'תמונה אחת לא הועלתה. בדקו את הקובץ ונסו שוב.' : `${failures} תמונות לא הועלו.`)
    else notify(files.length === 1 ? 'התמונה נוספה לעמוד' : `${files.length} תמונות נוספו לעמוד`)
  }
  function pickFiles() {
    close()
    fileInput.current.click()
  }

  if (status === 'denied') return <Login denied onSignOut={() => supabase.auth.signOut()} />
  if (status === 'loading') return <div className="app-state"><BookHeart size={34} /> <p>פותחים את האלבום…</p></div>
  if (status === 'error') return <div className="app-state"><CloudOff size={32} /><p>לא הצלחנו לפתוח את האלבום.</p><button className="secondary" onClick={book.refresh}>ניסיון נוסף</button>{user && <button className="text-action" onClick={() => supabase.auth.signOut()}>יציאה</button>}</div>

  return <>
    <Header title={title} view={view} go={setView} user={user} people={people} />
    {view === 'albums' || !album
      ? <AlbumList albums={records.albums} records={records} open={chooseAlbum} create={() => setModal({ type: 'album' })} importByPlace={() => setModal({ type: 'import' })} />
      : <main className="workspace">
        <div className="workspace-heading">
          <div>
            <button className="heading-kicker back-link" onClick={() => setView('albums')}><ArrowRight size={14} /> האלבומים שלנו</button>
            <h1>{album.title}<button className="heading-pencil icon-button" onClick={() => setModal({ type: 'album', album })} aria-label="עריכת פרטי אלבום"><Pencil size={17} /></button></h1>
            {album.description && <p>{album.description}</p>}
          </div>
          <button className="primary" onClick={() => setModal({ type: 'album' })}><Plus size={18} /> אלבום חדש</button>
        </div>
        <div className="editor-layout">
          <Sidebar album={album} albums={records.albums} pages={pages} page={page} records={records} theme={theme}
            chooseAlbum={chooseAlbum} choosePage={choosePage} setModal={setModal} setTheme={value => doChange(book.update('albums', album.id, { theme: value }))} />
          {page ? <section className="editor" aria-label="עורך עמוד">
            <div className="editor-top">
              <div className="editor-title"><h2>{page.title}</h2><button className="icon-button small" title="עריכת שם העמוד" aria-label="עריכת שם העמוד" onClick={() => setModal({ type: 'page', page })}><Pencil size={14} /></button></div>
              <div className="save-status" aria-live="polite">
                {status === 'offline' ? <><CloudOff size={16} /> אין חיבור</> : saving || uploading ? <><Cloud size={16} /> {uploading ? 'מעלים תמונות…' : 'שומרים…'}</> : <><Check size={16} /> {user ? 'כל השינויים נשמרו' : 'נשמר במכשיר הזה'}</>}
              </div>
            </div>
            <div className="editor-board" style={{ '--paper': theme.paper, '--paper-dot': theme.ink }}>
              <div className="toolbar" aria-label="הוספת פריטים">
                {tools.map(({ kind, label, icon: Icon }) => <button key={kind} disabled={kind === 'photo' && uploading} onClick={() => action(kind)} aria-pressed={kind === 'drawing' ? drawing : undefined} className={`tool-button tool-${kind}`}><Icon size={17} strokeWidth={1.75} /> {label}</button>)}
              </div>
              {drawing && <DrawingTools settings={brush} update={patch => setBrush(current => ({ ...current, ...patch }))}
                canUndo={Boolean(lastDrawing)} undo={() => eraseDrawings([lastDrawing])} finish={() => setDrawing(false)} />}
              <Canvas items={items} selected={selected} onSelect={setSelected} pageId={page.id}
                onChange={(id, patch) => doChange(book.updateItem(id, patch))} onEdit={edit} onUpload={() => action('photo')} onDrop={upload}
                drawing={drawing ? brush : null} onDraw={saveDrawing} onErase={eraseDrawings} />
            </div>
            <div className="editor-bottom">
              {selectedItem ? <div className="selection-tools" aria-label="עריכת פריט">
                <button className="icon-button small" onClick={() => edit(selectedItem)} title="עריכה" aria-label="עריכת פריט"><Pencil size={16} /></button>
                <button className="icon-button small" onClick={() => doChange(book.updateItem(selected, { z: Math.max(...items.map(item => item.data.z)) + 1 }))} title="העברה קדימה" aria-label="העברה קדימה"><ArrowUpToLine size={16} /></button>
                <button className="icon-button small" onClick={() => doChange(book.updateItem(selected, { z: Math.min(...items.map(item => item.data.z)) - 1 }))} title="העברה אחורה" aria-label="העברה אחורה"><ArrowDownToLine size={16} /></button>
                <button className="icon-button small" onClick={() => setModal({ type: 'delete', item: selectedItem })} title="מחיקה" aria-label="מחיקת פריט"><Trash2 size={16} /></button>
              </div> : <span className="canvas-tip">{drawing ? <><PencilLine size={14} /> אפשר לצייר ישר על העמוד</> : <><Move size={14} /> גררו פריטים כדי לסדר את העמוד</>}</span>}
              <div className="pagination">
                <button className="icon-button small" disabled={pageIndex < 1} aria-label="העמוד הקודם" onClick={() => choosePage(pages[pageIndex - 1].id)}><ChevronRight size={19} /></button>
                <span>עמוד {pageIndex + 1} מתוך {pages.length}</span>
                <button className="icon-button small" disabled={pageIndex >= pages.length - 1} aria-label="העמוד הבא" onClick={() => choosePage(pages[pageIndex + 1].id)}><ChevronLeft size={19} /></button>
              </div>
            </div>
          </section> : <div className="empty-library"><NotebookPen size={30} /><button className="primary" onClick={() => setModal({ type: 'page' })}>הוספת עמוד</button></div>}
        </div>
        <footer className="site-footer"><Heart size={13} /> {title}</footer>
      </main>}
    <input ref={fileInput} type="file" hidden accept="image/*" multiple onChange={event => {
      const files = [...event.currentTarget.files]
      event.currentTarget.value = ''
      upload(files)
    }} />
    {modal?.type === 'album' && <Dialog title={modal.album ? 'עריכת אלבום' : 'אלבום חדש'} onClose={close}><AlbumForm album={modal.album} onSave={saveAlbum} /></Dialog>}
    {modal?.type === 'page' && <Dialog title={modal.page ? 'עריכת עמוד' : 'עמוד חדש'} onClose={close}><PageForm page={modal.page} onSave={savePage} /></Dialog>}
    {modal?.type === 'stickers' && <Dialog title="מה נדביק בעמוד?" onClose={close}><StickerPicker onPick={text => { addItem('sticker', { text }); close() }} /></Dialog>}
    {modal?.type === 'upload' && <Dialog title="הוספת תמונות" onClose={close}>
      <button className="upload-area" onClick={pickFiles}><ImagePlus size={32} strokeWidth={1.5} /><strong>בחירת תמונות מהמכשיר</strong><span>אפשר לבחור כמה תמונות יחד</span></button>
      <button className="text-action import-link" onClick={() => setModal({ type: 'import' })}><MapPin size={16} /> ייבוא לפי מקום</button>
    </Dialog>}
    {modal?.type === 'import' && <ImportDialog book={book} user={user} onClose={close} onOpenAlbum={chooseAlbum} />}
    {modal?.type === 'item' && <Dialog title={modal.isNew ? `הוספת ${itemNames[modal.item.data.kind]}` : `עריכת ${itemNames[modal.item.data.kind]}`} wide={modal.item.data.kind === 'photo'} onClose={close}>
      <ItemForm item={modal.item} onSave={saveItem} onDelete={modal.isNew ? null : () => setModal({ type: 'delete', item: modal.item })} />
    </Dialog>}
    {modal?.type === 'delete' && <Dialog title="להסיר את הפריט מהעמוד?" onClose={close}><div className="dialog-actions">
      <button className="primary" onClick={() => deleteItem(modal.item)}>הסרה</button><button className="secondary" onClick={close}>ביטול</button>
    </div></Dialog>}
    {toast && <div className="toast" role="status">{toast}</div>}
  </>
}

export default function App() {
  const [session, setSession] = useState(supabase ? undefined : null)
  useEffect(() => {
    if (!supabase) return
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, current) => setSession(current))
    return () => subscription.unsubscribe()
  }, [])
  if (session === undefined) return <div className="app-state"><BookHeart size={34} /><p>פותחים את האלבום…</p></div>
  if (supabase && !session) return <Login />
  return <Scrapbook key={session?.user.id ?? 'local'} user={session?.user} />
}
