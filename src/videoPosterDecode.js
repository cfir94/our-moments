import { CanvasSink, Input, MP4, QTFF, UrlSource, WEBM } from 'mediabunny'
import { isBlankFrame, jpegFromCanvas, previewTimes } from './videoFrames'

export async function decodeVideoPreview(url, signal) {
  if (signal?.aborted) return null
  const source = new UrlSource(url, {
    getRetryDelay: () => null, handleUnhandledError: () => {}, maxCacheSize: 10 * 1024 * 1024,
  })
  const input = new Input({ formats: [MP4, QTFF, WEBM], source })
  const dispose = () => input.dispose()
  const timeout = setTimeout(dispose, 7500)
  signal?.addEventListener('abort', dispose, { once: true })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track || !(await track.canDecode())) return null
    const [width, height, first, end] = await Promise.all([
      track.getDisplayWidth(), track.getDisplayHeight(), track.getFirstTimestamp(),
      track.getDurationFromMetadata(),
    ])
    const duration = end == null ? (await track.computeDuration()) - first : end - first
    const options = width >= height ? { width: Math.min(850, width) } : { height: Math.min(850, height) }
    const sink = new CanvasSink(track, { ...options, poolSize: 1 })
    for (const time of previewTimes(duration)) {
      const frame = await sink.getCanvas(first + time)
      if (frame && !isBlankFrame(frame.canvas)) {
        return { aspect: width / height, duration, poster: await jpegFromCanvas(frame.canvas) }
      }
    }
    return null
  } finally {
    clearTimeout(timeout)
    signal?.removeEventListener('abort', dispose)
    input.dispose()
  }
}
