import React, { useEffect, useId, useRef, useState } from 'react'
import { Image, Play, Plus } from 'lucide-react'
import { clamp, height, itemNames, photoSrc, width } from './model'
import { localPhoto, privatePhoto, supabase } from './storage'
import { imageStyle } from './photoEdits'
import { DrawingSurface, SavedDrawing } from './Drawing'
import { formatDuration } from './video'

export function useMediaSource(path, resolvePrivate, renewMs) {
  const [source, setSource] = useState(null)
  useEffect(() => {
    if (!path) return
    let active = true
    let objectUrl
    async function fetchPhoto() {
      try {
        if (supabase) {
          const signed = await resolvePrivate(path)
          if (active) setSource({ path, url: signed })
        } else {
          const blob = await localPhoto(path)
          if (blob && active) {
            objectUrl = URL.createObjectURL(blob)
            setSource({ path, url: objectUrl })
          }
        }
      } catch {
        if (active) setSource({ path, url: null })
      }
    }
    fetchPhoto()
    const timer = supabase && renewMs ? setInterval(fetchPhoto, renewMs) : null
    return () => {
      active = false
      if (timer) clearInterval(timer)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [path, resolvePrivate, renewMs])
  return source?.path === path ? source : null
}

export function usePhoto(data) {
  const source = useMediaSource(data?.asset ? null : data?.path, privatePhoto, 540000)
  return data?.asset ? photoSrc(data.asset) : source?.url
}

export function Photo({ data, sourceOverride }) {
  const localSource = usePhoto(sourceOverride ? null : data)
  const source = sourceOverride || localSource
  const filterId = useId()
  const { edit, usesRgb, style } = imageStyle(data.edits, filterId)
  if (!source) return <div className="photo-placeholder"><Image size={25} /></div>
  return <div className="photo-render">
    {usesRgb && <svg width="0" height="0" className="rgb-filter" aria-hidden="true"><defs>
      <filter id={filterId} colorInterpolationFilters="sRGB">
        <feComponentTransfer>
          <feFuncR type="linear" slope={edit.red / 100} />
          <feFuncG type="linear" slope={edit.green / 100} />
          <feFuncB type="linear" slope={edit.blue / 100} />
        </feComponentTransfer>
      </filter>
    </defs></svg>}
    <img alt={data.label || 'תמונה מהאלבום'} src={source} style={style} draggable="false" />
  </div>
}

function Piece({ item, stack, selected, draft, onPointerDown, onEdit, onActivate, onKeyDown, viewing }) {
  const data = { ...item.data, ...draft }
  const isMedia = data.kind === 'photo' || data.kind === 'video'
  const duration = formatDuration(data.duration)
  const style = {
    left: data.x, top: data.y, width: data.w, height: data.h, zIndex: stack,
    transform: `rotate(${data.rotation}deg)`, '--ink': data.color,
    '--letter-size': `${data.size ?? (data.kind === 'note' ? 39 : Math.min(data.w, data.h) * 0.84)}px`,
  }
  return (
    <div
      className={`piece ${data.kind} ${data.font ?? ''} ${selected ? 'selected' : ''} ${viewing ? 'viewing' : ''}`}
      style={style}
      role="button"
      tabIndex={0}
      aria-label={`${itemNames[data.kind]} ${data.label || data.text || ''}`}
      aria-pressed={isMedia ? undefined : selected}
      aria-haspopup={isMedia ? 'dialog' : undefined}
      data-item={item.id}
      onPointerDown={event => onPointerDown(event, item)}
      onDoubleClick={isMedia ? undefined : () => onEdit(item)}
      onClick={event => onActivate(item, event.currentTarget)}
      onKeyDown={event => onKeyDown(event, item)}
    >
      {data.tape && <span className="tape" aria-hidden="true" />}
      {isMedia ? <>
        <div className="photograph">
          <Photo data={data} />
          {data.kind === 'video' && <><span className="video-play" aria-hidden="true"><Play size={29} fill="currentColor" /></span>
            {duration && <span className="video-duration" dir="ltr">{duration}</span>}</>}
        </div>
        <span className="photo-label">{data.label || (data.kind === 'video' ? 'סרטון' : '')}</span>
      </> : <span className="piece-text" dir="auto">{data.text}</span>}
    </div>
  )
}

export default function Canvas({ items, selected, onSelect, onChange, onEdit, onUpload, onDrop, pageId, drawing, onDraw, onErase, paperRef, onView, viewing }) {
  const frame = useRef(null)
  const gesture = useRef(null)
  const suppressedClick = useRef(null)
  const [scale, setScale] = useState(1)
  const [screenHeight, setScreenHeight] = useState(() => window.innerHeight)
  const [draft, setDraft] = useState(null)
  const [dropping, setDropping] = useState(false)
  const [erased, setErased] = useState([])
  const [movingDrawing, setMovingDrawing] = useState(null)
  const drawingItems = items.filter(item => item.data.kind === 'drawing')
  const extendsTo = items.reduce((bottom, item) => Math.max(bottom, item.data.y + item.data.h + 36), height)
  const paperHeight = Math.max(extendsTo, Math.ceil(screenHeight * .72 / scale))

  useEffect(() => {
    const element = frame.current
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setScale(entry.contentRect.width / width)
    })
    const resize = () => setScreenHeight(window.innerHeight)
    observer.observe(element)
    window.addEventListener('resize', resize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [])

  useEffect(() => {
    gesture.current = null
    setDraft(null)
  }, [pageId])

  useEffect(() => {
    if (!drawing) {
      setErased([])
      setMovingDrawing(null)
    }
  }, [drawing])

  function start(event, item) {
    if (event.button !== 0 || !event.isPrimary) return
    event.stopPropagation()
    suppressedClick.current = null
    onSelect(item.id)
    gesture.current = { item, pointer: event.pointerId, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function position(event) {
    const movement = gesture.current
    if (!movement || movement.pointer !== event.pointerId) return null
    const dx = (event.clientX - movement.x) / scale
    const dy = (event.clientY - movement.y) / scale
    if (Math.hypot(dx, dy) * scale < 5 && !movement.moved) return null
    movement.moved = true
    return {
      x: Math.round(clamp(movement.item.data.x + dx, 0, width - movement.item.data.w)),
      y: Math.round(clamp(movement.item.data.y + dy, 0, paperHeight - movement.item.data.h)),
    }
  }

  function move(event) {
    const next = position(event)
    if (next) setDraft({ id: gesture.current.item.id, ...next })
  }

  function finish(event) {
    const next = position(event)
    const item = gesture.current?.item
    gesture.current = null
    setDraft(null)
    if (next && item) {
      suppressedClick.current = item.id
      onChange(item.id, next)
    }
  }

  function activate(item, element) {
    if (item.id === suppressedClick.current) {
      suppressedClick.current = null
      return
    }
    onSelect(item.id)
    if (item.data.kind === 'photo' || item.data.kind === 'video') onView(item, element.querySelector('.photograph'))
  }

  function keyDown(event, item) {
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (item.data.kind === 'photo' || item.data.kind === 'video') activate(item, event.currentTarget)
      else onEdit(item)
    } else if (event.key === ' ') {
      event.preventDefault()
      activate(item, event.currentTarget)
    } else if (steps[event.key]) {
      event.preventDefault()
      const [x, y] = steps[event.key]
      const distance = event.shiftKey ? 20 : 5
      onSelect(item.id)
      onChange(item.id, {
        x: clamp(item.data.x + x * distance, 0, width - item.data.w),
        y: clamp(item.data.y + y * distance, 0, paperHeight - item.data.h),
      })
    }
  }

  return (
    <div
      className={`canvas-frame ${dropping ? 'file-drop' : ''}`}
      ref={frame}
      style={{ height: paperHeight * scale }}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={() => { gesture.current = null; setDraft(null) }}
      onClick={event => { if (!event.target.closest('[data-item], button')) onSelect(null) }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDropping(true) } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropping(false) }}
      onDrop={event => { event.preventDefault(); setDropping(false); onDrop(event.dataTransfer.files) }}
    >
      <div className="canvas-paper" ref={paperRef} style={{ width, height: paperHeight, transform: `scale(${scale})` }} dir="ltr">
        {[...items].sort((a, b) => a.data.z - b.data.z).map((item, index) => {
          if (item.data.kind === 'drawing') {
            return drawing && erased.includes(item.id) ? null : <SavedDrawing key={item.id} item={item} stack={index + 1} preview={movingDrawing?.id === item.id ? movingDrawing : null} />
          }
          return <Piece key={item.id} item={item} stack={index + 1} selected={selected === item.id} draft={draft?.id === item.id ? { x: draft.x, y: draft.y } : null}
            onPointerDown={start} onEdit={onEdit} onActivate={activate} onKeyDown={keyDown} viewing={viewing === item.id} />
        })}
        {drawing && <DrawingSurface key={pageId} settings={drawing} drawings={drawingItems} onDraw={onDraw} paperHeight={paperHeight}
          onErase={onErase} onErasePreview={setErased} onMove={onChange} onMovePreview={setMovingDrawing} stack={items.length + 1} />}
      </div>
      {!items.length && !drawing && <div className="canvas-empty" dir="rtl">
        <div className="empty-mark"><Image size={28} strokeWidth={1.5} /></div>
        <h2>עמוד חדש לסיפור שלכם</h2>
        <button className="secondary" onClick={onUpload}><Plus size={16} /> הוספת תמונות</button>
      </div>}
    </div>
  )
}
