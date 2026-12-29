import { useEffect, useRef, useState } from 'react'

export const newPageTarget = 'new'
const bottomHoldTime = 1400
const pageHoldTime = 520

function scrollStep(value, start, end) {
  if (value > end - 55 && value <= end) return Math.ceil((value - end + 55) / 5)
  if (value >= start && value < start + 55) return -Math.ceil((start + 55 - value) / 5)
  return 0
}

export function usePageTransfer({ frame, pageId, editing, onAbort }) {
  const session = useRef(null)
  const overviewList = useRef(null)
  const [view, setView] = useState(null)
  const phase = view?.phase

  function show(current) {
    setView({ ...current })
  }

  function reset(restoreScroll = false) {
    const current = session.current
    if (!current) return
    clearTimeout(current.timer)
    session.current = null
    setView(null)
    if (restoreScroll && current.phase === 'place') {
      requestAnimationFrame(() => {
        if (frame.current?.isConnected) window.scrollTo(0, current.sourceScroll)
      })
    }
  }

  useEffect(() => {
    setView(null)
    return () => {
      clearTimeout(session.current?.timer)
      session.current = null
    }
  }, [pageId, editing])

  function cancel() {
    const current = session.current
    if (!current) return
    reset(true)
    onAbort()
    if (frame.current?.hasPointerCapture(current.pointerId)) frame.current.releasePointerCapture(current.pointerId)
  }

  function checkPage(current) {
    const target = document.elementFromPoint(current.x, current.y)
      ?.closest('[data-transfer-page]')?.dataset.transferPage ?? null
    if (target === current.target) return
    clearTimeout(current.timer)
    current.target = target
    show(current)
    if (!target) return
    current.timer = setTimeout(() => {
      if (session.current !== current) return
      current.phase = 'place'
      show(current)
      window.scrollTo(0, 0)
    }, pageHoldTime)
  }

  function track(event, gesture) {
    const current = session.current ?? {
      phase: 'drag', item: gesture.item, pointerId: event.pointerId, target: null,
      offset: { x: gesture.anchor.x - gesture.base.x, y: gesture.anchor.y - gesture.base.y },
    }
    current.x = event.clientX
    current.y = event.clientY
    if (!session.current) {
      session.current = current
      show(current)
    }

    if (current.phase === 'overview') {
      checkPage(current)
      show(current)
      return true
    }
    if (current.phase === 'place') {
      show(current)
      return true
    }

    const nearBottom = current.y >= window.innerHeight - 76
    if (nearBottom && current.phase === 'drag') {
      current.phase = 'hold'
      show(current)
      current.timer = setTimeout(() => {
        if (session.current !== current) return
        try {
          frame.current.setPointerCapture(current.pointerId)
        } catch {
          reset()
          return
        }
        current.sourceScroll = window.scrollY
        current.phase = 'overview'
        show(current)
      }, bottomHoldTime)
    } else if (!nearBottom && current.phase === 'hold') {
      clearTimeout(current.timer)
      current.phase = 'drag'
      show(current)
    }
    return nearBottom
  }

  useEffect(() => {
    if (phase !== 'overview' && phase !== 'place') return
    const keydown = event => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      cancel()
    }
    const timer = setInterval(() => {
      const current = session.current
      if (!current) return
      if (current.phase === 'overview' && overviewList.current) {
        const list = overviewList.current
        const bounds = list.getBoundingClientRect()
        const top = list.scrollTop
        list.scrollTop += scrollStep(current.y, bounds.top, bounds.bottom)
        if (list.scrollTop !== top) checkPage(current)
      } else if (current.phase === 'place') {
        window.scrollBy(0, scrollStep(current.y, 0, window.innerHeight))
      }
    }, 32)
    window.addEventListener('keydown', keydown)
    window.addEventListener('blur', cancel)
    return () => {
      clearInterval(timer)
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('blur', cancel)
    }
  }, [phase])

  return {
    view, overviewList, track, reset, cancel,
    current: () => session.current,
  }
}
