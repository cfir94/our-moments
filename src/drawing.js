import { clamp, height, width } from './model'

export const inks = [
  { name: 'חום דיו', value: '#4b3438' },
  { name: 'ורוד שושנה', value: '#b35079' },
  { name: 'סגול', value: '#7653a5' },
  { name: 'ירוק מרווה', value: '#56785e' },
  { name: 'כחול', value: '#477ba4' },
  { name: 'זהב', value: '#c18835' },
]

export function setCanvasSize(canvas, w, h) {
  const scale = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(6000000 / (w * h)), 8192 / Math.max(w, h))
  canvas.width = Math.ceil(w * scale)
  canvas.height = Math.ceil(h * scale)
  const context = canvas.getContext('2d')
  context.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0)
  return context
}

export function paintLine(context, points, color, lineWidth) {
  if (!points?.length) return
  context.beginPath()
  if (points.length === 1) {
    context.fillStyle = color
    context.arc(points[0][0], points[0][1], lineWidth / 2, 0, Math.PI * 2)
    context.fill()
    return
  }

  context.strokeStyle = color
  context.lineWidth = lineWidth
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.moveTo(...points[0])
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const [nextX, nextY] = points[i + 1]
    context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2)
  }
  context.lineTo(...points.at(-1))
  context.stroke()
}

export function makeDrawing(pageId, items, stroke) {
  const stride = Math.ceil(stroke.points.length / 850)
  const points = stroke.points.filter((_, index) => index % stride === 0 || index === stroke.points.length - 1)
  const padding = Math.ceil(stroke.lineWidth / 2) + 2
  const xs = points.map(point => point[0])
  const ys = points.map(point => point[1])
  const x = Math.max(0, Math.min(...xs) - padding)
  const y = Math.max(0, Math.min(...ys) - padding)
  return {
    id: crypto.randomUUID(),
    page_id: pageId,
    created_at: new Date().toISOString(),
    data: {
      kind: 'drawing', color: stroke.color, lineWidth: stroke.lineWidth, x, y,
      w: Math.min(width, Math.max(...xs) + padding) - x,
      h: Math.min(stroke.paperHeight ?? height, Math.max(...ys) + padding) - y,
      z: items.reduce((top, item) => Math.max(top, item.data.z), 0) + 1,
      points: points.map(([px, py]) => [px - x, py - y]),
    },
  }
}

export function pointsFromEvent(event, bounds, paperHeight = height) {
  const samples = event.getCoalescedEvents?.()
  return (samples?.length ? samples : [event]).map(point => [
    Math.round(clamp((point.clientX - bounds.left) * width / bounds.width, 0, width)),
    Math.round(clamp((point.clientY - bounds.top) * paperHeight / bounds.height, 0, paperHeight)),
  ])
}

export function hitsStroke(stroke, point, margin) {
  const x = point[0] - stroke.x
  const y = point[1] - stroke.y
  const radius = margin + stroke.lineWidth / 2
  if (x < -radius || y < -radius || x > stroke.w + radius || y > stroke.h + radius) return false
  return stroke.points.some(([ax, ay], i) => {
    const [bx, by] = stroke.points[i + 1] ?? stroke.points[i]
    const dx = bx - ax
    const dy = by - ay
    const length = dx * dx + dy * dy
    const near = length ? clamp(((x - ax) * dx + (y - ay) * dy) / length, 0, 1) : 0
    return (x - ax - dx * near) ** 2 + (y - ay - dy * near) ** 2 <= radius ** 2
  })
}
