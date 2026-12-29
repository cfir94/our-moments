import React, { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, X } from 'lucide-react'
import { Photo, VideoPlayer } from './Canvas'
import { carouselCoverIndex, itemNames, width } from './model'

function originTransform(origin, destination, angle, visibleAspect) {
  if (!origin?.isConnected) return 'scale(.94)'
  const from = origin.getBoundingClientRect()
  const to = destination.getBoundingClientRect()
  const paper = origin.closest('.canvas-paper')
  const scale = paper ? paper.getBoundingClientRect().width / width : 1
  const x = from.left + from.width / 2 - to.left - to.width / 2
  const y = from.top + from.height / 2 - to.top - to.height / 2
  const visibleWidth = visibleAspect ? Math.min(origin.offsetWidth, origin.offsetHeight * visibleAspect) : origin.offsetWidth
  const visibleHeight = visibleAspect ? visibleWidth / visibleAspect : origin.offsetHeight
  const sx = visibleWidth * scale / to.width
  const sy = visibleHeight * scale / to.height
  return `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${sx}, ${sy})`
}

export default function PhotoViewer({ item, origin, photos, onClose, onEdit }) {
  const dialog = useRef(null)
  const destination = useRef(null)
  const picture = useRef(null)
  const backdrop = useRef(null)
  const animations = useRef([])
  const closing = useRef(false)
  const swipe = useRef(null)
  const coverIndex = item.data.kind === 'carousel' ? carouselCoverIndex(item.data) : undefined
  const openingIndex = photos?.findIndex(entry => entry.item.id === item.id && entry.slide === coverIndex) ?? -1
  const gallery = openingIndex >= 0 ? photos : [{ item, photo: item.data.slides?.[coverIndex] ?? item.data }]
  const [index, setIndex] = useState(() => Math.max(0, openingIndex))
  const [natural, setNatural] = useState(null)
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const duration = reduceMotion ? 0 : 340
  const isVideo = item.data.kind === 'video'
  const current = gallery[index]
  const canNavigate = !isVideo && gallery.length > 1
  const onOpeningPhoto = index === Math.max(0, openingIndex)
  const image = origin.querySelector('img')
  const fullPhoto = !isVideo && !(current.photo.edits?.zoom > 100)
  const visibleAspect = fullPhoto ? (image?.naturalWidth / image?.naturalHeight || item.data.aspect) : undefined
  const ratio = isVideo ? item.data.aspect || 16 / 9
    : (onOpeningPhoto && !fullPhoto ? origin.offsetWidth / origin.offsetHeight : null)
      || current.photo.aspect || (natural?.index === index ? natural.aspect : null)
      || (onOpeningPhoto ? visibleAspect || origin.offsetWidth / origin.offsetHeight : null) || 1.35
  const source = image?.currentSrc

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    if (duration && picture.current.animate) {
      const entrance = { duration, easing: 'cubic-bezier(.22,.77,.2,1)', fill: 'both' }
      animations.current = [
        picture.current.animate([{ transform: originTransform(origin, destination.current, item.data.rotation, visibleAspect) }, { transform: 'none' }], entrance),
        backdrop.current.animate([{ opacity: 0 }, { opacity: 1 }], entrance),
      ]
    }
    return () => {
      animations.current.forEach(animation => animation.cancel())
      element.close()
    }
  }, [])

  function close(after = onClose) {
    if (closing.current) return
    closing.current = true
    dialog.current.classList.add('viewer-closing')
    const done = () => {
      dialog.current?.close()
      origin.closest('[data-item]')?.focus({ preventScroll: true })
      after()
    }
    if (!duration || !picture.current.animate) {
      done()
      return
    }
    const transform = getComputedStyle(picture.current).transform
    const opacity = getComputedStyle(backdrop.current).opacity
    animations.current.forEach(animation => animation.cancel())
    const exit = { duration: 260, easing: 'cubic-bezier(.4,0,.28,1)', fill: 'both' }
    animations.current = [
      picture.current.animate([{ transform }, onOpeningPhoto
        ? { transform: originTransform(origin, destination.current, item.data.rotation, visibleAspect) }
        : { transform: 'scale(.97)', opacity: 0 }], exit),
      backdrop.current.animate([{ opacity }, { opacity: 0 }], exit),
    ]
    Promise.allSettled(animations.current.map(animation => animation.finished)).then(done)
  }

  function navigate(step) {
    if (canNavigate && !closing.current) setIndex(current => (current + step + gallery.length) % gallery.length)
  }

  function onKey(event) {
    if (!canNavigate || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    navigate(event.key === 'ArrowLeft' ? 1 : -1)
  }

  function startSwipe(event) {
    if (!canNavigate || event.pointerType !== 'touch' || !event.isPrimary) return
    swipe.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function finishSwipe(event) {
    const start = swipe.current
    if (start?.pointer !== event.pointerId) return
    swipe.current = null
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy) * 1.25) navigate(dx < 0 ? 1 : -1)
  }

  const kind = itemNames[item.data.kind]
  const label = item.data.label || `${kind} מהאלבום`
  const caption = current.photo.label || current.item.data.label
  const photo = { ...current.photo, label: caption || `תמונה ${index + 1} מתוך ${gallery.length}` }
  return <dialog ref={dialog} className={`photo-viewer ${isVideo ? 'video-viewer' : ''} ${canNavigate ? 'carousel-viewer' : ''}`} aria-label={label}
    onCancel={event => { event.preventDefault(); close() }} onKeyDown={onKey}>
    <div className="viewer-backdrop" ref={backdrop} onClick={() => close()} />
    <button className="viewer-close" aria-label={`סגירת ${kind}`} onClick={() => close()} autoFocus><X size={23} /></button>
    <figure className="viewer-stage">
      <div className="viewer-destination" ref={destination} style={{ '--photo-ratio': ratio }}>
        <div className="viewer-picture" ref={picture} onClick={isVideo || canNavigate ? undefined : () => close()}
          onPointerDown={startSwipe} onPointerUp={finishSwipe} onPointerCancel={() => { swipe.current = null }}>
          {isVideo ? <VideoPlayer path={item.data.videoPath} poster={source} label={label} />
            : <Photo key={index} data={photo} sourceOverride={onOpeningPhoto ? source : undefined}
              onImageLoad={image => setNatural({ index, aspect: image.naturalWidth / image.naturalHeight })} />}
        </div>
        {canNavigate && <>
          <button className="carousel-nav carousel-previous" aria-label="התמונה הקודמת" onClick={() => navigate(-1)}><ChevronRight size={24} /></button>
          <button className="carousel-nav carousel-next" aria-label="התמונה הבאה" onClick={() => navigate(1)}><ChevronLeft size={24} /></button>
        </>}
      </div>
      <figcaption className="viewer-actions">
        {caption && <span>{caption}</span>}
        {canNavigate && <span className="carousel-position" dir="ltr" aria-live="polite">{index + 1} / {gallery.length}</span>}
        {onEdit && <button onClick={() => close(() => onEdit(current.item))}><Pencil size={15} /> עריכת {itemNames[current.item.data.kind]}</button>}
      </figcaption>
    </figure>
  </dialog>
}
