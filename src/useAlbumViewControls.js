import { useEffect, useRef, useState } from 'react'

const controls = '[data-view-controls]'
const albumPage = '.canvas-frame, .album-view-empty'

function blankPage(target) {
  return target.closest(albumPage) && !target.closest('[data-item], button')
}

export function useAlbumViewControls(enabled, pageId) {
  const [input, setInput] = useState(null)
  const tap = useRef(null)

  useEffect(() => {
    tap.current = null
    setInput(current => enabled && current === 'mouse' ? current : null)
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
    if (event.buttons || event.target.closest(controls)) return
    const fromBottom = window.innerHeight - event.clientY
    setInput(current => fromBottom <= (current === 'mouse' ? 90 : 32) ? 'mouse' : null)
  }

  function onPointerUp(event) {
    if (!enabled || tap.current?.id !== event.pointerId) return
    const start = tap.current
    tap.current = null
    if (!blankPage(event.target) || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9) return
    setInput(current => current === 'touch' ? null : 'touch')
  }

  return {
    input: enabled ? input : null,
    handlers: {
      onPointerDown, onPointerMove, onPointerUp,
      onPointerCancel: () => { tap.current = null },
      onPointerLeave: event => {
        if (event.pointerType === 'mouse') setInput(current => current === 'mouse' ? null : current)
      },
    },
  }
}
