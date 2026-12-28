import { useEffect, useRef, useState } from 'react'

const controls = '[data-view-controls]'
const albumPage = '.canvas-frame, .album-view-empty'
const dockedPencil = { kind: 'docked' }

function blankPage(target) {
  return target.closest(albumPage) && !target.closest('[data-item], button')
}

function pencilPosition(x, y) {
  return {
    kind: 'mouse',
    x: Math.max(12, Math.min(x + 14, window.innerWidth - 62)),
    y: Math.max(12, Math.min(y < window.innerHeight - 132 ? y + 14 : y - 63, window.innerHeight - 62)),
  }
}

export function useAlbumViewControls(enabled, pageId) {
  const [position, setPosition] = useState(null)
  const tap = useRef(null)
  const timer = useRef(null)

  useEffect(() => {
    tap.current = null
    setPosition(null)
    return () => clearTimeout(timer.current)
  }, [enabled, pageId])

  function onPointerDown(event) {
    if (!enabled || event.pointerType === 'mouse') return
    tap.current = event.isPrimary && blankPage(event.target)
      ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null
  }

  function onPointerMove(event) {
    if (!enabled) return
    if (event.pointerType !== 'mouse') {
      const start = tap.current
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9) tap.current = null
      return
    }
    clearTimeout(timer.current)
    if (event.buttons || event.target.closest(controls) || !event.target.closest(albumPage)) return
    const { clientX: x, clientY: y } = event
    setPosition(current => current?.kind === 'mouse' && Math.hypot(x - current.x - 24, y - current.y - 24) < 72
      ? current : pencilPosition(x, y))
    timer.current = setTimeout(() => setPosition(null), 2700)
  }

  function onPointerUp(event) {
    if (!enabled || tap.current?.id !== event.pointerId) return
    const start = tap.current
    tap.current = null
    if (!blankPage(event.target) || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9) return
    clearTimeout(timer.current)
    setPosition(current => current ? null : dockedPencil)
  }

  return {
    position: enabled ? position : null,
    handlers: {
      onPointerDown, onPointerMove, onPointerUp,
      onPointerCancel: () => { tap.current = null },
    },
  }
}
