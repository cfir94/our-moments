import { useEffect, useRef, useState } from 'react'

const controls = '[data-view-controls]'
const albumPage = '.canvas-frame, .album-view-empty'

function blankPage(target) {
  return target.closest(albumPage) && !target.closest('[data-item], button')
}

export function useAlbumViewControls(enabled, pageId, turnPage) {
  const [input, setInput] = useState(null)
  const tap = useRef(null)
  const suppressClickUntil = useRef(0)

  useEffect(() => {
    tap.current = null
    setInput(current => enabled && current === 'mouse' ? current : null)
  }, [enabled, pageId])

  function onPointerDown(event) {
    if (!enabled || event.pointerType === 'mouse') return
    suppressClickUntil.current = 0
    tap.current = event.isPrimary && event.target.closest(albumPage) && !event.target.closest('.inline-video')
      ? {
        id: event.pointerId, x: event.clientX, y: event.clientY, blank: blankPage(event.target),
        media: event.target.closest('[data-item][role="button"]'),
      } : null
  }

  function onPointerMove(event) {
    if (!enabled) return
    if (event.pointerType !== 'mouse') {
      const start = tap.current
      if (start?.id === event.pointerId && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 9) start.moved = true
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
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) >= 52 && Math.abs(dx) > Math.abs(dy) * 1.35) {
      suppressClickUntil.current = performance.now() + 360
      turnPage(dx < 0 ? 1 : -1)
      return
    }
    if (start.moved || Math.hypot(dx, dy) > 9) return
    if (start.media && start.media === event.target.closest('[data-item]')) {
      suppressClickUntil.current = performance.now() + 360
      start.media.click()
    } else if (start.blank && blankPage(event.target)) {
      setInput(current => current === 'touch' ? null : 'touch')
    }
  }

  return {
    input: enabled ? input : null,
    handlers: {
      onPointerDown, onPointerMove, onPointerUp,
      onClickCapture: event => {
        if (performance.now() < suppressClickUntil.current && event.detail !== 0) {
          event.preventDefault()
          event.stopPropagation()
        }
      },
      onPointerCancel: () => { tap.current = null },
      onPointerLeave: event => {
        if (event.pointerType === 'mouse') setInput(current => current === 'mouse' ? null : current)
      },
    },
  }
}
