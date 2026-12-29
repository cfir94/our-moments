import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDownToLine, ArrowRight, ArrowUpToLine, BookHeart, Check, ChevronDown, ChevronLeft, ClipboardList,
  ChevronRight, Cloud, CloudOff, ImagePlus, Images, Layers2, LockKeyhole, LogOut, MapPin,
  NotebookPen, Palette, Pencil, PencilLine, Plus, Sparkles, StickyNote, Trash2, Type, Video,
} from 'lucide-react'
import Canvas, { useMediaSource } from './Canvas'
import { photoFrame } from './photoEdits'
import PhotoViewer from './PhotoViewer'
import AlbumMusic, { MusicSettings } from './AlbumMusic'
import AlbumDownload from './AlbumDownload'
import MoveItemsForm from './MoveItemsForm'
import PageBackgroundForm from './PageBackground'
import Library, { AlbumCoverForm, AlbumOrderForm, NoteForm } from './Library'
import ImportDialog from './ImportDialog'
import { DrawingTools } from './Drawing'
import { inks, makeDrawing } from './drawing'
import { AlbumForm, Dialog, ItemForm, Login, PageForm, StickerPicker } from './Dialogs'
import { albumPhotoSequence, clamp, demoTitle, itemNames, maxCarouselPhotos, newItem, pagePaper, width } from './model'
import {
  MusicFileError, prepareImage, privateIcon, removeAlbumMusic, removeAppIcon, removePhoto, removePhotos,
  removeVideo, saveAlbumMusic, saveAppIcon, savePhoto, saveVideo, supabase,
} from './storage'
import { prepareVideoUpload, previewVideo, videoAccept, videoCompressionThreshold, videoFormat, VideoSizeError } from './video'
import { useScrapbook } from './useScrapbook'
import { useAlbumViewControls } from './useAlbumViewControls'
import { newPageTarget } from './usePageTransfer'
import { clearInstallIcons, useInstallIcon } from './useInstallIcon'

const tools = [
  { kind: 'photo', label: 'תמונה', icon: ImagePlus },
  { kind: 'carousel', label: 'קרוסלה', icon: Images },
  { kind: 'video', label: 'סרטון', icon: Video },
  { kind: 'text', label: 'טקסט', icon: Type },
  { kind: 'note', label: 'פתקית', icon: StickyNote },
  { kind: 'sticker', label: 'סטיקר', icon: Sparkles },
  { kind: 'drawing', label: 'ציור', icon: PencilLine },
]

function Header({ title, view, go, user, people, icon, savingIcon, chooseIcon }) {
  const [account, setAccount] = useState(false)
  return <header className={`site-header ${view === 'editor' ? 'inside-album' : ''}`}>
    <div className="header-content">
      <button className="brand" onClick={go}>
        <span className="brand-mark">{icon ? <img src={icon} alt="" /> : <BookHeart size={23} strokeWidth={1.65} />}</span>
        <span>{title}</span>
      </button>
      {view !== 'editor' && <nav className="main-nav" aria-label="ניווט ראשי">
        <button className="current" onClick={go}><Layers2 size={16} /> האלבומים שלנו</button>
        <button onClick={() => document.getElementById('shared-notes')?.scrollIntoView()}><StickyNote size={16} /> פתקים בינינו</button>
      </nav>}
      <div className="account-wrap">
        <button className="account" aria-label="המרחב המשותף" aria-expanded={account} onClick={() => setAccount(!account)}>
          <span className="avatar-stack">{people.slice(0, 2).map((name, index) => <span key={`${name}-${index}`} className="avatar" title={name}>{name[0]}</span>)}</span>
          <ChevronDown size={14} />
        </button>
        {account && <div className="account-menu">
          <div><LockKeyhole size={15} /> {user ? 'אלבום משותף פרטי' : 'תצוגת הדגמה מקומית'}</div>
          <button disabled={savingIcon} onClick={() => { chooseIcon(); setAccount(false) }}><ImagePlus size={15} /> תמונת האפליקציה</button>
          {user && <button onClick={() => supabase.auth.signOut()}><LogOut size={15} /> יציאה מהחשבון</button>}
        </div>}
      </div>
    </div>
  </header>
}

function PageNavigation({ pages, page, pageIndex, choosePage, setModal, editing }) {
  return <div className="page-navigation" aria-label="עמודי האלבום">
    <button className="icon-button" disabled={pageIndex < 1} aria-label="העמוד הקודם" onClick={() => choosePage(pages[pageIndex - 1].id)}><ChevronRight size={20} /></button>
    <label className="page-select">
      <select value={page.id} aria-label="בחירת עמוד" onChange={event => choosePage(event.target.value)}>
        {pages.map(entry => <option value={entry.id} key={entry.id}>{entry.title}</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </label>
    <span className="page-count">{pageIndex + 1} / {pages.length}</span>
    <button className="icon-button" disabled={pageIndex >= pages.length - 1} aria-label="העמוד הבא" onClick={() => choosePage(pages[pageIndex + 1].id)}><ChevronLeft size={20} /></button>
    {editing && <><button className="icon-button" title="עריכת שם העמוד" aria-label="עריכת שם העמוד" onClick={() => setModal({ type: 'page', page })}><Pencil size={16} /></button>
    <button className="icon-button page-add" title="הוספת עמוד" aria-label="הוספת עמוד" onClick={() => setModal({ type: 'page' })}><Plus size={19} /></button></>}
  </div>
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
  const [view, setView] = useState('albums')
  const [albumId, setAlbumId] = useState(null)
  const [pageId, setPageId] = useState(null)
  const [pageMotion, setPageMotion] = useState(null)
  const [selected, setSelected] = useState(null)
  const [modal, setModal] = useState(null)
  const [pendingNote, setPendingNote] = useState(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(null)
  const [carouselProgress, setCarouselProgress] = useState(null)
  const [savingIcon, setSavingIcon] = useState(false)
  const [savingMusic, setSavingMusic] = useState(false)
  const [compressing, setCompressing] = useState(false)
  const [drawing, setDrawing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [viewer, setViewer] = useState(null)
  const [brush, setBrush] = useState({ tool: 'pen', color: inks[0].value, lineWidth: 6, penOnly: false })
  const [drawnHere, setDrawnHere] = useState([])
  const fileInput = useRef(null)
  const iconInput = useRef(null)
  const fileIntent = useRef('photo')
  const paper = useRef(null)
  const toolArea = useRef(null)
  const fadeMusic = useRef(null)
  const leavingAlbum = useRef(false)
  const viewPencilButton = useRef(null)
  const finishEditButton = useRef(null)
  const { records, status, saving } = book
  const iconSource = useMediaSource(records.iconPath, privateIcon, 540000)?.url
  const icon = useInstallIcon(iconSource, records.iconPath, user?.id)
  const album = records.albums.find(entry => entry.id === albumId) ?? records.albums[0]
  const pages = records.pages.filter(entry => entry.album_id === album?.id).sort((a, b) => a.position - b.position)
  const page = pages.find(entry => entry.id === pageId) ?? pages[0]
  const pageIndex = pages.findIndex(entry => entry.id === page?.id)
  const nextPagePosition = Math.max(0, ...pages.map(entry => entry.position)) + 1
  const albumPageIds = new Set(pages.map(entry => entry.id))
  const albumItems = records.items.filter(item => albumPageIds.has(item.page_id))
  const items = albumItems.filter(item => item.page_id === page?.id)
  const selectedItem = items.find(item => item.id === selected)
  const lastDrawing = drawnHere.findLast(id => items.some(item => item.id === id))
  const title = records.title ?? demoTitle
  const people = records.people ?? (import.meta.env.VITE_DEMO_PRIVATE_TITLE ? ['שירה', 'כפיר'] : ['אור', 'גל'])
  const viewingAlbum = view === 'editor' && !!album && !editing
  const { input: viewInput, handlers: viewHandlers } = useAlbumViewControls(viewingAlbum && !viewer && !modal, page?.id, step => {
    const next = pages[pageIndex + step]
    if (next) choosePage(next.id)
  })

  useEffect(() => { document.title = title }, [title])
  const close = () => setModal(null)
  const doChange = promise => promise.catch(() => {})
  const viewerId = user?.id ?? 'local'
  async function goHome() {
    if (leavingAlbum.current) return
    const fade = fadeMusic.current?.()
    if (fade) {
      leavingAlbum.current = true
      await fade
      leavingAlbum.current = false
    }
    setEditing(false)
    setDrawing(false)
    setViewer(null)
    setView('albums')
    window.scrollTo(0, 0)
  }
  function chooseAlbum(id) {
    setEditing(false)
    setDrawing(false)
    setAlbumId(id)
    setPageId(null)
    setPageMotion(null)
    setSelected(null)
    setView('editor')
    window.scrollTo(0, 0)
  }
  function toggleEditing(event) {
    setEditing(value => !value)
    setDrawing(false)
    setSelected(null)
    setPageMotion(null)
    if (event.detail === 0) {
      const button = editing ? viewPencilButton : finishEditButton
      requestAnimationFrame(() => button.current?.focus({ preventScroll: true }))
    }
  }
  function choosePage(id) {
    const nextIndex = pages.findIndex(entry => entry.id === id)
    setPageMotion(viewingAlbum && nextIndex >= 0 && id !== page?.id ? { id, step: nextIndex > pageIndex ? 1 : -1 } : null)
    setDrawing(false)
    setPageId(id)
    setSelected(null)
    window.scrollTo(0, 0)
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
      const next = { id: crypto.randomUUID(), album_id: album.id, title: name, position: nextPagePosition }
      doChange(book.insert('pages', next))
      choosePage(next.id)
    }
    close()
  }
  async function moveItems(ids, destination, newTitle) {
    const newPage = destination ? null : { id: crypto.randomUUID(), album_id: album.id, title: newTitle, position: nextPagePosition }
    close()
    setSelected(null)
    try {
      await book.moveItems(page.id, destination ?? newPage.id, ids, newPage)
      notify(ids.length === 1 ? 'הפריט הועבר לעמוד היעד' : `${ids.length} פריטים הועברו לעמוד היעד`)
    } catch {
      notify('ההעברה לא נשמרה. נסו לבחור שוב את הפריטים.')
    }
  }
  function placeItemOnPage(item, target, position) {
    const newPage = target === newPageTarget ? {
      id: crypto.randomUUID(), album_id: album.id, title: `עמוד ${nextPagePosition}`, position: nextPagePosition,
    } : null
    const destination = newPage?.id ?? target
    const saving = book.moveItemAt(item, destination, position, newPage)
    setPageId(destination)
    setSelected(item.id)
    saving.then(() => notify('הפריט הועבר לעמוד היעד')).catch(() => {
      setPageId(current => current === destination ? item.page_id : current)
      notify('ההעברה לא נשמרה. אפשר לנסות שוב.')
    })
  }
  function mergePhotos(dragged, target) {
    setSelected(target.id)
    doChange(book.mergePhotos(dragged, target).then(() => notify('התמונות אוחדו לקרוסלה')))
  }
  async function uploadMusic(file, target) {
    if (savingMusic) return
    setSavingMusic(true)
    let path
    try {
      path = await saveAlbumMusic(file, user)
      const name = file.name.replace(/\.mp3$/i, '').trim().slice(0, 120) || 'מוזיקת האלבום'
      await book.update('albums', target.id, { music_path: path, music_title: name })
      setModal(current => current?.type === 'music' && current.albumId === target.id ? null : current)
      notify('המוזיקה נוספה לאלבום')
      await removeAlbumMusic(target.music_path).catch(() => {})
    } catch (error) {
      if (path && /^[0-9A-Z]{5}$/.test(error?.code)) await removeAlbumMusic(path).catch(() => {})
      notify(error instanceof MusicFileError ? error.message : 'המוזיקה לא נשמרה. אפשר לנסות שוב.')
    } finally {
      setSavingMusic(false)
    }
  }
  async function removeMusic(target) {
    close()
    try {
      await book.update('albums', target.id, { music_path: null, music_title: null })
      await removeAlbumMusic(target.music_path).catch(() => {})
      notify('המוזיקה הוסרה מהאלבום')
    } catch {
      notify('לא הצלחנו להסיר את המוזיקה.')
    }
  }
  function makeItem(kind, extra, neighbors = items) {
    const item = newItem(kind, page.id, neighbors, extra)
    const bounds = paper.current?.getBoundingClientRect()
    if (bounds?.width && bounds.height) {
      const top = Math.max(bounds.top, toolArea.current?.getBoundingClientRect().bottom ?? 0)
      const bottom = Math.min(bounds.bottom, window.innerHeight)
      const scale = bounds.width / width
      if (top < bottom) {
        const center = ((top + bottom) / 2 - bounds.top) / scale
        item.data.y = Math.round(clamp(center - item.data.h / 2 + (neighbors.length % 5) * 18, 0, bounds.height / scale - item.data.h))
      }
    }
    return item
  }
  function addItem(kind, extra) {
    const item = makeItem(kind, extra)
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
    if (['photo', 'video', 'carousel'].includes(kind)) setModal({ type: 'upload', kind })
    if (kind === 'sticker') setModal({ type: 'stickers' })
    if (kind === 'note' || kind === 'text') {
      setModal({ type: 'item', item: makeItem(kind), isNew: true })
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
  async function saveVideoPoster(item, changes, poster) {
    let path
    try {
      const { image } = await prepareImage(poster)
      path = await savePhoto(image, user)
      await book.updateItem(item.id, { ...changes, path, posterChecked: true })
    } catch (error) {
      if (path && /^[0-9A-Z]{5}$/.test(error?.code)) await removePhoto(path).catch(() => {})
      throw error
    }
    setModal(current => current?.type === 'item' && current.item.id === item.id ? null : current)
    notify('התמונה המקדימה נשמרה')
    if (!records.albums.some(album => album.cover_path === item.data.path)) {
      await removePhoto(item.data.path).catch(() => {})
    }
  }
  function saveItem(changes, poster) {
    if (poster) return saveVideoPoster(modal.item, changes, poster)
    if (modal.isNew) {
      const item = { ...modal.item, data: { ...modal.item.data, ...changes } }
      doChange(book.insert('items', item))
      setSelected(item.id)
    } else doChange(book.updateItem(modal.item.id, changes))
    close()
  }
  async function extractPhotos(target, changes, indices) {
    const [first] = await book.extractPhotos(target, changes, indices)
    setModal(current => current?.type === 'item' && current.item.id === target.id ? null : current)
    setSelected(first.id)
    requestAnimationFrame(() => paper.current?.querySelector(`[data-item="${first.id}"]`)?.scrollIntoView({
      block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    }))
    notify(indices.length === 1 ? 'התמונה הוצאה לעמוד' : 'התמונות הוצאו לעמוד')
  }
  async function deleteItem(item) {
    setSelected(null)
    close()
    try {
      await book.remove('items', item.id, item.data)
      const photoPaths = data => data.kind === 'carousel' ? data.slides.map(slide => slide.path) : [data.path]
      const kept = new Set([
        ...records.albums.map(entry => entry.cover_path),
        ...records.items.filter(row => row.id !== item.id).flatMap(row => photoPaths(row.data)),
      ])
      await Promise.all([removePhotos(photoPaths(item.data).filter(path => !kept.has(path))), removeVideo(item.data.videoPath)])
    } catch {
      notify('המחיקה לא הושלמה.')
    }
  }
  async function uploadCarousel(files) {
    if (!editing || !page || !files.length || uploading) return
    close()
    if (files.length < 2 || files.length > maxCarouselPhotos) {
      notify(`בחרו בין 2 ל־${maxCarouselPhotos} תמונות לקרוסלה.`)
      return
    }
    clearTimeout(toastTimer.current)
    setToast('')
    setUploading(true)
    const slides = []
    let item
    try {
      setCarouselProgress({ done: 0, total: files.length })
      for (const file of files) {
        const { image, aspect } = await prepareImage(file)
        const path = await savePhoto(image, user)
        slides.push({ path, aspect })
        setCarouselProgress({ done: slides.length, total: files.length })
      }
      item = makeItem('carousel', { slides, ...photoFrame(slides[0].aspect) })
      await book.insert('items', item)
      setSelected(item.id)
      notify('הקרוסלה נוספה לעמוד')
    } catch (error) {
      if (!item || /^[0-9A-Z]{5}$/.test(error?.code)) {
        await removePhotos(slides.map(slide => slide.path)).catch(() => {})
      }
      notify('הקרוסלה לא נשמרה. אפשר לנסות שוב עם תמונות נתמכות.')
    } finally {
      setCarouselProgress(null)
      setUploading(false)
    }
  }
  async function upload(files) {
    if (!editing || !page || !files.length || uploading) return
    clearTimeout(toastTimer.current)
    setToast('')
    setUploading(true)
    close()
    const nextItems = [...items]
    let lastId
    let failed = 0
    let validationMessage
    for (const file of files) {
      const format = videoFormat(file)
      let path
      let videoPath
      let item
      try {
        if (format) {
          setCompressing(file.size > videoCompressionThreshold)
          setUploadProgress(null)
          const ready = await prepareVideoUpload(file, setUploadProgress)
          const readyFormat = videoFormat(ready)
          setCompressing(false)
          setUploadProgress(0)
          let preview = await previewVideo(ready, readyFormat)
          if (!preview.poster && ready !== file) preview = await previewVideo(file, format)
          videoPath = await saveVideo(ready, user, readyFormat, setUploadProgress)
          if (preview.poster) path = await savePhoto(preview.poster, user).catch(() => null)
          item = makeItem('video', {
            path, videoPath, aspect: preview.aspect, duration: preview.duration, posterChecked: Boolean(path),
            h: Math.round(clamp(316 / preview.aspect + 60, 177, 440)),
          }, nextItems)
        } else {
          setUploadProgress(null)
          const { image, aspect } = await prepareImage(file)
          path = await savePhoto(image, user)
          item = makeItem('photo', { path, aspect, ...photoFrame(aspect) }, nextItems)
        }
        await book.insert('items', item)
        nextItems.push(item)
        lastId = item.id
      } catch (error) {
        failed++
        setCompressing(false)
        if (error instanceof VideoSizeError) validationMessage = error.message
        if (!item || /^[0-9A-Z]{5}$/.test(error?.code)) {
          await Promise.allSettled([removePhoto(path), removeVideo(videoPath)])
        }
      }
    }
    setUploadProgress(null)
    setUploading(false)
    if (lastId) setSelected(lastId)
    if (failed) notify(files.length === 1 && validationMessage ? validationMessage : `${failed} קבצים לא הועלו. ${validationMessage ?? 'נסו שוב עם קבצים נתמכים.'}`)
    else if (files.length === 1) notify(videoFormat(files[0]) ? 'הסרטון נוסף לעמוד' : 'התמונה נוספה לעמוד')
    else notify(`${files.length} קבצים נוספו לעמוד`)
  }
  function saveNote(values) {
    const note = modal.note
    if (note) doChange(book.update('shared_notes', note.id, values))
    else setPendingNote(values)
    close()
  }
  function placeNote(position) {
    if (!pendingNote) return
    doChange(book.addSharedNote({
      ...pendingNote, ...position, id: crypto.randomUUID(), author_id: viewerId, created_at: new Date().toISOString(),
    }))
    setPendingNote(null)
  }
  const cancelNotePlacement = useCallback(() => {
    setModal({ type: 'shared-note', draft: pendingNote })
    setPendingNote(null)
  }, [pendingNote])
  function viewPhoto(item, origin) {
    if (origin) setViewer({ item, origin, photos: item.data.kind === 'video' ? null : albumPhotoSequence(pages, albumItems) })
  }
  function downloadAlbum() {
    setModal({ type: 'download', title: album.title, photos: albumPhotoSequence(pages, albumItems) })
  }
  function pickFiles(kind) {
    fileIntent.current = kind
    fileInput.current.accept = kind === 'video' ? videoAccept : 'image/*'
    close()
    fileInput.current.click()
  }

  async function uploadIcon(file) {
    if (!file || savingIcon) return
    setSavingIcon(true)
    try {
      const path = await saveAppIcon(file, user)
      await book.setAppIcon(path)
      notify('תמונת האפליקציה עודכנה')
      await removeAppIcon(records.iconPath).catch(() => {})
    } catch {
      notify('תמונת האפליקציה לא עודכנה. נסו לבחור תמונת JPG או PNG.')
    } finally {
      setSavingIcon(false)
    }
  }

  const uploadStatus = carouselProgress ? `מעלים קרוסלה… ${carouselProgress.done} מתוך ${carouselProgress.total}` : compressing
    ? `מכווצים סרטון…${uploadProgress == null ? '' : ` ${uploadProgress}%`}`
    : uploadProgress == null ? 'מעלים קבצים…' : `מעלים סרטון… ${uploadProgress}%`

  if (status === 'denied') return <Login denied onSignOut={() => supabase.auth.signOut()} />
  if (status === 'loading') return <div className="app-state"><BookHeart size={34} /> <p>פותחים את האלבום…</p></div>
  if (status === 'error') return <div className="app-state"><CloudOff size={32} /><p>לא הצלחנו לפתוח את האלבום.</p><button className="secondary" onClick={book.refresh}>ניסיון נוסף</button>{user && <button className="text-action" onClick={() => supabase.auth.signOut()}>יציאה</button>}</div>

  return <>
    {!viewingAlbum && <Header title={title} view={album ? view : 'albums'} go={goHome} user={user} people={people}
      icon={icon} savingIcon={savingIcon} chooseIcon={() => iconInput.current.click()} />}
    <input ref={iconInput} type="file" hidden accept="image/*" onChange={event => {
      const file = event.currentTarget.files[0]
      event.currentTarget.value = ''
      uploadIcon(file)
    }} />
    {view === 'albums' || !album
      ? <Library records={records} viewerId={viewerId} openAlbum={chooseAlbum} create={() => setModal({ type: 'album' })}
          sortAlbums={() => setModal({ type: 'album-order' })} importByPlace={() => setModal({ type: 'import' })}
          openNote={note => setModal({ type: 'shared-note', note })}
          deleteNote={note => setModal({ type: 'remove-shared-note', note })}
          moveNote={(note, position) => doChange(book.update('shared_notes', note.id, position))}
          pending={pendingNote} placeNote={placeNote} cancelPlacement={cancelNotePlacement} />
      : <main className={`album-workspace${viewingAlbum ? ' is-viewing-album' : ''}`}
        aria-label={album.title} style={pagePaper(page?.theme, album.theme)} {...viewHandlers}>
        {viewingAlbum && <button type="button" className="album-view-back" aria-label="כל האלבומים" title="חזרה לכל האלבומים"
          onClick={goHome}><ArrowRight size={22} strokeWidth={1.9} /></button>}
        {viewingAlbum && <button type="button" className="album-view-download" aria-label="הורדת תמונות מהאלבום"
          title="הורדת תמונות מהאלבום" onClick={downloadAlbum}><ArrowDownToLine size={21} strokeWidth={1.9} /></button>}
        <div className={viewingAlbum ? `album-view-dock${viewInput ? ' show-view-controls' : ''}` : undefined}>
          <div className={`album-heading${viewingAlbum ? ' album-view-actions' : ''}`} data-view-controls={viewingAlbum ? '' : undefined}>
            {viewingAlbum && <button type="button" className="album-edit-pencil" aria-label="עריכה" title="עריכה" ref={viewPencilButton}
              onClick={toggleEditing}><Pencil size={21} strokeWidth={1.8} /></button>}
            <div className="album-heading-text">
              {editing && <button className="heading-kicker back-link" onClick={goHome}><ArrowRight size={15} /> כל האלבומים</button>}
              {editing && <h1>{album.title}</h1>}
              {editing && album.description && <p>{album.description}</p>}
              <AlbumMusic album={album} editing={editing} onExit={fadeMusic} manage={() => setModal({ type: 'music', albumId: album.id })} />
              {editing && <button className="secondary album-cover-settings" onClick={() => setModal({ type: 'cover' })}>
                <ImagePlus size={16} /> תמונת נושא
              </button>}
              {editing && page && <button className="secondary album-cover-settings" onClick={() => setModal({ type: 'page-background', page })}>
                <Palette size={16} /> רקע לעמוד
              </button>}
              {editing && <button className="secondary album-cover-settings" onClick={downloadAlbum}>
                <ArrowDownToLine size={16} /> הורדת תמונות מהאלבום
              </button>}
            </div>
            <div className="album-heading-actions">
              {page && <PageNavigation pages={pages} page={page} pageIndex={pageIndex} choosePage={choosePage} setModal={setModal} editing={editing} />}
              {editing && <button className="icon-button album-details" onClick={() => setModal({ type: 'album', album })} title="שם, תיאור וצבע האלבום" aria-label="עריכת פרטי אלבום"><BookHeart size={19} /></button>}
              {editing && <button className="primary edit-mode-button" ref={finishEditButton} onClick={toggleEditing}><Check size={16} /> סיום עריכה</button>}
            </div>
          </div>
        </div>
        {page ? <section className="editor full-editor" aria-label={editing ? 'עורך עמוד' : page.title}>
          {editing && <div className="editor-controls" ref={toolArea}>
            <div className="editor-tools-row">
              <div className="toolbar" aria-label="הוספת פריטים">
                {tools.map(({ kind, label, icon: Icon }) => <button key={kind} disabled={['photo', 'video', 'carousel'].includes(kind) && uploading}
                  onClick={() => action(kind)} aria-pressed={kind === 'drawing' ? drawing : undefined} className={`tool-button tool-${kind}`}><Icon size={17} strokeWidth={1.75} /> {label}</button>)}
                {items.length > 0 && <button className="tool-button tool-move" disabled={uploading} onClick={() => {
                  setDrawing(false)
                  setModal({ type: 'move-items' })
                }}><ClipboardList size={17} strokeWidth={1.75} /> העברה לעמוד</button>}
              </div>
              <div className="editor-tools-side">
                {selectedItem && !drawing && <div className="selection-tools" aria-label="עריכת פריט">
                  <button className="icon-button small" onClick={() => edit(selectedItem)} title="עריכה" aria-label="עריכת פריט"><Pencil size={16} /></button>
                  <button className="icon-button small" onClick={() => doChange(book.updateItem(selected, { z: Math.max(...items.map(item => item.data.z)) + 1 }))} title="העברה קדימה" aria-label="העברה קדימה"><ArrowUpToLine size={16} /></button>
                  <button className="icon-button small" onClick={() => doChange(book.updateItem(selected, { z: Math.min(...items.map(item => item.data.z)) - 1 }))} title="העברה אחורה" aria-label="העברה אחורה"><ArrowDownToLine size={16} /></button>
                  <button className="icon-button small" onClick={() => setModal({ type: 'delete', item: selectedItem })} title="מחיקה" aria-label="מחיקת פריט"><Trash2 size={16} /></button>
                </div>}
                <div className="save-status" aria-live="polite">
                  {status === 'offline' ? <><CloudOff size={16} /> אין חיבור</> : saving || uploading ? <><Cloud size={16} /> {uploading ? uploadStatus : 'שומרים…'}</> : <><Check size={16} /> {user ? 'נשמר' : 'נשמר במכשיר'}</>}
                </div>
              </div>
            </div>
            {drawing && <DrawingTools settings={brush} update={patch => setBrush(current => ({ ...current, ...patch }))}
              canUndo={Boolean(lastDrawing)} undo={() => eraseDrawings([lastDrawing])} finish={() => setDrawing(false)} />}
          </div>}
          <Canvas items={items} selected={selected} onSelect={setSelected} pageId={page.id} paperRef={paper} onView={viewPhoto} viewing={viewer?.item.id} editing={editing}
            onChange={(id, patch) => doChange(book.updateItem(id, patch))} onEdit={edit} onUpload={() => action('photo')} onDrop={upload} onMerge={mergePhotos}
            drawing={drawing ? brush : null} onDraw={saveDrawing} onErase={eraseDrawings} pages={pages} albumItems={albumItems}
            onTransfer={placeItemOnPage} albumTheme={album.theme} pageMotion={pageMotion} />
        </section> : editing ? <div className="empty-library"><NotebookPen size={30} />
          <button className="primary" onClick={() => setModal({ type: 'page' })}>הוספת עמוד</button>
        </div> : <div className="canvas-frame page-paper album-view-empty" />}
      </main>}
    {viewer && <PhotoViewer item={viewer.item} origin={viewer.origin} photos={viewer.photos} onClose={() => setViewer(null)}
      onEdit={editing ? item => {
        setViewer(null)
        if (item.page_id !== page?.id) choosePage(item.page_id)
        edit(item)
      } : undefined} />}
    <input ref={fileInput} type="file" hidden accept="image/*" multiple onChange={event => {
      const files = [...event.currentTarget.files]
      const kind = fileIntent.current
      event.currentTarget.value = ''
      fileIntent.current = 'photo'
      if (kind === 'carousel') uploadCarousel(files)
      else upload(files)
    }} />
    {modal?.type === 'album' && <Dialog title={modal.album ? 'עריכת אלבום' : 'אלבום חדש'} onClose={close}><AlbumForm album={modal.album} onSave={saveAlbum} /></Dialog>}
    {modal?.type === 'album-order' && <Dialog title="סידור אלבומים" onClose={close}>
      <AlbumOrderForm albums={records.albums} order={records.albumOrder} onCancel={close} onSave={order => {
        doChange(book.setAlbumOrder(order).then(() => notify('סדר האלבומים נשמר')))
        close()
      }} />
    </Dialog>}
    {modal?.type === 'shared-note' && <Dialog title={modal.note ? 'עריכת פתק' : 'פתק חדש'} onClose={close}>
      <NoteForm note={modal.note} draft={modal.draft} onSave={saveNote} />
    </Dialog>}
    {modal?.type === 'remove-shared-note' && <Dialog title="למחוק את הפתק?" onClose={close}>
      <div className="dialog-actions"><button className="primary" onClick={() => { doChange(book.remove('shared_notes', modal.note.id)); close() }}>מחיקת הפתק</button>
        <button className="secondary" onClick={close}>ביטול</button></div>
    </Dialog>}
    {modal?.type === 'page' && <Dialog title={modal.page ? 'עריכת עמוד' : 'עמוד חדש'} onClose={close}><PageForm page={modal.page} onSave={savePage} /></Dialog>}
    {modal?.type === 'download' && <AlbumDownload title={modal.title} photos={modal.photos} onClose={close} />}
    {modal?.type === 'page-background' && <Dialog title="רקע לעמוד" onClose={close}>
      <PageBackgroundForm page={modal.page} albumTheme={album.theme} onSave={values => {
        doChange(book.update('pages', modal.page.id, values).then(() => notify('רקע העמוד נשמר')))
        close()
      }} />
    </Dialog>}
    {modal?.type === 'cover' && album && <Dialog title="תמונת נושא לאלבום" onClose={close}>
      <AlbumCoverForm album={album} items={records.items} pages={pages} onCancel={close} onSave={path => {
        doChange(book.update('albums', album.id, { cover_path: path }).then(() => notify('תמונת הנושא נשמרה')))
        close()
      }} />
    </Dialog>}
    {modal?.type === 'move-items' && page && <Dialog title="העברת פריטים לעמוד אחר" onClose={close}>
      <MoveItemsForm items={items} pages={pages.filter(entry => entry.id !== page.id)} selectedId={selectedItem?.id}
        newPageName={`עמוד ${nextPagePosition}`} onMove={moveItems} onCancel={close} />
    </Dialog>}
    {modal?.type === 'music' && modal.albumId === album?.id && <Dialog title="מוזיקת האלבום" onClose={close}>
      <MusicSettings title={album.music_title} busy={savingMusic} upload={file => uploadMusic(file, album)}
        remove={() => setModal({ type: 'remove-music', albumId: album.id })} />
    </Dialog>}
    {modal?.type === 'remove-music' && modal.albumId === album?.id && <Dialog title="להסיר את השיר מהאלבום?" onClose={close}>
      <div className="dialog-actions"><button className="primary" onClick={() => removeMusic(album)}>הסרת השיר</button>
        <button className="secondary" onClick={close}>ביטול</button></div>
    </Dialog>}
    {modal?.type === 'stickers' && <Dialog title="מה נדביק בעמוד?" onClose={close}><StickerPicker onPick={text => { addItem('sticker', { text }); close() }} /></Dialog>}
    {modal?.type === 'upload' && modal.kind === 'carousel' && <Dialog title="הוספת קרוסלה" onClose={close}>
      <button className="upload-area" onClick={() => pickFiles('carousel')}><Images size={32} strokeWidth={1.5} />
        <strong>בחירת תמונות לקרוסלה</strong><span>בחרו 2–{maxCarouselPhotos} תמונות יחד</span>
      </button>
    </Dialog>}
    {modal?.type === 'upload' && modal.kind !== 'carousel' && <Dialog title={modal.kind === 'video' ? 'הוספת סרטונים' : 'הוספת תמונות'} onClose={close}>
      {modal.kind === 'video'
        ? <button className="upload-area" onClick={() => pickFiles('video')}><Video size={32} strokeWidth={1.5} /><strong>בחירת סרטונים מהמכשיר</strong><span dir="rtl">MP4, MOV או WebM, עד 50 מ״ב אחרי כיווץ</span></button>
        : <>
          <button className="upload-area" onClick={() => pickFiles('photo')}><ImagePlus size={32} strokeWidth={1.5} /><strong>בחירת תמונות מהמכשיר</strong><span>אפשר לבחור כמה תמונות יחד</span></button>
          <button className="text-action import-link" onClick={() => setModal({ type: 'import' })}><MapPin size={16} /> ייבוא לפי מקום</button>
        </>}
    </Dialog>}
    {modal?.type === 'import' && <ImportDialog book={book} user={user} onClose={close} onOpenAlbum={chooseAlbum} />}
    {modal?.type === 'item' && <Dialog title={modal.isNew ? `הוספת ${itemNames[modal.item.data.kind]}` : `עריכת ${itemNames[modal.item.data.kind]}`} wide={modal.item.data.kind === 'photo'} onClose={close}>
      <ItemForm item={modal.item} onSave={saveItem} onDelete={modal.isNew ? null : () => setModal({ type: 'delete', item: modal.item })}
        onExtract={modal.item.data.kind === 'carousel' && !modal.isNew ? (changes, indices) => extractPhotos(modal.item, changes, indices) : null} />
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
  useEffect(() => {
    if (supabase && session === null) clearInstallIcons()
  }, [session])
  if (session === undefined) return <div className="app-state"><BookHeart size={34} /><p>פותחים את האלבום…</p></div>
  if (supabase && !session) return <Login />
  return <Scrapbook key={session?.user.id ?? 'local'} user={session?.user} />
}
