import React, { useEffect, useId, useRef, useState } from 'react'
import { Image, Images, Play, Plus, Volume2, VolumeX, X } from 'lucide-react'
import { carouselCoverIndex, clamp, height, itemNames, maxCarouselPhotos, pagePaper, photoSrc, width } from './model'
import { localPhoto, privatePhoto, privateVideo, supabase } from './storage'
import { imageStyle } from './photoEdits'
import { DrawingSurface, SavedDrawing } from './Drawing'
import { formatDuration, queueVideoPreview } from './video'
import { isBlankFrame } from './videoFrames'
import PageTransfer from './PageTransfer'
import { usePageTransfer } from './usePageTransfer'
import PhotoCaption from './PhotoCaption'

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

function MissingVideoPoster({ path }) {
  const placeholder = useRef(null)
  const [visible, setVisible] = useState(false)
  const source = useMediaSource(visible ? path : null, privateVideo)?.url
  const [preview, setPreview] = useState(null)
  useEffect(() => {
    if (visible) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true)
    }, { rootMargin: '100px' })
    observer.observe(placeholder.current)
    return () => observer.disconnect()
  }, [visible])
  useEffect(() => {
    if (!source) return
    const request = new AbortController()
    let image
    queueVideoPreview(source, request.signal).then(({ poster } = {}) => {
      if (request.signal.aborted || !poster) return
      image = URL.createObjectURL(poster)
      setPreview({ source, image })
    }).catch(() => {})
    return () => {
      request.abort()
      if (image) URL.revokeObjectURL(image)
    }
  }, [source])
  if (preview?.source !== source || !preview?.image) return <div className="photo-placeholder" ref={placeholder}><Image size={25} /></div>
  return <div className="photo-render"><img className="video-poster-img" src={preview.image} alt="" draggable="false" /></div>
}

function VideoPoster({ data }) {
  const source = useMediaSource(data.path, privatePhoto, 540000)
  const [invalidPath, setInvalidPath] = useState(null)
  if (!data.path || invalidPath === data.path || (source && !source.url)) {
    return <MissingVideoPoster path={data.videoPath} />
  }
  if (!source?.url) return <div className="photo-placeholder"><Image size={25} /></div>
  return <div className="photo-render">
    <img className="video-poster-img" src={source.url} alt="" draggable="false" crossOrigin={data.posterChecked ? undefined : 'anonymous'}
      onError={() => setInvalidPath(data.path)} onLoad={event => {
        if (data.posterChecked) return
        try {
          if (isBlankFrame(event.currentTarget)) setInvalidPath(data.path)
        } catch {
          // A usable image can still be shown if the browser will not let us sample its pixels.
        }
      }} />
  </div>
}

export function Photo(props) {
  return props.data.kind === 'video' ? <VideoPoster data={props.data} /> : <PhotoImage {...props} />
}

export function VideoPlayer({ path, poster, label, autoPlay = false, startMuted = false }) {
  const source = useMediaSource(path, privateVideo)
  const player = useRef(null)
  const [unsupported, setUnsupported] = useState(false)
  const [muted, setMuted] = useState(startMuted)
  useEffect(() => {
    if (!autoPlay || startMuted || !source?.url) return
    const video = player.current
    video.play().catch(error => {
      if (error.name !== 'NotAllowedError' || !video.isConnected) return
      video.muted = true
      video.play().catch(() => {})
    })
  }, [autoPlay, startMuted, source?.url])
  if (!source) return <div className="viewer-video-status">טוענים סרטון…</div>
  if (!source.url) return <div className="viewer-video-status">לא הצלחנו לטעון את הסרטון.</div>
  return <>
    <video ref={player} src={source.url} poster={poster} controls playsInline autoPlay={autoPlay && startMuted}
      muted={muted} preload="metadata" aria-label={label} onError={() => setUnsupported(true)}
      onVolumeChange={event => setMuted(event.currentTarget.muted)} />
    {autoPlay && <button type="button" className="inline-video-sound" aria-label={muted ? 'הפעלת קול בסרטון' : 'השתקת הסרטון'}
      onClick={() => { player.current.muted = !player.current.muted }}>
      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
    </button>}
    {unsupported && <div className="viewer-video-status">הדפדפן הזה לא הצליח לנגן את הסרטון. <a href={source.url} target="_blank" rel="noreferrer">פתיחת הקובץ</a></div>}
  </>
}

function PhotoImage({ data, sourceOverride, onImageLoad }) {
  const image = data.kind === 'carousel' ? data.slides[carouselCoverIndex(data)] : data
  const localSource = usePhoto(sourceOverride ? null : image)
  const source = sourceOverride || localSource
  const filterId = useId()
  const { edit, usesRgb, style } = imageStyle(image?.edits, filterId)
  if (!source) return <div className="photo-placeholder"><Image size={25} /></div>
  const objectFit = edit.zoom > 100 ? 'cover' : 'contain'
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
    <img alt={data.label || 'תמונה מהאלבום'} src={source} style={{ ...style, objectFit }} draggable="false"
      onLoad={onImageLoad ? event => onImageLoad(event.currentTarget) : undefined} />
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

function Piece({ item, stack, selected, draft, onPointerDown, onEdit, onActivate, onKeyDown, viewing, editing, mergeTarget, inlinePlayback, stopInline }) {
  const data = { ...item.data, ...draft }
  const isMedia = mediaKinds.includes(data.kind)
  const playingInline = !!inlinePlayback
  const duration = formatDuration(data.duration)
  const style = {
    left: data.x, top: data.y, width: data.w, height: data.h, zIndex: stack,
    transform: `rotate(${data.rotation}deg)`, '--ink': data.color,
    '--letter-size': `${data.size ?? (data.kind === 'note' ? 39 : Math.min(data.w, data.h) * 0.84)}px`,
  }
  return (
    <div
      className={`piece ${data.kind} ${data.font ?? ''} ${selected ? 'selected' : ''} ${viewing ? 'viewing' : ''} ${mergeTarget ? 'merge-target' : ''}`}
      style={style}
      role={!playingInline && (isMedia || editing) ? 'button' : undefined}
      tabIndex={!playingInline && (isMedia || editing) ? 0 : undefined}
      aria-label={isMedia && !data.label ? `${itemNames[data.kind]} מהאלבום` : `${itemNames[data.kind]} ${data.label || data.text || ''}`}
      aria-pressed={!editing || isMedia ? undefined : selected}
      aria-haspopup={isMedia && (editing || data.kind !== 'video') ? 'dialog' : undefined}
      data-item={item.id}
      onPointerDown={event => onPointerDown(event, item)}
      onDoubleClick={!editing || isMedia ? undefined : () => onEdit(item)}
      onClick={event => onActivate(item, event.currentTarget)}
      onKeyDown={event => onKeyDown(event, item)}
    >
      {data.tape && <span className="tape" aria-hidden="true" />}
      {mergeTarget && <span className="merge-hint" dir="rtl">החזיקו לאיחוד</span>}
      {isMedia ? <>
        <div className="photograph">
          {playingInline ? <div className="inline-video" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
            <VideoPlayer path={data.videoPath} label={data.label || 'סרטון מהאלבום'} autoPlay startMuted={inlinePlayback.startMuted} />
            <button className="inline-video-close" aria-label="סגירת הסרטון בעמוד" onClick={stopInline}><X size={16} /></button>
          </div> : <Photo data={data} />}
          {data.kind === 'carousel' && <span className="carousel-count" title={`${data.slides.length} תמונות`}><Images size={20} /> {data.slides.length}</span>}
          {data.kind === 'video' && !playingInline && <><span className="video-play" aria-hidden="true"><Play size={29} fill="currentColor" /></span>
            {duration && <span className="video-duration" dir="ltr">{duration}</span>}</>}
        </div>
        <PhotoCaption text={data.label || (data.kind === 'video' ? 'סרטון' : '')} />
      </> : <span className="piece-text" dir="auto">{data.text}</span>}
    </div>
  )
}

export default function Canvas({ items, selected, onSelect, onChange, onEdit, onUpload, onDrop, pageId, drawing, onDraw, onErase, paperRef, onView, viewing, editing, onMerge, pages, albumItems, onTransfer, albumTheme, pageMotion }) {
  const frame = useRef(null)
  const gesture = useRef(null)
  const suppressedClick = useRef(null)
  const merge = useRef(null)
  const [mergeTarget, setMergeTarget] = useState(null)
  const [scale, setScale] = useState(1)
  const [screenHeight, setScreenHeight] = useState(() => window.innerHeight)
  const [draft, setDraft] = useState(null)
  const [dropping, setDropping] = useState(false)
  const [erased, setErased] = useState([])
  const [movingDrawing, setMovingDrawing] = useState(null)
  const [inlineVideo, setInlineVideo] = useState(null)
  const transfer = usePageTransfer({ frame, pageId, editing, onAbort: abortGesture })
  const isPlacing = transfer.view?.phase === 'place'
  const isOverview = transfer.view?.phase === 'overview'
  const visiblePage = pages.find(page => page.id === (isPlacing ? transfer.view.target : pageId))
  const visibleItems = isPlacing ? albumItems.filter(item => item.page_id === transfer.view.target) : items
  const drawingItems = items.filter(item => item.data.kind === 'drawing')
  const extendsTo = visibleItems.reduce((bottom, item) => Math.max(bottom, item.data.y + item.data.h + 36), height)
  const paperHeight = Math.max(extendsTo, Math.ceil(screenHeight * (editing ? .72 : 1) / scale))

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
    setMergeTarget(null)
    return () => {
      if (merge.current) clearTimeout(merge.current.timer)
      merge.current = null
    }
  }, [pageId, editing])

  useEffect(() => {
    if (!drawing) {
      setErased([])
      setMovingDrawing(null)
    }
  }, [drawing])

  useEffect(() => { setInlineVideo(null) }, [pageId, editing])
  useEffect(() => { if (viewing) setInlineVideo({ id: null }) }, [viewing])

  useEffect(() => {
    if (editing || viewing || inlineVideo || !items.some(item => item.data.kind === 'video')) return
    const observer = new IntersectionObserver(entries => {
      const first = entries.filter(entry => entry.intersectionRatio >= .2)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (first) setInlineVideo(current => current ?? { id: first.target.dataset.item, startMuted: true })
    }, { threshold: .2 })
    frame.current.querySelectorAll('.piece.video[data-item]').forEach(element => observer.observe(element))
    return () => observer.disconnect()
  }, [items, editing, viewing, inlineVideo])

  function point(event) {
    const bounds = frame.current.getBoundingClientRect()
    return { x: (event.clientX - bounds.left) / scale, y: (event.clientY - bounds.top) / scale }
  }

  function start(event, item) {
    if (!editing || event.button !== 0) return
    const active = gesture.current
    if (active) {
      if (isOverview || isPlacing) return
      if (!mediaKinds.includes(active.item.data.kind) || active.type !== 'touch' || event.pointerType !== 'touch' || active.pointers.size !== 1) return
      event.stopPropagation()
      clearMerge()
      transfer.reset()
      active.capture.setPointerCapture(event.pointerId)
      active.pointers.set(event.pointerId, point(event))
      active.base = { ...active.base, ...active.changes }
      active.pinch = touchMetrics(active.pointers)
      active.usedPinch = true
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
      startX: event.clientX, startY: event.clientY,
      pointers: new Map([[event.pointerId, anchor]]), moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function clearMerge() {
    if (!merge.current) return
    clearTimeout(merge.current.timer)
    merge.current = null
    setMergeTarget(null)
  }

  function abortGesture() {
    clearMerge()
    if (gesture.current?.moved) suppressedClick.current = gesture.current.item.id
    gesture.current = null
    setDraft(null)
  }

  function trackMerge(active) {
    if (!onMerge || active.item.data.kind !== 'photo' || active.pinch || active.pointers.size !== 1) return
    const bounds = frame.current.getBoundingClientRect()
    const x = bounds.left + (active.changes.x + active.base.w / 2) * scale
    const y = bounds.top + (active.changes.y + active.base.h / 2) * scale
    const target = document.elementsFromPoint(x, y).map(element => element.closest('[data-item]'))
      .filter(element => element && frame.current.contains(element))
      .map(element => items.find(item => item.id === element.dataset.item))
      .find(item => item && item.id !== active.item.id &&
        (item.data.kind === 'photo' || (item.data.kind === 'carousel' && item.data.slides.length < maxCarouselPhotos)))
    if (target?.id === merge.current?.targetId) return
    clearMerge()
    if (!target) return
    setMergeTarget(target.id)
    const timer = setTimeout(() => {
      if (gesture.current !== active) return
      clearMerge()
      gesture.current = null
      suppressedClick.current = active.item.id
      setDraft(null)
      onMerge(active.item, target)
    }, 1400)
    merge.current = { targetId: target.id, timer }
  }

  function movement(event) {
    const active = gesture.current
    if (!active?.pointers.has(event.pointerId)) return null
    const next = point(event)
    active.pointers.set(event.pointerId, next)
    if (active.pinch) {
      return pinchGeometry(active.base, active.pinch, touchMetrics(active.pointers), paperHeight)
    }
    if (!active.moved && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < 5) return null
    const dx = next.x - active.anchor.x
    const dy = next.y - active.anchor.y
    active.moved = true
    return {
      x: Math.round(clamp(active.base.x + dx, 0, width - active.base.w)),
      y: Math.round(clamp(active.base.y + dy, 0, paperHeight - active.base.h)),
    }
  }

  function move(event) {
    const active = gesture.current
    if (!active?.pointers.has(event.pointerId)) return
    const phase = transfer.current()?.phase
    if (phase === 'overview' || phase === 'place') {
      transfer.track(event, active)
      return
    }
    const next = movement(event)
    if (!next) return
    active.changes = { ...active.changes, ...next }
    setDraft({ id: active.item.id, ...active.changes })
    const holding = onTransfer && mediaKinds.includes(active.item.data.kind) && !active.usedPinch && transfer.track(event, active)
    if (holding) clearMerge()
    else trackMerge(active)
  }

  function finish(event) {
    const active = gesture.current
    if (!active?.pointers.has(event.pointerId)) return
    const moving = transfer.current()
    if (moving?.phase === 'overview' || moving?.phase === 'place') {
      const valid = moving.phase === 'place' && frame.current.contains(document.elementFromPoint(event.clientX, event.clientY))
      transfer.reset(!valid)
      abortGesture()
      if (valid) {
        const cursor = point(event)
        const { w, h } = active.item.data
        const placement = {
          x: Math.round(clamp(cursor.x - moving.offset.x, 0, Math.max(0, width - w))),
          y: Math.round(clamp(cursor.y - moving.offset.y, 0, Math.max(0, paperHeight - h))),
        }
        if (moving.target === pageId) onChange(active.item.id, placement)
        else onTransfer(active.item, moving.target, placement)
      }
      return
    }
    transfer.reset()
    clearMerge()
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
    if (!editing && item.data.kind === 'video') setInlineVideo({ id: item.id, startMuted: false })
    else if (mediaKinds.includes(item.data.kind)) onView(item, element.querySelector('.photograph'))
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
      className={`canvas-frame page-paper ${editing ? 'is-editing' : ''} ${dropping ? 'file-drop' : ''}${isPlacing ? ' transfer-placing' : ''}`}
      data-paper-pattern={visiblePage?.pattern}
      ref={frame}
      style={{ ...pagePaper(visiblePage?.theme, albumTheme), height: paperHeight * scale }}
      onPointerMove={move}
      onPointerUp={finish}
      onPointerCancel={event => {
        if (gesture.current?.pointers.has(event.pointerId)) {
          if (transfer.current()) transfer.cancel()
          else abortGesture()
        }
      }}
      onLostPointerCapture={event => {
        if (event.target === frame.current && transfer.current()) transfer.cancel()
      }}
      onClick={event => { if (!event.target.closest('[data-item], button')) onSelect(null) }}
      onDragOver={event => { if (editing && event.dataTransfer.types.includes('Files')) { event.preventDefault(); setDropping(true) } }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget)) setDropping(false) }}
      onDrop={event => { event.preventDefault(); setDropping(false); if (editing) onDrop(event.dataTransfer.files) }}
    >
      <div key={pageId} className="canvas-paper" data-page-motion={!editing && pageMotion?.id === pageId ? pageMotion.step : undefined}
        ref={paperRef} style={{ width, height: paperHeight, transform: `scale(${scale})` }} dir="ltr">
        {[...visibleItems].sort((a, b) => a.data.z - b.data.z).map((item, index) => {
          if (item.data.kind === 'drawing') {
            return drawing && erased.includes(item.id) ? null : <SavedDrawing key={item.id} item={item} stack={index + 1} preview={movingDrawing?.id === item.id ? movingDrawing : null} />
          }
          return <Piece key={item.id} item={item} stack={index + 1} selected={selected === item.id} draft={draft?.id === item.id ? draft : null}
            onPointerDown={start} onEdit={onEdit} onActivate={activate} onKeyDown={keyDown}
            viewing={viewing === item.id || (isOverview || isPlacing) && transfer.view.item.id === item.id} editing={editing}
            mergeTarget={mergeTarget === item.id} inlinePlayback={!editing && !viewing && inlineVideo?.id === item.id ? inlineVideo : null}
            stopInline={() => setInlineVideo({ id: null })} />
        })}
        {drawing && <DrawingSurface key={pageId} settings={drawing} drawings={drawingItems} onDraw={onDraw} paperHeight={paperHeight}
          onErase={onErase} onErasePreview={setErased} onMove={onChange} onMovePreview={setMovingDrawing} stack={items.length + 1} />}
      </div>
      {editing && !visibleItems.length && !drawing && !isPlacing && <div className="canvas-empty" dir="rtl">
        <div className="empty-mark"><Image size={28} strokeWidth={1.5} /></div>
        <h2>עמוד חדש לסיפור שלכם</h2>
        <button className="secondary" onClick={onUpload}><Plus size={16} /> הוספת תמונות</button>
      </div>}
      {transfer.view && <PageTransfer view={transfer.view} pages={pages} pageId={pageId} albumTheme={albumTheme}
        items={albumItems} scale={scale} list={transfer.overviewList} Photo={Photo} />}
    </div>
  )
}
