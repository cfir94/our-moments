import React, { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Minus, Pencil, Plus, X } from 'lucide-react'
import { Photo, VideoPlayer } from './Canvas'
import { carouselCoverIndex, itemNames, width } from './model'
import { usePhotoZoom } from './usePhotoZoom'

const arrowPan = { ArrowLeft: [70, 0], ArrowRight: [-70, 0], ArrowUp: [0, 70], ArrowDown: [0, -70] }
const zoomStep = 1.45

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
  const zoomLayer = useRef(null)
  const backdrop = useRef(null)
  const animations = useRef([])
  const closing = useRef(false)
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
  const { zoom, canZoomIn, changeZoom, pan, reset, handlers } = usePhotoZoom({
    enabled: !isVideo, viewport: destination, surface: picture, onSwipe: navigate,
  })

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
    if (zoom.scale > 1) {
      const layer = zoomLayer.current
      animations.current.push(layer.animate([{ transform: getComputedStyle(layer).transform }, { transform: 'none' }], exit))
    }
    Promise.allSettled(animations.current.map(animation => animation.finished)).then(done)
  }

  function navigate(step) {
    if (!canNavigate || closing.current) return
    reset()
    setIndex(current => (current + step + gallery.length) % gallery.length)
  }

  function onKey(event) {
    if (isVideo || closing.current || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === '+' || event.key === '=') changeZoom(zoomStep)
    else if (event.key === '-') changeZoom(1 / zoomStep)
    else if (event.key === '0') reset()
    else if (zoom.scale > 1 && arrowPan[event.key]) pan(...arrowPan[event.key])
    else if (canNavigate && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) navigate(event.key === 'ArrowLeft' ? 1 : -1)
    else return
    event.preventDefault()
  }

  const kind = itemNames[item.data.kind]
  const label = item.data.label || `${kind} מהאלבום`
  const caption = current.photo.label || current.item.data.label
  const photo = { ...current.photo, label: caption || `תמונה ${index + 1} מתוך ${gallery.length}` }
  return <dialog ref={dialog} className={`photo-viewer ${isVideo ? 'video-viewer' : ''} ${canNavigate ? 'carousel-viewer' : ''}`} aria-label={label}
    onCancel={event => { event.preventDefault(); close() }} onKeyDown={onKey}>
    <div className="viewer-backdrop" ref={backdrop} onClick={() => close()} />
    <button className="viewer-close" aria-label={`סגירת ${kind}`} onClick={() => close()} autoFocus><X size={23} /></button>
    {!isVideo && <div className="viewer-zoom-controls" role="group" aria-label="זום בתמונה" dir="ltr">
      <button type="button" aria-label="הקטנת זום" onClick={() => changeZoom(1 / zoomStep)} disabled={zoom.scale === 1}><Minus size={18} /></button>
      <button type="button" aria-label="איפוס זום" title="איפוס זום" onClick={reset}>{Math.round(zoom.scale * 100)}%</button>
      <button type="button" aria-label="הגדלת זום" onClick={() => changeZoom(zoomStep)} disabled={!canZoomIn}><Plus size={18} /></button>
    </div>}
    <figure className="viewer-stage">
      <div className="viewer-destination" ref={destination} style={{ '--photo-ratio': ratio }}>
        <div className={`viewer-picture${!isVideo ? ' zoomable-picture' : ''}${zoom.scale > 1 ? ' is-zoomed' : ''}`} ref={picture} {...handlers}>
          {isVideo ? <VideoPlayer path={item.data.videoPath} poster={source} label={label} />
            : <div className="viewer-zoom-layer" ref={zoomLayer} style={{ transform: `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` }}>
              <Photo key={index} data={photo} sourceOverride={onOpeningPhoto ? source : undefined}
                onImageLoad={image => setNatural({ index, aspect: image.naturalWidth / image.naturalHeight })} />
            </div>}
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
