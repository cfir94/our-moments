import { useCallback, useEffect, useRef, useState } from 'react'
import { clamp } from './model'

const fitted = { scale: 1, x: 0, y: 0 }
const maxScale = 5
const point = event => ({ x: event.clientX, y: event.clientY })
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const center = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export function usePhotoZoom({ enabled, viewport, surface, onSwipe }) {
  const [zoom, setZoom] = useState(fitted)
  const displayed = useRef(fitted)
  const pointers = useRef(new Map())
  const gesture = useRef(null)
  const lastTap = useRef(null)

  const display = useCallback(({ scale, x, y }) => {
    const bounds = viewport.current.getBoundingClientRect()
    const limitX = (scale - 1) * bounds.width / 2
    const limitY = (scale - 1) * bounds.height / 2
    const next = scale === 1 ? fitted : { scale, x: clamp(x, -limitX, limitX), y: clamp(y, -limitY, limitY) }
    displayed.current = next
    setZoom(next)
  }, [viewport])

  const scaleFrom = useCallback((base, scale, start, end = start) => {
    scale = clamp(scale, 1, maxScale)
    const bounds = viewport.current.getBoundingClientRect()
    const origin = { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }
    start ??= origin
    end ??= start
    const factor = scale / base.scale
    display({
      scale,
      x: end.x - origin.x - (start.x - origin.x - base.x) * factor,
      y: end.y - origin.y - (start.y - origin.y - base.y) * factor,
    })
  }, [display, viewport])

  useEffect(() => {
    if (!enabled) return
    const element = surface.current
    function wheel(event) {
      event.preventDefault()
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.current.clientHeight : 1
      const base = displayed.current
      scaleFrom(base, base.scale * Math.exp(-event.deltaY * unit * .003), point(event))
    }
    const resize = new ResizeObserver(() => display(displayed.current))
    resize.observe(viewport.current)
    element.addEventListener('wheel', wheel, { passive: false })
    return () => {
      resize.disconnect()
      element.removeEventListener('wheel', wheel)
    }
  }, [enabled, surface, viewport, scaleFrom, display])

  function start(event) {
    const active = pointers.current
    if (event.button !== 0 || active.size >= 2) return
    active.set(event.pointerId, point(event))
    event.currentTarget.setPointerCapture(event.pointerId)
    const [a, b] = active.values()
    const base = displayed.current
    if (b) {
      lastTap.current = null
      gesture.current = { base, start: center(a, b), distance: Math.max(1, distance(a, b)) }
    } else {
      gesture.current = { base, start: a, canTapOrSwipe: true }
    }
  }

  function move(event) {
    const active = pointers.current
    if (!active.has(event.pointerId)) return
    active.set(event.pointerId, point(event))
    const [a, b] = active.values()
    const current = gesture.current
    if (b) {
      scaleFrom(current.base, current.base.scale * distance(a, b) / current.distance, current.start, center(a, b))
      return
    }
    if (!current.moved) current.moved = distance(a, current.start) > 8
    if (current.moved && current.base.scale > 1) {
      display({ scale: current.base.scale, x: current.base.x + a.x - current.start.x, y: current.base.y + a.y - current.start.y })
    }
  }

  function finish(event, cancelled = false) {
    const active = pointers.current
    if (!active.delete(event.pointerId)) return
    const current = gesture.current
    const [remaining] = active.values()
    gesture.current = remaining ? { base: displayed.current, start: remaining } : null
    if (!current.canTapOrSwipe || cancelled) {
      lastTap.current = null
      return
    }
    const at = point(event)
    if (!current.moved && distance(at, current.start) <= 8) {
      const previous = lastTap.current
      if (previous && event.timeStamp - previous.time <= 330 && distance(previous.at, at) <= 30) {
        if (displayed.current.scale > 1) display(fitted)
        else scaleFrom(fitted, 2.5, at)
        lastTap.current = null
      } else {
        lastTap.current = { at, time: event.timeStamp }
      }
      return
    }
    lastTap.current = null
    const dx = at.x - current.start.x
    const dy = at.y - current.start.y
    if (current.base.scale === 1 && event.pointerType === 'touch' && Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy) * 1.25) {
      onSwipe(dx < 0 ? 1 : -1)
    }
  }

  return {
    zoom,
    canZoomIn: zoom.scale < maxScale,
    changeZoom: factor => scaleFrom(displayed.current, displayed.current.scale * factor),
    pan: (x, y) => {
      const base = displayed.current
      display({ ...base, x: base.x + x, y: base.y + y })
    },
    reset: () => {
      pointers.current.clear()
      gesture.current = null
      lastTap.current = null
      display(fitted)
    },
    handlers: enabled ? {
      onPointerDown: start, onPointerMove: move,
      onPointerUp: finish, onPointerCancel: event => finish(event, true),
      onLostPointerCapture: event => finish(event, true),
    } : {},
  }
}
