import {
  BlobSource, BufferTarget, Conversion, Input, MP4, Mp4OutputFormat,
  Output, QTFF, Quality, WEBM, WebMOutputFormat,
} from 'mediabunny'

const profiles = [
  { video: 'avc', audio: 'aac', type: 'video/mp4', extension: 'mp4', output: () => new Mp4OutputFormat({ fastStart: 'reserve' }) },
  { video: 'vp8', audio: 'opus', type: 'video/webm', extension: 'webm', output: () => new WebMOutputFormat() },
]

function videoOptions(track, bitrate, codec) {
  const maxEdge = bitrate >= 2_200_000 ? 1920 : bitrate >= 950_000 ? 1280 : bitrate >= 375_000 ? 960 : 640
  const scale = Math.min(1, maxEdge / Math.max(track.width, track.height))
  return {
    width: Math.max(2, Math.floor(track.width * scale / 2) * 2),
    height: Math.max(2, Math.floor(track.height * scale / 2) * 2),
    fit: 'contain',
    allowTransformationMetadata: false,
    codec,
    quality: new Quality({ bitrate }),
  }
}

async function encode(input, tracks, profile, budget, maxSize, onProgress) {
  const audioBitrate = budget < 350_000 ? 64_000 : 96_000
  const audioCopies = new Map(tracks.audio.map(track => [
    track.number, track.codec === profile.audio && track.bitrate <= budget / (3 * tracks.audio.length),
  ]))
  const soundBudget = tracks.audio.reduce((total, track) =>
    total + (audioCopies.get(track.number) ? track.bitrate : audioBitrate), 0)
  const bitrate = Math.min(2_800_000, Math.floor((budget - soundBudget) / tracks.video.size))
  if (bitrate < 75_000) return null

  const target = new BufferTarget()
  const output = new Output({ format: profile.output(), target })
  const conversion = await Conversion.init({
    input,
    output,
    video: track => videoOptions(tracks.video.get(track.number), bitrate, profile.video),
    audio: track => ({
      codec: profile.audio,
      quality: audioCopies.get(track.number) ? undefined : new Quality({ bitrate: audioBitrate }),
    }),
  })
  if (!conversion.isValid || conversion.discardedTracks.some(({ track }) => track.type === 'audio' || track.type === 'video')) {
    return null
  }

  let larger = false
  const unsubscribe = target.on('write', ({ end }) => {
    if (!larger && end > maxSize) {
      larger = true
      conversion.cancel().catch(() => {})
    }
  })
  let displayed = -1
  conversion.onProgress = progress => {
    const percent = Math.min(98, Math.floor(progress * 50) * 2)
    if (percent === displayed) return
    displayed = percent
    onProgress(percent)
  }

  try {
    await conversion.execute()
    if (larger || (target.buffer?.byteLength ?? 0) > maxSize) return { larger: true }
    if (!target.buffer?.byteLength) return null
    return { buffer: target.buffer }
  } catch (error) {
    if (larger) return { larger: true }
    await conversion.cancel().catch(() => {})
    throw error
  } finally {
    unsubscribe()
  }
}

export async function compressVideo(file, limit, onProgress) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') return null

  const input = new Input({ formats: [MP4, QTFF, WEBM], source: new BlobSource(file) })
  try {
    const [video, audio, metadataDuration] = await Promise.all([
      input.getVideoTracks(), input.getAudioTracks(), input.getDurationFromMetadata(),
    ])
    if (!video.length) return null
    const duration = metadataDuration > 0 && Number.isFinite(metadataDuration) ? metadataDuration : await input.computeDuration()
    if (!Number.isFinite(duration) || duration <= 0) return null
    const videoEntries = await Promise.all(video.map(async track => [track.number, {
      width: await track.getDisplayWidth(), height: await track.getDisplayHeight(),
    }]))
    const audioEntries = await Promise.all(audio.map(async track => ({
      number: track.number, codec: await track.getCodec(), bitrate: await track.getAverageBitrate() ?? 192_000,
    })))
    const tracks = { video: new Map(videoEntries), audio: audioEntries }
    const maxSize = Math.min(file.size - 1, limit)
    const budget = Math.floor(Math.min(file.size * .85, limit * .9) * 8 / duration)

    for (const profile of profiles) {
      try {
        let result = await encode(input, tracks, profile, budget, maxSize, onProgress)
        if (result?.larger && file.size > limit) {
          result = await encode(input, tracks, profile, Math.floor(budget * .68), maxSize, onProgress)
        }
        if (result?.buffer) {
          const name = file.name.replace(/\.[^.]+$/, '') + '.' + profile.extension
          onProgress(100)
          return new File([result.buffer], name, { type: profile.type, lastModified: file.lastModified })
        }
        if (result?.larger && file.size <= limit) return null
      } catch {
        // A browser may be able to encode only one of the two formats.
      }
    }
    return null
  } finally {
    input.dispose()
  }
}
