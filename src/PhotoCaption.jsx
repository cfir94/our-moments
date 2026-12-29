import React, { useLayoutEffect, useRef } from 'react'

export const maxPhotoCaption = 110

export default function PhotoCaption({ text }) {
  const frame = useRef(null)
  const label = useRef(null)
  useLayoutEffect(() => {
    if (!text) return
    const area = frame.current
    const words = label.current
    let active = true
    function fit() {
      if (!active || !area.clientWidth || !area.clientHeight) return
      const available = area.clientHeight - 4
      let min = 6
      let max = 24
      while (min < max) {
        const candidate = Math.ceil((min + max) / 2)
        words.style.fontSize = `${candidate}px`
        if (words.scrollHeight <= available && words.scrollWidth <= area.clientWidth) min = candidate
        else max = candidate - 1
      }
      words.style.fontSize = `${min}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(area)
    document.fonts?.ready.then(fit)
    return () => { active = false; observer.disconnect() }
  }, [text])
  return <span ref={frame} className="photo-label fitted-caption">
    {text && <span ref={label} dir="auto">{text}</span>}
  </span>
}
