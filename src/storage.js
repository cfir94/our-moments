import { createClient } from '@supabase/supabase-js'
import { prepareAppIcon } from './appIcon'
import { production } from './production'
import { sample } from './model'
import { videoLimit } from './video'

const url = import.meta.env.VITE_SUPABASE_URL || (import.meta.env.PROD && production.supabaseUrl)
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || (import.meta.env.PROD && production.supabasePublishableKey)
export const supabase = url && key ? createClient(url, key) : null

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('our-moments-1', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('scrapbook')
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})
database.catch(() => {})

async function local(action, mode = 'readonly') {
  const db = await database
  return new Promise((resolve, reject) => {
    const transaction = db.transaction('scrapbook', mode)
    const request = action(transaction.objectStore('scrapbook'))
    transaction.oncomplete = () => resolve(request?.result)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

export async function loadLocal() {
  const records = await local(store => store.get('records'))
  return records ? { shared_notes: [], ...records } : sample()
}

export function saveLocal(records) {
  return local(store => store.put(records, 'records'), 'readwrite')
}

export function localPhoto(path) {
  return local(store => store.get(path))
}

export async function savePhoto(file, user) {
  const path = `${user?.id ?? 'local'}/${crypto.randomUUID()}.${file.type === 'image/webp' ? 'webp' : 'jpg'}`
  if (!supabase) {
    await local(store => store.put(file, path), 'readwrite')
    return path
  }
  const { error } = await supabase.storage.from('photos').upload(path, file)
  if (error) throw error
  return path
}

export async function saveAppIcon(file, user) {
  if (!file.type.startsWith('image/') || file.size > 30 * 1024 * 1024) {
    throw new Error('בחרו תמונה בגודל של עד 30 מ״ב.')
  }
  return storeAppIcon(await prepareAppIcon(file), user?.id)
}

async function storeAppIcon(icon, userId) {
  const path = `${userId ?? 'local'}/${crypto.randomUUID()}.png`
  if (!supabase) {
    await local(store => store.put(icon, path), 'readwrite')
  } else {
    const { error } = await supabase.storage.from('app-icons').upload(path, icon, { cacheControl: '600' })
    if (error) throw error
  }
  return path
}

export async function upgradeAppIcon(icon, previousPath, userId) {
  const path = await storeAppIcon(icon, userId)
  const { data, error } = await supabase.from('scrapbook_settings').update({ icon_path: path })
    .eq('id', 1).eq('icon_path', previousPath).select('id').maybeSingle()
  if (!data && (!error || /^[0-9A-Z]{5}$/.test(error.code))) await removeAppIcon(path).catch(() => {})
  if (error) throw error
  return data ? privateIcon(path) : null
}

async function uploadMedia(bucket, path, blob, onProgress) {
  if (!supabase) {
    await local(store => store.put(blob, path), 'readwrite')
    return path
  }
  const chunks = 6 * 1024 * 1024
  if (blob.size <= chunks) {
    const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: blob.type })
    if (error) throw error
    return path
  }
  const { Upload } = await import('tus-js-client')
  const endpoint = new URL('/storage/v1/upload/resumable', url)
  if (endpoint.hostname.endsWith('.supabase.co') && !endpoint.hostname.endsWith('.storage.supabase.co')) {
    endpoint.hostname = endpoint.hostname.replace('.supabase.co', '.storage.supabase.co')
  }
  await new Promise((resolve, reject) => {
    const upload = new Upload(blob, {
      endpoint: endpoint.href,
      chunkSize: chunks,
      uploadDataDuringCreation: true,
      storeFingerprintForResuming: false,
      retryDelays: [0, 1200, 3000, 6000, 12000],
      metadata: { bucketName: bucket, objectName: path, contentType: blob.type, cacheControl: '3600' },
      onBeforeRequest: async request => {
        const { data, error } = await supabase.auth.getSession()
        if (error || !data.session) throw error ?? new Error('Sign-in required')
        request.setHeader('Authorization', `Bearer ${data.session.access_token}`)
        request.setHeader('apikey', key)
      },
      onProgress: (loaded, total) => onProgress?.(Math.round(loaded / total * 100)),
      onSuccess: resolve,
      onError: reject,
    })
    upload.start()
  })
  return path
}

export async function saveVideo(file, user, format, onProgress) {
  if (file.size > videoLimit) throw new Error('אפשר להעלות סרטון בגודל של עד 50 מ״ב.')
  const path = `${user?.id ?? 'local'}/${crypto.randomUUID()}.${format.extension}`
  return uploadMedia('videos', path, file.slice(0, file.size, format.type), onProgress)
}

export const musicLimitMb = 20
export class MusicFileError extends Error {}

export async function saveAlbumMusic(file, user) {
  if (!file.size || (!/\.mp3$/i.test(file.name) && file.type !== 'audio/mpeg')) throw new MusicFileError('בחרו קובץ MP3.')
  if (file.size > musicLimitMb * 1024 * 1024) throw new MusicFileError(`אפשר להעלות קובץ MP3 בגודל של עד ${musicLimitMb} מ״ב.`)
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer())
  const hasId3 = header[0] === 0x49 && header[1] === 0x44 && header[2] === 0x33
  const hasAudioFrame = header[0] === 0xff && (header[1] & 0xe6) === 0xe2
  if (!hasId3 && !hasAudioFrame) throw new MusicFileError('הקובץ שבחרתם אינו קובץ MP3 תקין.')
  const path = `${user?.id ?? 'local'}/${crypto.randomUUID()}.mp3`
  return uploadMedia('album-music', path, file.slice(0, file.size, 'audio/mpeg'))
}

async function removeMediaObjects(bucket, paths) {
  const existing = paths.filter(Boolean)
  if (!existing.length) return
  if (!supabase) {
    await local(store => {
      for (const path of existing) store.delete(path)
    }, 'readwrite')
    return
  }
  const { error } = await supabase.storage.from(bucket).remove(existing)
  if (error) throw error
}

export function removePhotos(paths) {
  return removeMediaObjects('photos', paths)
}

export function removePhoto(path) {
  return removePhotos([path])
}

export function removeVideo(path) {
  return removeMediaObjects('videos', [path])
}

export function removeAlbumMusic(path) {
  return removeMediaObjects('album-music', [path])
}

export async function privateAlbumMusic(path) {
  const { data, error } = await supabase.storage.from('album-music').createSignedUrl(path, 3600)
  if (error) throw error
  return data.signedUrl
}

export function removeAppIcon(path) {
  return removeMediaObjects('app-icons', [path])
}

export async function privateIcon(path) {
  const { data, error } = await supabase.storage.from('app-icons').createSignedUrl(path, 600)
  if (error) throw error
  return data.signedUrl
}

export async function privateVideo(path) {
  const { data, error } = await supabase.storage.from('videos').createSignedUrl(path, 3600)
  if (error) throw error
  return data.signedUrl
}

export async function privatePhoto(path) {
  const { data, error } = await supabase.storage.from('photos').createSignedUrl(path, 600)
  if (error) throw error
  return data.signedUrl
}

async function readRows(table, orderBy) {
  const batchSize = 500
  const rows = []
  for (let start = 0; ; start += batchSize) {
    const { data, error } = await supabase.from(table).select().order(orderBy).order('id').range(start, start + batchSize - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < batchSize) return rows
  }
}

export async function loadRemote() {
  const [settings, albums, pages, items, shared_notes] = await Promise.all([
    supabase.from('scrapbook_settings').select('title, people, icon_path, album_order').eq('id', 1).maybeSingle(),
    readRows('albums', 'created_at'),
    readRows('pages', 'position'),
    readRows('items', 'created_at'),
    readRows('shared_notes', 'created_at'),
  ])
  if (settings.error) throw settings.error
  if (!settings.data) return null
  return {
    title: settings.data.title, people: settings.data.people, iconPath: settings.data.icon_path,
    albumOrder: settings.data.album_order, albums, pages, items, shared_notes,
  }
}

export async function prepareImage(file) {
  if (!file.type.startsWith('image/') || file.size > 30 * 1024 * 1024) throw new Error('בחרו תמונה בגודל של עד 30 מ״ב')
  const bitmap = await createImageBitmap(file)
  try {
    const ratio = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', 0.89))
    const image = blob && ['image/webp', 'image/jpeg'].includes(blob.type)
      ? blob
      : await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    if (!image) throw new Error('לא הצלחנו לקרוא את התמונה')
    return { image, aspect: canvas.width / canvas.height }
  } finally {
    bitmap.close()
  }
}
