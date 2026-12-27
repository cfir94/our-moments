import { isBlankFrame, jpegFromCanvas, previewTimes, videoFrameCanvas } from './videoFrames'

export const videoLimit = 50_000_000
export const videoCompressionThreshold = 6_000_000
export const videoAccept = 'video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm'
const formats = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
}
const extensions = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }

export function videoFormat(file) {
  const type = formats[file.type] ? file.type : extensions[file.name.split('.').pop()?.toLowerCase()]
  return type ? { type, extension: formats[type] } : null
}

export class VideoSizeError extends Error {
  constructor() {
    super('לא הצלחנו לכווץ את הסרטון מתחת ל־50 מ״ב במכשיר הזה. אפשר לנסות להעלות קטע קצר יותר.')
  }
}

export async function prepareVideoUpload(file, onProgress) {
  if (file.size <= videoCompressionThreshold) return file
  try {
    const { compressVideo } = await import('./videoCompression')
    const compressed = await compressVideo(file, videoLimit, onProgress)
    if (compressed) return compressed
  } catch {
    // The original is still usable when it fits the upload limit.
  }
  if (file.size <= videoLimit) return file
  throw new VideoSizeError()
}

function readElementPreview(source, signal) {
  return new Promise(resolve => {
    const video = document.createElement('video')
    let finished = false
    let aspect = 16 / 9
    let duration
    let times = []
    let reading = false
    function finish(poster) {
      if (finished) return
      finished = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      video.onloadeddata = video.onloadedmetadata = video.onseeked = video.onerror = null
      video.removeAttribute('src')
      video.load()
      resolve({ aspect, duration, poster })
    }
    const abort = () => finish()
    const timer = setTimeout(() => finish(), 7500)
    if (signal?.aborted) return finish()
    signal?.addEventListener('abort', abort, { once: true })
    if (!source.startsWith('blob:')) video.crossOrigin = 'anonymous'
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.onloadedmetadata = () => {
      if (video.videoWidth && video.videoHeight) aspect = video.videoWidth / video.videoHeight
      if (Number.isFinite(video.duration)) duration = video.duration
      times = previewTimes(duration)
      const time = times.shift()
      if (time > 0) video.currentTime = time
    }
    video.onerror = () => finish()
    async function capture() {
      if (finished || reading || video.seeking || video.readyState < 2) return
      reading = true
      try {
        const canvas = videoFrameCanvas(video)
        if (canvas && !isBlankFrame(canvas)) {
          finish(await jpegFromCanvas(canvas))
        } else if (times.length) {
          video.currentTime = times.shift()
        } else finish()
      } catch {
        finish()
      } finally {
        reading = false
      }
    }
    video.onseeked = video.onloadeddata = capture
    video.src = source
  })
}

async function readVideoPreview(source, signal) {
  if (!signal?.aborted && typeof VideoDecoder !== 'undefined') {
    try {
      const { decodeVideoPreview } = await import('./videoPosterDecode')
      const preview = await decodeVideoPreview(source, signal)
      if (preview?.poster) return preview
    } catch {
      // Some devices support only the native media element for a given codec.
    }
  }
  return readElementPreview(source, signal)
}

const previewQueues = [Promise.resolve(), Promise.resolve()]
let nextQueue = 0

export function queueVideoPreview(source, signal) {
  const index = nextQueue++ % previewQueues.length
  const result = previewQueues[index].then(() => signal.aborted ? undefined : readVideoPreview(source, signal))
  previewQueues[index] = result.then(() => {}, () => {})
  return result
}

export async function previewVideo(file, format) {
  const source = URL.createObjectURL(file.slice(0, file.size, format.type))
  try {
    return await readVideoPreview(source)
  } finally {
    URL.revokeObjectURL(source)
  }
}

export function formatDuration(duration) {
  if (!Number.isFinite(duration)) return null
  const total = Math.floor(duration)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
