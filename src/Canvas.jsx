import React, { useEffect, useId, useRef, useState } from 'react'
import { Image, Plus } from 'lucide-react'
import { clamp, height, itemNames, photoSrc, width } from './model'
import { localPhoto, privatePhoto, supabase } from './storage'
import { imageStyle } from './photoEdits'
import { DrawingSurface, SavedDrawing } from './Drawing'

export function usePhoto(data) {
  const [source, setSource] = useState('')
  useEffect(() => {
    if (data?.asset || !data?.path) return
    let active = true
    let objectUrl
    async function fetchPhoto() {
      try {
        if (supabase) {
          const signed = await privatePhoto(data.path)
          if (active) setSource(signed)
        } else {
          const blob = await localPhoto(data.path)
          if (blob && active) {
            objectUrl = URL.createObjectURL(blob)
            setSource(objectUrl)
          }
        }
      } catch {
        if (active) setSource('')
      }
    }
    fetchPhoto()
    const timer = supabase ? setInterval(fetchPhoto, 540000) : null
    return () => {
      active = false
      if (timer) clearInterval(timer)
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [data?.asset, data?.path])
  return data?.asset ? photoSrc(data.asset) : source
}

export function Photo({ data }) {
  const source = usePhoto(data)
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

function Piece({ item, stack, selected, draft, onPointerDown, onEdit, onSelect, onKeyDown }) {
  const data = { ...item.data, ...draft }
  const style = {
    left: data.x, top: data.y, width: data.w, height: data.h, zIndex: stack,
    transform: `rotate(${data.rotation}deg)`, '--ink': data.color,
    '--letter-size': `${data.size ?? (data.kind === 'note' ? 39 : Math.min(data.w, data.h) * 0.84)}px`,
  }
  return (
    <div
      className={`piece ${data.kind} ${data.font ?? ''} ${selected ? 'selected' : ''}`}
      style={style}
      role="button"
      tabIndex={0}
      aria-label={`${itemNames[data.kind]} ${data.label || data.text || ''}`}
      aria-pressed={selected}
      data-item={item.id}
      onPointerDown={event => onPointerDown(event, item)}
      onDoubleClick={() => onEdit(item)}
      onClick={() => onSelect(item.id)}
      onKeyDown={event => onKeyDown(event, item)}
    >
      {data.tape && <span className="tape" aria-hidden="true" />}
      {data.kind === 'photo' ? <><div className="photograph"><Photo data={data} /></div><span className="photo-label">{data.label}</span></> : <span className="piece-text" dir="auto">{data.text}</span>}
    </div>
  )
}

export default function Canvas({ items, selected, onSelect, onChange, onEdit, onUpload, onDrop, pageId, drawing, onDraw, onErase }) {
  const frame = useRef(null)
  const gesture = useRef(null)
  const [scale, setScale] = useState(1)
  const [draft, setDraft] = useState(null)
  const [dropping, setDropping] = useState(false)
  const [erased, setErased] = useState([])
  const drawingItems = items.filter(item => item.data.kind === 'drawing')

  useEffect(() => {
    const element = frame.current
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    gesture.current = null
    setDraft(null)
  }, [pageId])

  useEffect(() => {
    if (!drawing) setErased([])
  }, [drawing])

  function start(event, item) {
    if (event.button !== 0 || !event.isPrimary) return
    event.stopPropagation()
    onSelect(item.id)
    gesture.current = { item, pointer: event.pointerId, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function position(event) {
    const movement = gesture.current
    if (!movement || movement.pointer !== event.pointerId) return null
    const dx = (event.clientX - movement.x) / scale
    const dy = (event.clientY - movement.y) / scale
    if (Math.hypot(dx, dy) < 3 && !movement.moved) return null
    movement.moved = true
    return {
      x: Math.round(clamp(movement.item.data.x + dx, 0, width - movement.item.data.w)),
      y: Math.round(clamp(movement.item.data.y + dy, 0, height - movement.item.data.h)),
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
    if (next && item) onChange(item.id, next)
  }

  function keyDown(event, item) {
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (event.key === 'Enter') {
      event.preventDefault()
      onEdit(item)
    } else if (event.key === ' ') {
      event.preventDefault()
      onSelect(item.id)
    } else if (steps[event.key]) {
      event.preventDefault()
      const [x, y] = steps[event.key]
      const distance = event.shiftKey ? 20 : 5
      onSelect(item.id)
      onChange(item.id, {
        x: clamp(item.data.x + x * distance, 0, width - item.data.w),
        y: clamp(item.data.y + y * distance, 0, height - item.data.h),
      })
    }
  }

  return (
    <div
      className={`canvas-frame ${dropping ? 'file-drop' : ''}`}
      ref={frame}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={() => { gesture.current = null; setDraft(null) }}
      onClick={event => { if (!event.target.closest('[data-item], button')) onSelect(null) }}
      onDragOver={event => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDropping(true) } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropping(false) }}
      onDrop={event => { event.preventDefault(); setDropping(false); onDrop(event.dataTransfer.files) }}
    >
      <div className="canvas-paper" style={{ width, height, transform: `scale(${scale})` }} dir="ltr">
        {[...items].sort((a, b) => a.data.z - b.data.z).map((item, index) => {
          if (item.data.kind === 'drawing') {
            return drawing && erased.includes(item.id) ? null : <SavedDrawing key={item.id} item={item} stack={index + 1} />
          }
          return <Piece key={item.id} item={item} stack={index + 1} selected={selected === item.id} draft={draft?.id === item.id ? { x: draft.x, y: draft.y } : null}
            onPointerDown={start} onEdit={onEdit} onSelect={onSelect} onKeyDown={keyDown} />
        })}
        {drawing && <DrawingSurface key={pageId} settings={drawing} drawings={drawingItems} onDraw={onDraw}
          onErase={onErase} onErasePreview={setErased} stack={items.length + 1} />}
      </div>
      {!items.length && !drawing && <div className="canvas-empty" dir="rtl">
        <div className="empty-mark"><Image size={28} strokeWidth={1.5} /></div>
        <h2>עמוד חדש לסיפור שלכם</h2>
        <button className="secondary" onClick={onUpload}><Plus size={16} /> הוספת תמונות</button>
      </div>}
    </div>
  )
}
