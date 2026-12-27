import { BlobReader, BlobWriter, ZipReader } from '@zip.js/zip.js'
import { parse } from 'exifr'
import { newItem, themes } from './model'
import { prepareImage, removePhoto, savePhoto } from './storage'
import { photoFrame } from './photoEdits'
import placesUrl from './data/geonames-places.json?url'

const unknown = 'מיקום שלא זוהה'
const imported = 'תמונות ממוינות לפי מקום הצילום'
const maxPhotoSize = 30 * 1024 * 1024
const imageTypes = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif',
}
const countries = new Intl.DisplayNames(['he'], { type: 'region' })
const photoLayouts = [
  { x: 59, y: 39, rotation: -4 }, { x: 544, y: 46, rotation: 4 },
  { x: 62, y: 321, rotation: 3 }, { x: 537, y: 319, rotation: -3 },
]

async function openSources(files, readers) {
  const entries = []
  for (const file of files) {
    if (!/\.zip$/i.test(file.name)) {
      entries.push({ name: file.webkitRelativePath || file.name, type: file.type, size: file.size, read: async () => file })
      continue
    }
    const reader = new ZipReader(new BlobReader(file))
    readers.push(reader)
    for (const entry of await reader.getEntries()) {
      if (entry.directory || entry.filename.startsWith('__MACOSX/')) continue
      entries.push({
        name: entry.filename, size: entry.uncompressedSize,
        read: type => entry.getData(new BlobWriter(type), { checkSignature: true }),
      })
    }
  }
  return entries
}

function coordinates(value) {
  const lat = value?.latitude
  const lon = value?.longitude
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat !== 0 || lon !== 0)
    ? { lat, lon } : null
}

function cityIndex(rows) {
  const index = new Map()
  for (const place of rows) {
    const band = Math.floor(place[2])
    if (!index.has(band)) index.set(band, [])
    index.get(band).push(place)
  }
  return index
}

function closestPlace(index, { lat, lon }) {
  const toRad = Math.PI / 180
  let closest = null
  let nearest = Math.sin(35 / 12742) ** 2
  for (let band = Math.floor(lat - .32); band <= Math.floor(lat + .32); band++) {
    for (const place of index.get(band) ?? []) {
      const deltaLat = (place[2] - lat) * toRad
      const deltaLon = (place[3] - lon) * toRad
      const distance = Math.sin(deltaLat / 2) ** 2 +
        Math.cos(lat * toRad) * Math.cos(place[2] * toRad) * Math.sin(deltaLon / 2) ** 2
      if (distance >= nearest) continue
      nearest = distance
      closest = place
    }
  }
  return closest ? `${closest[0]}, ${countries.of(closest[1])}`.slice(0, 80) : unknown
}

async function readSidecars(entries) {
  const metadata = new Map()
  for (const entry of entries) {
    if (!/\.json$/i.test(entry.name) || entry.size > 128 * 1024) continue
    try {
      const data = JSON.parse(await (await entry.read('application/json')).text())
      if (typeof data.title !== 'string' || !(data.geoDataExif || data.geoData || data.photoTakenTime)) continue
      const folder = entry.name.slice(0, entry.name.lastIndexOf('/') + 1)
      metadata.set((folder + data.title).normalize('NFC'), data)
      metadata.set(entry.name.replace(/(?:\.supplemental-metadata)?\.json$/i, '').normalize('NFC'), data)
    } catch {
      // A JSON file that isn't a photo sidecar contributes no metadata.
    }
  }
  return metadata
}

export async function scanPhotos(files, previousItems, onProgress) {
  const readers = []
  const close = () => Promise.allSettled(readers.map(reader => reader.close()))
  try {
    const entries = await openSources(files, readers)
    const sidecars = await readSidecars(entries)
    const groups = new Map()
    const seen = new Set(previousItems.map(item => item.data.importHash).filter(Boolean))
    const photos = entries.filter(entry => imageTypes[entry.name.split('.').pop().toLowerCase()] || entry.type?.startsWith('image/'))
    let skipped = entries.filter(entry => /\.(mp4|mov|m4v|webm|avi|mkv)$/i.test(entry.name)).length
    let duplicates = 0
    let count = 0
    let places
    for (const [index, entry] of photos.entries()) {
      onProgress(index + 1, photos.length)
      if (entry.size > maxPhotoSize) {
        skipped++
        continue
      }
      const type = imageTypes[entry.name.split('.').pop().toLowerCase()] || entry.type
      const read = async () => {
        const blob = await entry.read(type)
        return blob.type === type ? blob : blob.slice(0, blob.size, type)
      }
      let blob
      try {
        blob = await read()
      } catch {
        skipped++
        continue
      }
      const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
      const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
      if (seen.has(hash)) {
        duplicates++
        continue
      }
      seen.add(hash)
      const exif = await parse(blob, { gps: true, exif: true }).catch(() => null)
      const sidecar = sidecars.get(entry.name.normalize('NFC'))
      const point = coordinates(sidecar?.geoDataExif) ?? coordinates(exif) ?? coordinates(sidecar?.geoData)
      let title = unknown
      if (point) {
        places ??= cityIndex(await fetch(placesUrl).then(response => {
          if (!response.ok) throw new Error('Location list could not be loaded')
          return response.json()
        }))
        title = closestPlace(places, point)
      }
      if (!groups.has(title)) groups.set(title, { title, photos: [] })
      const timestamp = Number(sidecar?.photoTakenTime?.timestamp) * 1000 || Number(exif?.DateTimeOriginal) || 0
      groups.get(title).photos.push({ read, hash, timestamp })
      count++
    }
    for (const { photos: group } of groups.values()) group.sort((a, b) => a.timestamp - b.timestamp)
    return { groups: [...groups.values()], count, skipped, duplicates, close }
  } catch (error) {
    await close()
    throw error
  }
}

export async function importPhotos(plan, book, user, onProgress) {
  const { albums, pages } = book.records
  const saved = new Set(book.records.items.map(item => item.data.importHash).filter(Boolean))
  let uploaded = 0
  let failed = 0
  let firstAlbum
  for (const [index, group] of plan.groups.entries()) {
    let album = albums.find(item => item.title === group.title && item.description === imported)
    let position = album ? Math.max(0, ...pages.filter(page => page.album_id === album.id).map(page => page.position)) : 0
    const photos = group.photos.filter(photo => !saved.has(photo.hash))
    for (let start = 0; start < photos.length; start += photoLayouts.length) {
      const rows = []
      const pageId = crypto.randomUUID()
      for (const photo of photos.slice(start, start + photoLayouts.length)) {
        try {
          const { image, aspect } = await prepareImage(await photo.read())
          const path = await savePhoto(image, user)
          const { x, y, rotation } = photoLayouts[rows.length]
          const frame = photoFrame(aspect, 404, 240)
          rows.push(newItem('photo', pageId, rows, {
            path, aspect, importHash: photo.hash, ...frame, rotation,
            x: x + Math.round((404 - frame.w) / 2), y: y + Math.round((240 - frame.h) / 2),
          }))
        } catch {
          failed++
        }
        onProgress(uploaded + failed + rows.length, plan.count)
      }
      if (!rows.length) continue

      const candidate = album ?? {
        id: crypto.randomUUID(), title: group.title, description: imported,
        theme: themes[index % themes.length].id, created_at: new Date().toISOString(),
      }
      const page = { id: pageId, album_id: candidate.id, title: `תמונות ${position + 1}`, position: position + 1 }
      let pageSaved = false
      try {
        if (album) await book.insert('pages', page)
        else {
          await book.createAlbum(candidate, page)
          album = candidate
        }
        pageSaved = true
        position++
        await book.insertMany('items', rows)
        uploaded += rows.length
        firstAlbum ??= candidate.id
      } catch (error) {
        failed += rows.length
        const rejectedWrite = /^[0-9A-Z]{5}$/.test(error?.code)
        if (!pageSaved || rejectedWrite) {
          await Promise.allSettled(rows.map(item => removePhoto(item.data.path)))
        }
      }
      onProgress(uploaded + failed, plan.count)
    }
  }
  return { uploaded, failed, firstAlbum }
}
