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

export function readVideoPreview(source, signal) {
  return new Promise(resolve => {
    const video = document.createElement('video')
    let finished = false
    let aspect = 16 / 9
    let duration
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
    const timer = setTimeout(finish, 6500)
    if (signal?.aborted) return finish()
    signal?.addEventListener('abort', abort, { once: true })
    video.crossOrigin = 'anonymous'
    video.preload = 'auto'
    video.muted = true
    video.playsInline = true
    video.onloadedmetadata = () => {
      if (video.videoWidth && video.videoHeight) aspect = video.videoWidth / video.videoHeight
      if (Number.isFinite(video.duration)) duration = video.duration
      if (duration > .2) video.currentTime = Math.min(.45, duration * .15)
    }
    video.onerror = () => finish()
    function capture() {
      if (video.seeking || video.readyState < 2) return
      if (!video.videoWidth || !video.videoHeight) {
        finish()
        return
      }
      const scale = Math.min(1, 850 / Math.max(video.videoWidth, video.videoHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
      try {
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
        canvas.toBlob(finish, 'image/jpeg', .84)
      } catch {
        finish()
      }
    }
    video.onseeked = video.onloadeddata = capture
    video.src = source
  })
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
