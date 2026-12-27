import React, { useEffect, useRef } from 'react'
import { Check, Eraser, Move, PencilLine, Undo2 } from 'lucide-react'
import { clamp, width } from './model'
import { hitsStroke, inks, paintLine, pointsFromEvent, setCanvasSize } from './drawing'

export function DrawingTools({ settings, update, canUndo, undo, finish }) {
  return <div className="drawing-tools" aria-label="כלי ציור">
    <div className="drawing-toolset">
      <button className="tool-button" aria-pressed={settings.tool === 'pen'} onClick={() => update({ tool: 'pen' })}><PencilLine size={17} /> עט</button>
      <button className="tool-button" aria-pressed={settings.tool === 'eraser'} onClick={() => update({ tool: 'eraser' })}><Eraser size={17} /> מחק</button>
      <button className="tool-button" title="גרירת קו מצויר" aria-pressed={settings.tool === 'move'} onClick={() => update({ tool: 'move' })}><Move size={17} /> הזזה</button>
      <button className="icon-button" disabled={!canUndo} title="ביטול הקו האחרון" aria-label="ביטול הקו האחרון" onClick={undo}><Undo2 size={19} /></button>
    </div>
    <div className="drawing-toolset" aria-label="צבע הקו">
      {inks.map(ink => <button key={ink.value} className="ink-swatch" title={ink.name} aria-label={ink.name}
        aria-pressed={settings.color === ink.value} style={{ '--swatch': ink.value }}
        onClick={() => update({ color: ink.value, tool: 'pen' })} />)}
      <input className="custom-ink" type="color" value={settings.color} aria-label="צבע מותאם" title="צבע מותאם"
        onChange={event => update({ color: event.target.value, tool: 'pen' })} />
    </div>
    <div className="drawing-toolset" aria-label="עובי הקו">
      {[3, 6, 12].map(size => <button key={size} className="ink-size" aria-label={`עובי ${size}`} title={`עובי ${size}`}
        aria-pressed={settings.lineWidth === size} onClick={() => update({ lineWidth: size, tool: 'pen' })}>
        <span style={{ '--line-width': `${size}px` }} />
      </button>)}
    </div>
    <label className="pen-only"><input type="checkbox" checked={settings.penOnly} onChange={event => update({ penOnly: event.target.checked })} /> עט מגע בלבד</label>
    <button className="tool-button finish-drawing" onClick={finish}><Check size={17} /> סיום ציור</button>
  </div>
}

export function SavedDrawing({ item, stack, preview }) {
  const canvas = useRef(null)
  const { data } = item
  useEffect(() => {
    const context = setCanvasSize(canvas.current, data.w, data.h)
    paintLine(context, data.points, data.color, data.lineWidth)
  }, [data])
  return <canvas className="saved-drawing" ref={canvas} data-drawing={item.id}
    style={{ left: preview?.x ?? data.x, top: preview?.y ?? data.y, width: data.w, height: data.h, zIndex: stack }} aria-hidden="true" />
}

export function DrawingSurface({ settings, drawings, onDraw, onErase, onErasePreview, onMove, onMovePreview, stack, paperHeight }) {
  const canvas = useRef(null)
  const context = useRef(null)
  const gesture = useRef(null)
  const animation = useRef(0)

  useEffect(() => {
    context.current = setCanvasSize(canvas.current, width, paperHeight)
    return () => {
      cancelAnimationFrame(animation.current)
      animation.current = 0
    }
  }, [paperHeight])

  function sample(event) {
    const active = gesture.current
    const points = pointsFromEvent(event.nativeEvent, active.bounds, active.paperHeight)
    const margin = 10 * width / active.bounds.width
    if (active.tool === 'move') {
      const [x, y] = points.at(-1)
      if (!active.anchor) {
        active.anchor = [x, y]
        active.item = [...drawings].sort((a, b) => b.data.z - a.data.z).find(item => hitsStroke(item.data, [x, y], margin))
      }
      if (active.item) {
        const { data, id } = active.item
        active.moved = {
          id, x: clamp(data.x + x - active.anchor[0], 0, width - data.w),
          y: clamp(data.y + y - active.anchor[1], 0, active.paperHeight - data.h),
        }
        onMovePreview(active.moved)
      }
      return
    }
    if (active.tool === 'eraser') {
      const previousCount = active.erased.size
      for (const item of drawings) {
        if (!active.erased.has(item.id) && points.some(point => hitsStroke(item.data, point, margin))) active.erased.add(item.id)
      }
      if (active.erased.size !== previousCount) onErasePreview([...active.erased])
      return
    }
    for (const point of points) {
      const last = active.points.at(-1)
      if (!last || point[0] !== last[0] || point[1] !== last[1]) active.points.push(point)
    }
    if (animation.current) return
    animation.current = requestAnimationFrame(() => {
      animation.current = 0
      context.current.clearRect(0, 0, width, paperHeight)
      paintLine(context.current, active.points, active.color, active.lineWidth)
    })
  }

  function start(event) {
    if (event.button !== 0 || gesture.current || (settings.penOnly && event.pointerType !== 'pen')) return
    event.stopPropagation()
    canvas.current.setPointerCapture(event.pointerId)
    gesture.current = {
      pointerId: event.pointerId, bounds: canvas.current.getBoundingClientRect(), paperHeight,
      tool: settings.tool, color: settings.color, lineWidth: settings.lineWidth, points: [], erased: new Set(),
    }
    sample(event)
  }

  function move(event) {
    if (gesture.current?.pointerId === event.pointerId) sample(event)
  }

  function finish(event, cancelled = false) {
    const active = gesture.current
    if (active?.pointerId !== event.pointerId) return
    if (!cancelled) sample(event)
    gesture.current = null
    cancelAnimationFrame(animation.current)
    animation.current = 0
    context.current.clearRect(0, 0, width, paperHeight)
    onErasePreview([])
    onMovePreview(null)
    if (cancelled) return
    if (active.moved) {
      const { id, x, y } = active.moved
      if (x !== active.item.data.x || y !== active.item.data.y) onMove(id, { x, y })
    }
    if (active.erased.size) onErase([...active.erased])
    if (active.points.length) onDraw(active)
  }

  return <canvas className={`drawing-surface ${settings.tool}`} ref={canvas} style={{ zIndex: stack }} aria-label="משטח ציור"
    onPointerDown={start} onPointerMove={move} onPointerUp={finish}
    onPointerCancel={event => finish(event, true)} onLostPointerCapture={event => finish(event, true)} />
}
