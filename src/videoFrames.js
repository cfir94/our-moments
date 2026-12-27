export function previewTimes(duration) {
  if (!Number.isFinite(duration) || duration < .12) return [0]
  return [Math.min(1.5, duration * .24), duration * .47, duration * .72, 0]
}

export function isBlankFrame(image) {
  const sample = document.createElement('canvas')
  sample.width = sample.height = 20
  const context = sample.getContext('2d', { willReadFrequently: true })
  context.drawImage(image, 0, 0, 20, 20)
  const { data } = context.getImageData(0, 0, 20, 20)
  let visible = 0
  for (let i = 0; i < data.length; i += 4) {
    if (Math.max(data[i], data[i + 1], data[i + 2]) > 24) visible++
  }
  return visible < 8
}

export function jpegFromCanvas(canvas) {
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type: 'image/jpeg', quality: .84 })
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .84))
}

export function videoFrameCanvas(video) {
  if (video.readyState < 2 || video.seeking || !video.videoWidth || !video.videoHeight) return null
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 850 / Math.max(video.videoWidth, video.videoHeight))
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
  return canvas
}
