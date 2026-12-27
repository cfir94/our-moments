import React, { useEffect, useId, useRef, useState } from 'react'
import { Image, Images, Play, Plus } from 'lucide-react'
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

const mediaKinds = ['photo', 'video', 'carousel']

export function Photo({ data, sourceOverride }) {
  const image = data.kind === 'carousel' ? data.slides[0] : data
  const localSource = usePhoto(sourceOverride ? null : image)
  const source = sourceOverride || localSource
  const filterId = useId()
  const { edit, usesRgb, style } = imageStyle(image?.edits, filterId)
  if (!source) return <div className="photo-placeholder"><Image size={25} /></div>
  const objectFit = data.kind === 'video' || edit.zoom > 100 ? 'cover' : 'contain'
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
    <img alt={data.label || 'תמונה מהאלבום'} src={source} style={{ ...style, objectFit }} draggable="false" />
  </div>
}

function touchMetrics(points) {
  const [first, second] = points.values()
  return {
    x: (first.x + second.x) / 2, y: (first.y + second.y) / 2,
    distance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
    angle: Math.atan2(second.y - first.y, second.x - first.x),
  }
}

function pinchGeometry(data, start, next, paperHeight) {
  const factor = clamp(next.distance / start.distance, Math.min(1, Math.max(104 / data.w, 90 / data.h)), Math.min(width / data.w, paperHeight / data.h))
  const angle = next.angle - start.angle
  const dx = (data.x + data.w / 2 - start.x) * factor
  const dy = (data.y + data.h / 2 - start.y) * factor
  const w = Math.round(data.w * factor)
  const h = Math.round(data.h * factor)
  const rotation = (Math.round(data.rotation + angle * 180 / Math.PI) + 540) % 360 - 180
  return {
    x: Math.round(clamp(next.x + dx * Math.cos(angle) - dy * Math.sin(angle) - w / 2, 0, width - w)),
    y: Math.round(clamp(next.y + dx * Math.sin(angle) + dy * Math.cos(angle) - h / 2, 0, paperHeight - h)),
    w, h, rotation,
  }
}

function Piece({ item, stack, selected, draft, onPointerDown, onEdit, onActivate, onKeyDown, viewing, editing }) {
  const data = { ...item.data, ...draft }
  const isMedia = mediaKinds.includes(data.kind)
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
      role={isMedia || editing ? 'button' : undefined}
      tabIndex={isMedia || editing ? 0 : undefined}
      aria-label={isMedia && !data.label ? `${itemNames[data.kind]} מהאלבום` : `${itemNames[data.kind]} ${data.label || data.text || ''}`}
      aria-pressed={!editing || isMedia ? undefined : selected}
      aria-haspopup={isMedia ? 'dialog' : undefined}
      data-item={item.id}
      onPointerDown={event => onPointerDown(event, item)}
      onDoubleClick={!editing || isMedia ? undefined : () => onEdit(item)}
      onClick={event => onActivate(item, event.currentTarget)}
      onKeyDown={event => onKeyDown(event, item)}
    >
      {data.tape && <span className="tape" aria-hidden="true" />}
      {isMedia ? <>
        <div className="photograph">
          <Photo data={data} />
          {data.kind === 'carousel' && <span className="carousel-count" title={`${data.slides.length} תמונות`}><Images size={20} /> {data.slides.length}</span>}
          {data.kind === 'video' && <><span className="video-play" aria-hidden="true"><Play size={29} fill="currentColor" /></span>
            {duration && <span className="video-duration" dir="ltr">{duration}</span>}</>}
        </div>
        <span className="photo-label">{data.label || (data.kind === 'video' ? 'סרטון' : '')}</span>
      </> : <span className="piece-text" dir="auto">{data.text}</span>}
    </div>
  )
}

export default function Canvas({ items, selected, onSelect, onChange, onEdit, onUpload, onDrop, pageId, drawing, onDraw, onErase, paperRef, onView, viewing, editing }) {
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
    suppressedClick.current = null
    setDraft(null)
  }, [pageId, editing])

  useEffect(() => {
    if (!drawing) {
      setErased([])
      setMovingDrawing(null)
    }
  }, [drawing])

  function point(event) {
    const bounds = frame.current.getBoundingClientRect()
    return { x: (event.clientX - bounds.left) / scale, y: (event.clientY - bounds.top) / scale }
  }

  function start(event, item) {
    if (!editing || event.button !== 0) return
    const active = gesture.current
    if (active) {
      if (!['photo', 'carousel'].includes(active.item.data.kind) || active.type !== 'touch' || event.pointerType !== 'touch' || active.pointers.size !== 1) return
      event.stopPropagation()
      active.capture.setPointerCapture(event.pointerId)
      active.pointers.set(event.pointerId, point(event))
      active.base = { ...active.base, ...active.changes }
      active.pinch = touchMetrics(active.pointers)
      active.moved = true
      return
    }
    if (!event.isPrimary) return
    event.stopPropagation()
    suppressedClick.current = null
    onSelect(item.id)
    const anchor = point(event)
    gesture.current = {
      item, type: event.pointerType, capture: event.currentTarget, anchor, base: item.data,
      pointers: new Map([[event.pointerId, anchor]]), moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function movement(event) {
    const active = gesture.current
    if (!active?.pointers.has(event.pointerId)) return null
    const next = point(event)
    active.pointers.set(event.pointerId, next)
    if (active.pinch) {
      return pinchGeometry(active.base, active.pinch, touchMetrics(active.pointers), paperHeight)
    }
    const dx = next.x - active.anchor.x
    const dy = next.y - active.anchor.y
    if (Math.hypot(dx, dy) * scale < 5 && !active.moved) return null
    active.moved = true
    return {
      x: Math.round(clamp(active.base.x + dx, 0, width - active.base.w)),
      y: Math.round(clamp(active.base.y + dy, 0, paperHeight - active.base.h)),
    }
  }

  function move(event) {
    const next = movement(event)
    if (!next) return
    const active = gesture.current
    active.changes = { ...active.changes, ...next }
    setDraft({ id: active.item.id, ...active.changes })
  }

  function finish(event) {
    const active = gesture.current
    if (!active?.pointers.has(event.pointerId)) return
    const next = movement(event)
    if (next) active.changes = { ...active.changes, ...next }
    active.pointers.delete(event.pointerId)
    if (active.pointers.size) {
      active.base = { ...active.base, ...active.changes }
      active.anchor = active.pointers.values().next().value
      active.pinch = null
      return
    }
    gesture.current = null
    setDraft(null)
    if (active.moved) suppressedClick.current = active.item.id
    if (active.changes) onChange(active.item.id, active.changes)
  }

  function activate(item, element) {
    if (item.id === suppressedClick.current) {
      suppressedClick.current = null
      return
    }
    if (editing) onSelect(item.id)
    if (mediaKinds.includes(item.data.kind)) onView(item, element.querySelector('.photograph'))
  }

  function keyDown(event, item) {
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (mediaKinds.includes(item.data.kind)) activate(item, event.currentTarget)
      else if (editing) onEdit(item)
    } else if (event.key === ' ') {
      event.preventDefault()
      activate(item, event.currentTarget)
    } else if (editing && steps[event.key]) {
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
      className={`canvas-frame ${editing ? 'is-editing' : ''} ${dropping ? 'file-drop' : ''}`}
      ref={frame}
      style={{ height: paperHeight * scale }}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={event => {
        if (gesture.current?.pointers.has(event.pointerId)) {
          gesture.current = null
          setDraft(null)
        }
      }}
      onClick={event => { if (!event.target.closest('[data-item], button')) onSelect(null) }}
      onDragOver={event => { if (editing && event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDropping(true) } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropping(false) }}
      onDrop={event => { event.preventDefault(); setDropping(false); if (editing) onDrop(event.dataTransfer.files) }}
    >
      <div className="canvas-paper" ref={paperRef} style={{ width, height: paperHeight, transform: `scale(${scale})` }} dir="ltr">
        {[...items].sort((a, b) => a.data.z - b.data.z).map((item, index) => {
          if (item.data.kind === 'drawing') {
            return drawing && erased.includes(item.id) ? null : <SavedDrawing key={item.id} item={item} stack={index + 1} preview={movingDrawing?.id === item.id ? movingDrawing : null} />
          }
          return <Piece key={item.id} item={item} stack={index + 1} selected={selected === item.id} draft={draft?.id === item.id ? draft : null}
            onPointerDown={start} onEdit={onEdit} onActivate={activate} onKeyDown={keyDown} viewing={viewing === item.id} editing={editing} />
        })}
        {drawing && <DrawingSurface key={pageId} settings={drawing} drawings={drawingItems} onDraw={onDraw} paperHeight={paperHeight}
          onErase={onErase} onErasePreview={setErased} onMove={onChange} onMovePreview={setMovingDrawing} stack={items.length + 1} />}
      </div>
      {!items.length && !drawing && <div className="canvas-empty" dir="rtl">
        <div className="empty-mark"><Image size={28} strokeWidth={1.5} /></div>
        <h2>עמוד חדש לסיפור שלכם</h2>
        {editing && <button className="secondary" onClick={onUpload}><Plus size={16} /> הוספת תמונות</button>}
      </div>}
    </div>
  )
}
