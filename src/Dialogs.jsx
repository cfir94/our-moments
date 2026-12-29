import React, { useEffect, useId, useRef, useState } from 'react'
import { ArrowLeft, BookHeart, Check, Crop, LockKeyhole, RotateCcw, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { carouselCoverIndex, clamp, itemNames, stickers, themes, width } from './model'
import { supabase } from './storage'
import { Photo } from './Canvas'
import { ItemPreview } from './MoveItemsForm'
import VideoPosterEditor from './VideoPosterEditor'
import PhotoCaption, { maxPhotoCaption } from './PhotoCaption'
import { defaultEdits, presets } from './photoEdits'

export function Dialog({ title, children, onClose, wide = false }) {
  const dialog = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => element.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby={titleId} className={wide ? 'wide-dialog' : ''} onCancel={event => { event.preventDefault(); onClose?.() }}
    onClick={event => { if (event.target === event.currentTarget) onClose?.() }}>
    <div className="dialog-inner">
      {onClose && <button className="icon-button dialog-close" onClick={onClose} aria-label="סגירה"><X size={19} /></button>}
      <h2 id={titleId}>{title}</h2>
      {children}
    </div>
  </dialog>
}

export function Swatches({ selected, onChange, colors = themes }) {
  return <div className="swatches" aria-label="בחירת צבע">
    {colors.map(color => <button key={color.id} className={color.id === selected ? 'active' : ''} title={color.name} aria-label={color.name}
      aria-pressed={color.id === selected} style={{ '--swatch': color.color }} onClick={() => onChange(color.id)} type="button" />)}
  </div>
}

export function AlbumForm({ album, onSave }) {
  const [theme, setTheme] = useState(album?.theme || 'rose')
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const title = fields.get('title').trim()
    if (title) onSave({ title, description: fields.get('description').trim(), theme })
  }}>
    <label>שם האלבום<input name="title" autoFocus required maxLength={80} defaultValue={album?.title} placeholder="איך תרצו לקרוא לאלבום?" /></label>
    <label>כמה מילים על האלבום<textarea name="description" rows={2} maxLength={240} defaultValue={album?.description} placeholder="מה תרצו לזכור ממנו?" /></label>
    <div className="field-label">צבע האלבום<Swatches selected={theme} onChange={setTheme} /></div>
    <button className="primary submit">{album ? 'שמירת השינויים' : 'יצירת אלבום'}</button>
  </form>
}

export function PageForm({ page, onSave }) {
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    const title = new FormData(event.currentTarget).get('title').trim()
    if (title) onSave(title)
  }}>
    <label>כותרת העמוד<input autoFocus name="title" maxLength={64} required defaultValue={page?.title} placeholder="שם העמוד" /></label>
    <button className="primary submit">{page ? 'שמירה' : 'הוספת עמוד'}</button>
  </form>
}

const noteColors = [
  { id: '#f6e4a8', color: '#f6e4a8', name: 'צהוב' },
  { id: '#efc7d9', color: '#efc7d9', name: 'ורוד' },
  { id: '#d8e1bd', color: '#d8e1bd', name: 'מרווה' },
  { id: '#dfd0ed', color: '#dfd0ed', name: 'לבנדר' },
  { id: '#f2c9ad', color: '#f2c9ad', name: 'אפרסק' },
]

function LayoutFields({ data }) {
  const min = Math.min(data.w, ['photo', 'video', 'carousel'].includes(data.kind) ? 104 : 38)
  const max = Math.max(data.w, Math.min(640, Math.floor(540 * data.w / data.h)))
  return <div className="form-columns">
    <label>רוחב<input name="width" type="number" min={min} max={max} defaultValue={data.w} required /></label>
    <label>סיבוב (מעלות)<input name="rotation" type="number" min="-180" max="180" defaultValue={data.rotation} required /></label>
  </div>
}

function geometry(data, values) {
  const w = Number(values.get('width'))
  const h = Math.round(data.h * w / data.w)
  return { w, h, rotation: Number(values.get('rotation')), x: clamp(data.x, 0, width - w), y: Math.max(0, data.y) }
}

function ItemActions({ onDelete, busy, disabled, label = 'שמירת השינויים' }) {
  return <div className="dialog-actions"><button className="primary" disabled={busy || disabled}>{busy ? 'שומרים…' : label}</button>
    {onDelete && <button type="button" className="text-action danger" disabled={busy} onClick={onDelete}>מחיקה</button>}</div>
}

export function ItemForm(props) {
  if (props.item.data.kind === 'photo') return <PhotoForm {...props} />
  if (['video', 'carousel'].includes(props.item.data.kind)) return <MediaCaptionForm {...props} />
  return <TextItemForm {...props} />
}

function MediaCaptionForm({ item, onSave, onDelete, onExtract }) {
  const { data } = item
  const isCarousel = data.kind === 'carousel'
  const [coverIndex, setCoverIndex] = useState(() => carouselCoverIndex(data))
  const [poster, setPoster] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [picked, setPicked] = useState([])
  return <form className="form-stack" onSubmit={async event => {
    event.preventDefault()
    if (saving || (extracting && !picked.length)) return
    const values = new FormData(event.currentTarget)
    const changes = { ...geometry(data, values), label: values.get('caption').trim(), ...(isCarousel ? { coverIndex } : {}) }
    if (!poster && !extracting) return onSave(changes)
    setSaving(true)
    setSaveError('')
    try {
      if (extracting) await onExtract(changes, picked)
      else await onSave(changes, poster)
    } catch {
      setSaveError(extracting ? 'ההוצאה לא נשמרה. פתחו מחדש את הקרוסלה ובחרו את התמונות.' : 'לא הצלחנו לשמור את התמונה המקדימה. נסו תמונה אחרת.')
    } finally {
      setSaving(false)
    }
  }}>
    <label>{isCarousel ? 'כיתוב לקרוסלה' : 'כיתוב לסרטון'}<input name="caption" defaultValue={data.label} maxLength={52} autoFocus /></label>
    {isCarousel && <section className="form-stack" aria-label={extracting ? 'בחירת תמונות להוצאה' : 'תמונה עליונה בקרוסלה'}>
      <div className="carousel-photo-controls">
        <strong className="field-label">{extracting ? 'בחירת תמונות להוצאה' : 'תמונה עליונה בקרוסלה'}</strong>
        {onExtract && <button type="button" className="secondary" disabled={saving}
          onClick={() => { setExtracting(value => !value); setPicked([]); setSaveError('') }}>
          {extracting ? 'חזרה לבחירת תמונה עליונה' : 'הוצאת תמונות לעמוד'}
        </button>}
      </div>
      <div className="cover-picker">
        {data.slides.map((slide, index) => <button type="button" key={index} className="cover-choice"
          aria-pressed={extracting ? picked.includes(index) : index === coverIndex} disabled={saving}
          aria-label={`תמונה ${index + 1}${slide.label ? ` · ${slide.label}` : ''}`}
          onClick={() => extracting
            ? setPicked(current => current.includes(index) ? current.filter(value => value !== index) : [...current, index])
            : setCoverIndex(index)}>
          <ItemPreview data={{ ...slide, kind: 'photo' }} />
          {extracting && picked.includes(index) && <span className="carousel-pick" aria-hidden="true"><Check size={16} /></span>}
        </button>)}
      </div>
    </section>}
    <LayoutFields data={data} />
    {!isCarousel && <VideoPosterEditor videoPath={data.videoPath} poster={poster} busy={saving}
      onChange={image => { setPoster(image); setSaveError('') }} />}
    {saveError && <p className="album-order-hint" role="status">{saveError}</p>}
    <ItemActions onDelete={extracting ? null : onDelete} busy={saving} disabled={extracting && !picked.length}
      label={extracting ? `הוצאה לעמוד (${picked.length})` : undefined} />
  </form>
}

function TextItemForm({ item, onSave, onDelete }) {
  const { data } = item
  const [color, setColor] = useState(data.color ?? '#99566f')
  function submit(event) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    const changes = { ...geometry(data, values), color }
    if (values.has('text')) changes.text = values.get('text')
    if (values.has('font')) changes.font = values.get('font')
    if (values.has('size')) changes.size = Number(values.get('size'))
    if (data.kind === 'note') changes.tape = values.has('tape')
    onSave(changes)
  }
  return <form className="form-stack" onSubmit={submit}>
    {['text', 'note'].includes(data.kind) && <label>{itemNames[data.kind]}<textarea name="text" defaultValue={data.text} maxLength={300} rows={3} required autoFocus /></label>}
    {data.kind === 'text' && <div className="form-columns">
      <label>סגנון כתב<select name="font" defaultValue={data.font}><option value="hand">כתב יד</option><option value="serif">קלאסי</option><option value="simple">נקי</option></select></label>
      <label>גודל כתב<input name="size" type="number" min="16" max="90" defaultValue={data.size ?? 39} required /></label>
    </div>}
    {data.kind === 'note' && <div className="field-label">צבע הפתק<Swatches selected={color} onChange={setColor} colors={noteColors} /></div>}
    {['text', 'sticker'].includes(data.kind) && <label className="color-field">צבע <input type="color" value={color} onChange={event => setColor(event.target.value)} /></label>}
    <LayoutFields data={data} />
    {data.kind === 'note' && <label className="checkbox"><input name="tape" type="checkbox" defaultChecked={data.tape} /> פס הדבקה</label>}
    <ItemActions onDelete={onDelete} />
  </form>
}

export function StickerPicker({ onPick }) {
  return <div className="sticker-grid">{stickers.map(sticker =>
    <button key={sticker} aria-label={`הוספת סטיקר ${sticker}`} onClick={() => onPick(sticker)}>{sticker}</button>)}</div>
}

const panels = [
  { id: 'filters', label: 'פילטרים', Icon: Sparkles },
  { id: 'crop', label: 'חיתוך', Icon: Crop },
  { id: 'tone', label: 'צבע ו־RGB', Icon: SlidersHorizontal },
]
const sliders = [
  ['brightness', 'בהירות', 45, 150], ['contrast', 'ניגודיות', 45, 155], ['saturation', 'רוויה', 0, 165],
  ['red', 'אדום (R)', 45, 155], ['green', 'ירוק (G)', 45, 155], ['blue', 'כחול (B)', 45, 155],
]
const cropSliders = [['zoom', 'זום', 100, 300], ['horizontal', 'הזזה לרוחב', -100, 100], ['vertical', 'הזזה לגובה', -100, 100]]

function PhotoForm({ item, onSave, onDelete }) {
  const { data } = item
  const [edits, setEdits] = useState({ ...defaultEdits, ...data.edits })
  const [panel, setPanel] = useState('filters')
  const [caption, setCaption] = useState(data.label ?? '')
  function edit(name, value) {
    setEdits(current => ({ ...current, [name]: value }))
  }
  function save(event) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    onSave({ ...geometry(data, values), label: values.get('caption').trim(), tape: values.has('tape'), edits })
  }
  return <form className="form-stack" onSubmit={save}>
    <div className="photo-editor">
      <div className="photo-preview"><div className="photo-preview-print">
        <div className="photo-preview-image" style={{ aspectRatio: `${data.w - 24} / ${data.h - 60}` }}><Photo data={{ ...data, edits }} /></div>
        <PhotoCaption text={caption} />
      </div></div>
      <div className="photo-controls">
        <div className="photo-tabs" aria-label="כלי עריכת תמונה">{panels.map(({ id, label, Icon }) => <button key={id} type="button" aria-pressed={panel === id} onClick={() => setPanel(id)}><Icon size={15} /> {label}</button>)}</div>
        <div className="photo-panel">
          {panel === 'filters' && <div className="filter-grid">{Object.entries(presets).map(([id, preset]) => <button type="button" key={id} aria-pressed={edits.preset === id} onClick={() => edit('preset', id)}>{preset.label}</button>)}</div>}
          {panel === 'crop' && <p className="slider-hint">הגדילו את התמונה והזיזו אותה בתוך המסגרת.</p>}
          {(panel === 'tone' ? sliders : panel === 'crop' ? cropSliders : []).map(([id, label, min, max]) =>
            <label className="slider-row" key={id}><span>{label}</span><input dir="ltr" type="range" aria-label={label} min={min} max={max} value={edits[id]}
              disabled={panel === 'crop' && id !== 'zoom' && edits.zoom === 100} onChange={event => edit(id, Number(event.target.value))} /><output>{edits[id]}</output></label>)}
          <button className="text-action reset-photo" type="button" onClick={() => setEdits({ ...defaultEdits })}><RotateCcw size={13} /> איפוס עריכת תמונה</button>
        </div>
      </div>
    </div>
    <label>כיתוב לתמונה<textarea name="caption" value={caption} maxLength={maxPhotoCaption} rows={2} dir="auto"
      onChange={event => setCaption(event.target.value)} /></label>
    <LayoutFields data={data} />
    <label className="checkbox"><input name="tape" type="checkbox" defaultChecked={data.tape} /> פס הדבקה</label>
    <ItemActions onDelete={onDelete} />
  </form>
}

export function Login({ denied = false, onSignOut }) {
  const [requesting, setRequesting] = useState(false)
  const [error, setError] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (requesting) return
    setRequesting(true)
    setError('')
    const fields = new FormData(event.currentTarget)
    const email = fields.get('email').trim().toLowerCase()
    const password = fields.get('password')
    try {
      const result = await supabase.auth.signInWithPassword({ email, password })
      if (result.error) setError('לא הצלחנו להיכנס. בדקו את האימייל והסיסמה ונסו שוב.')
    } catch {
      setError('אירעה בעיית חיבור. נסו שוב בעוד רגע.')
    } finally {
      setRequesting(false)
    }
  }
  return <main className="login-screen">
    <div className="login-card">
      <div className="brand-mark"><BookHeart size={30} strokeWidth={1.65} /></div>
      <h1>האלבום שלנו</h1>
      {denied ? <>
        <p>כתובת האימייל שהתחברה אינה מורשית לגשת לאלבום.</p>
        <button className="secondary" onClick={onSignOut}>יציאה והחלפת חשבון</button>
      </> : <>
        <p>היכנסו עם האימייל והסיסמה שלכם.</p>
        <form className="form-stack" onSubmit={submit}>
          <label>כתובת אימייל<input type="email" name="email" dir="ltr" autoComplete="email" placeholder="you@example.com" required /></label>
          <label>סיסמה<input type="password" name="password" dir="ltr" autoComplete="current-password" required /></label>
          {error && <p role="alert" className="form-error">{error}</p>}
          <button className="primary" disabled={requesting}>{requesting ? 'רק רגע…' : 'כניסה לאלבום'} <ArrowLeft size={17} /></button>
        </form>
      </>}
      <div className="login-lock"><LockKeyhole size={13} /> מרחב פרטי לשניכם</div>
    </div>
  </main>
}
