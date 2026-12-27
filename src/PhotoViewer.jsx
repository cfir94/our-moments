import React, { useEffect, useRef } from 'react'
import { Pencil, X } from 'lucide-react'
import { Photo } from './Canvas'
import { width } from './model'

function originTransform(origin, destination, angle) {
  if (!origin?.isConnected) return 'scale(.94)'
  const from = origin.getBoundingClientRect()
  const to = destination.getBoundingClientRect()
  const paper = origin.closest('.canvas-paper')
  const scale = paper ? paper.getBoundingClientRect().width / width : 1
  const x = from.left + from.width / 2 - to.left - to.width / 2
  const y = from.top + from.height / 2 - to.top - to.height / 2
  const sx = origin.offsetWidth * scale / to.width
  const sy = origin.offsetHeight * scale / to.height
  return `translate(${x}px, ${y}px) rotate(${angle}deg) scale(${sx}, ${sy})`
}

export default function PhotoViewer({ item, origin, onClose, onEdit }) {
  const dialog = useRef(null)
  const destination = useRef(null)
  const picture = useRef(null)
  const backdrop = useRef(null)
  const animations = useRef([])
  const closing = useRef(false)
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const duration = reduceMotion ? 0 : 340
  const ratio = origin.offsetWidth / origin.offsetHeight || 1.35
  const source = origin.querySelector('img')?.currentSrc

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    if (duration && picture.current.animate) {
      const entrance = { duration, easing: 'cubic-bezier(.22,.77,.2,1)', fill: 'both' }
      animations.current = [
        picture.current.animate([{ transform: originTransform(origin, destination.current, item.data.rotation) }, { transform: 'none' }], entrance),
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
      picture.current.animate([{ transform }, { transform: originTransform(origin, destination.current, item.data.rotation) }], exit),
      backdrop.current.animate([{ opacity }, { opacity: 0 }], exit),
    ]
    Promise.allSettled(animations.current.map(animation => animation.finished)).then(done)
  }

  const label = item.data.label || 'תמונה מהאלבום'
  return <dialog ref={dialog} className="photo-viewer" aria-label={label} onCancel={event => { event.preventDefault(); close() }}>
    <div className="viewer-backdrop" ref={backdrop} onClick={() => close()} />
    <button className="viewer-close" aria-label="סגירת תמונה" onClick={() => close()} autoFocus><X size={23} /></button>
    <figure className="viewer-stage">
      <div className="viewer-destination" ref={destination} style={{ '--photo-ratio': ratio }}>
        <div className="viewer-picture" ref={picture} onClick={() => close()}>
          <Photo data={item.data} sourceOverride={source} />
        </div>
      </div>
      <figcaption className="viewer-actions">
        {item.data.label && <span>{item.data.label}</span>}
        <button onClick={() => close(() => onEdit(item))}><Pencil size={15} /> עריכת תמונה</button>
      </figcaption>
    </figure>
  </dialog>
}
