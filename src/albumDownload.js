import { BlobReader, BlobWriter, ZipWriter } from '@zip.js/zip.js'
import { photoSrc } from './model'
import { localPhoto, supabase } from './storage'

const filenamePart = (text, fallback) => text?.normalize('NFC')
  .replace(/[<>:"/\\|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
  .trim().slice(0, 75).replace(/^[. ]+|[. ]+$/g, '') || fallback

async function readPhoto(photo, signal) {
  let blob
  if (photo.asset) {
    const response = await fetch(photoSrc(photo.asset), { signal })
    if (response.ok) blob = await response.blob()
  } else if (photo.path && supabase) {
    const { data, error } = await supabase.storage.from('photos').download(photo.path, {}, { signal })
    if (error) throw error
    blob = data
  } else if (photo.path) {
    blob = await localPhoto(photo.path)
  }
  signal.throwIfAborted()
  if (!blob?.size) throw new Error('Photo unavailable')
  return blob
}

async function asJpeg(blob) {
  if (blob.type === 'image/jpeg') return blob
  const image = await createImageBitmap(blob)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, image.width, image.height)
    context.drawImage(image, 0, 0)
    return await new Promise((resolve, reject) => canvas.toBlob(result => {
      if (result) resolve(result)
      else reject(new Error('Photo could not be converted'))
    }, 'image/jpeg', .95))
  } finally {
    image.close()
  }
}

export async function prepareAlbumDownload(title, photos, format, signal, onProgress) {
  const output = format === 'zip' ? new BlobWriter('application/zip') : null
  const archive = output && new ZipWriter(output, { useWebWorkers: false, level: 0 })
  const files = []
  const digits = Math.max(3, String(photos.length).length)
  try {
    for (const [index, { photo }] of photos.entries()) {
      signal.throwIfAborted()
      const number = String(index + 1).padStart(digits, '0')
      const label = filenamePart(photo.label, 'תמונה')
      const blob = await readPhoto(photo, signal)
      if (archive) {
        const extension = photo.asset || /\.webp$/i.test(photo.path) ? 'webp' : 'jpg'
        await archive.add(`${number} ${label}.${extension}`, new BlobReader(blob), { signal })
      } else {
        const jpeg = await asJpeg(blob)
        files.push(new File([jpeg], `${number} ${label}.jpg`, { type: 'image/jpeg' }))
      }
      signal.throwIfAborted()
      onProgress(index + 1)
    }
    if (archive) {
      const zip = await archive.close()
      signal.throwIfAborted()
      return [new File([zip], `${filenamePart(title, 'אלבום התמונות')}.zip`, { type: 'application/zip' })]
    }
    return files
  } catch (error) {
    await output?.writable.abort(error).catch(() => {})
    throw error
  }
}
