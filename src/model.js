import { photoFrame } from './photoEdits'

export const width = 1000
export const height = 600

export const themes = [
  { id: 'rose', name: 'ורוד עתיק', color: '#eebfd1', paper: '#faeef2', ink: '#9c536f' },
  { id: 'peach', name: 'אפרסק', color: '#f0c7a9', paper: '#f9e9db', ink: '#a46147' },
  { id: 'sage', name: 'מרווה', color: '#cad4b6', paper: '#ecf0e4', ink: '#5b734c' },
  { id: 'lavender', name: 'לבנדר', color: '#d8c9ee', paper: '#f2ecfa', ink: '#795e9b' },
  { id: 'sand', name: 'שמנת', color: '#efdfb6', paper: '#faf3e0', ink: '#886841' },
  { id: 'blue', name: 'תכלת', color: '#c3dce6', paper: '#eaf4f7', ink: '#466e83' },
]

export function pagePaper(themeId, albumTheme) {
  const theme = themes.find(option => option.id === (themeId ?? albumTheme)) ?? themes[0]
  return { '--paper': theme.paper, '--paper-dot': theme.ink }
}

export const stickers = ['♡', '✦', '✿', '☀', '✧', '❀', '♥', '☾', '🦋', '📍', '🍋', '🌊', '☕', '🥐', '💌', '✨', '🌷', '🎞️']
export const maxCarouselPhotos = 60
export const itemNames = { photo: 'תמונה', carousel: 'קרוסלה', video: 'סרטון', note: 'פתק', text: 'טקסט', sticker: 'סטיקר' }
export const demoTitle = import.meta.env.VITE_DEMO_PRIVATE_TITLE || 'האלבום שלנו'
export const demoAlbum = 'd6911397-511a-468b-bb67-677882b39743'
export const demoPage = 'b2512b4c-2e77-4c81-b690-e528ea876bfe'
export const demoPageTwo = 'ed3d36f0-82aa-4e08-ac49-a992994873ad'
export const demoPageThree = '75304769-2c5c-41e6-a568-3b02bbaf37d7'

const starter = [
  { kind: 'photo', asset: 'coast', label: 'פוזיטנו, איטליה', x: 60, y: 77, w: 392, h: 333, rotation: -7, tape: true },
  { kind: 'photo', asset: 'coffee', label: 'בוקר בלי למהר', x: 441, y: 307, w: 278, h: 233, rotation: 7 },
  { kind: 'note', text: 'ימים של שמש,\nקפה מול הים\nושנינו יחד ♡', x: 663, y: 75, w: 234, h: 197, rotation: 7, color: '#f6e4a8', tape: true },
  { kind: 'text', text: 'הקיץ שלנו', x: 475, y: 138, w: 182, h: 70, rotation: -12, color: '#9a4e6d', font: 'hand', size: 40 },
  { kind: 'sticker', text: '♡', x: 768, y: 333, w: 116, h: 106, rotation: -15, color: '#bd6a89' },
  { kind: 'sticker', text: '✧', x: 867, y: 337, w: 58, h: 61, rotation: 9, color: '#cb8da2' },
  { kind: 'sticker', text: '✦', x: 500, y: 49, w: 56, h: 60, rotation: 3, color: '#c7849c' },
  { kind: 'sticker', text: '✿', x: 322, y: 464, w: 81, h: 79, rotation: 9, color: '#bc8199' },
  { kind: 'sticker', text: '✧', x: 387, y: 490, w: 42, h: 48, rotation: -8, color: '#c98da4' },
  { kind: 'text', text: 'יולי 2025', x: 92, y: 447, w: 200, h: 64, rotation: -5, color: '#96667d', font: 'hand', size: 38 },
]

const following = [
  { kind: 'photo', asset: 'sunset', label: 'כשהשמש שקעה', x: 94, y: 85, w: 445, h: 364, rotation: -6, tape: true },
  { kind: 'photo', asset: 'street', label: 'סיבוב קטן בעיירה', x: 586, y: 235, w: 290, h: 257, rotation: 8 },
  { kind: 'text', text: 'עוד שקיעה אחת', x: 592, y: 108, w: 288, h: 83, rotation: 5, font: 'hand', color: '#a25675', size: 52 },
  { kind: 'sticker', text: '✿', x: 511, y: 434, w: 91, h: 89, rotation: -5, color: '#be7d9b' },
]

function seedItems(items, page_id) {
  return items.map((data, index) => ({ id: `${page_id}-${index}`, page_id, created_at: new Date(1751328000000 + index).toISOString(), data: { ...data, z: index + 1 } }))
}

export function sample() {
  const albums = [{ id: demoAlbum, title: 'החופשה שלנו באיטליה', description: 'כמה ימים של ים, פסטה ושמש.', theme: 'rose', created_at: '2025-07-01' }]
  const extras = [
    { id: '588d0ece-08b0-405d-b399-319571286e90', pageId: '8bf4c047-e47a-46b2-a0f3-27b737276d84', title: 'רגעים קטנים', theme: 'sage', asset: 'coffee' },
    { id: 'cf1dad11-3df9-453c-98d4-46a37f6f1a23', pageId: 'ff12830f-baa2-4107-8fc1-dd42e69abc8a', title: 'עד השקיעה', theme: 'lavender', asset: 'sunset' },
  ]
  return {
    albums: [...albums, ...extras.map(({ id, title, theme }) => ({ id, title, theme, description: '', created_at: '2025-07-02' }))],
    pages: [
      { id: demoPage, album_id: demoAlbum, title: 'ימים של שמש', position: 1 },
      { id: demoPageTwo, album_id: demoAlbum, title: 'עד השקיעה', position: 2 },
      { id: demoPageThree, album_id: demoAlbum, title: 'רגעים קטנים', position: 3 },
      ...extras.map(({ id, pageId, title }) => ({ id: pageId, album_id: id, title, position: 1 })),
    ],
    items: [
      ...seedItems(starter, demoPage), ...seedItems(following, demoPageTwo),
      ...extras.flatMap(({ asset, pageId }) => seedItems([{ kind: 'photo', asset, x: 206, y: 70, w: 588, h: 454, rotation: -3, tape: true }], pageId)),
    ],
    shared_notes: [
      { id: 'sample-partner-note', author_id: 'sample-partner', author_name: 'מהצד השני', color: 'butter', body: 'בפעם הבאה מזמינים את הקפה מול הים, בדיוק כמו אז ♡', created_at: '2025-07-05T12:00:00Z' },
      { id: 'sample-local-note', author_id: 'local', color: 'pink', body: 'שמתי באלבום את התמונה מהבוקר ההוא. היא האהובה עליי.', created_at: '2025-07-04T12:00:00Z' },
    ],
  }
}

export function photoSrc(key) {
  return new URL(`${import.meta.env.BASE_URL}photos/${key}.webp`, document.baseURI).href
}

export function orderAlbums(albums, order = []) {
  const remaining = new Map(albums.map(album => [album.id, album]))
  const ordered = []
  for (const id of order) {
    const album = remaining.get(id)
    if (album) {
      ordered.push(album)
      remaining.delete(id)
    }
  }
  return [...ordered, ...remaining.values()]
}

export function coverKey(photo) {
  return photo.path ?? photo.asset
}

export function carouselCoverIndex(data) {
  const index = data.coverIndex
  return Number.isInteger(index) && index >= 0 && index < (data.slides?.length ?? 0) ? index : 0
}

export function albumPhotoSequence(pages, items) {
  const byPage = new Map(pages.map(page => [page.id, []]))
  for (const item of items) {
    const entries = byPage.get(item.page_id)
    if (!entries) continue
    if (item.data.kind === 'photo') entries.push({ item, photo: item.data })
    if (item.data.kind === 'carousel') item.data.slides.forEach((photo, slide) => entries.push({ item, photo, slide }))
  }
  return [...byPage.values()].flat()
}

export function albumCoverChoices(items, pages) {
  const pageIds = new Set(pages.map(page => page.id))
  const choices = new Map()
  for (const { page_id, data } of items) {
    if (!pageIds.has(page_id)) continue
    const cover = carouselCoverIndex(data)
    const photos = data.kind === 'carousel' ? [data.slides[cover], ...data.slides.filter((_, index) => index !== cover)]
      : data.kind === 'photo' || data.kind === 'video' ? [data] : []
    for (const photo of photos) {
      const key = coverKey(photo)
      if (key && !choices.has(key)) choices.set(key, { ...photo, kind: data.kind === 'video' ? 'video' : 'photo' })
    }
  }
  return [...choices.values()]
}

export function mergeCarouselData(dragged, target) {
  function slide(photo) {
    const { path, asset, aspect, edits, label } = photo
    return { path, asset, aspect, edits, label }
  }
  const slides = target.kind === 'carousel' ? target.slides : [slide(target)]
  return { ...target, kind: 'carousel', slides: [...slides, slide(dragged)] }
}

export function extractCarouselData(item, changes, indices, neighbors) {
  const data = { ...item.data, ...changes }
  const selected = new Set(indices)
  const cover = data.slides[carouselCoverIndex(data)]
  const kept = data.slides.filter((_, index) => !selected.has(index))
  let remaining = null
  if (kept.length === 1) {
    const { x, y, w, h, rotation, tape, z } = data
    remaining = { ...kept[0], kind: 'photo', x, y, w, h, rotation, tape, z, label: kept[0].label || data.label }
  } else if (kept.length > 1) {
    remaining = { ...data, slides: kept, coverIndex: Math.max(0, kept.indexOf(cover)) }
  }

  const gap = 36
  let right = width - gap
  let y = gap + neighbors.reduce((bottom, row) => Math.max(bottom, row.data.y + row.data.h), data.y + data.h)
  let rowHeight = 0
  let z = neighbors.reduce((top, row) => Math.max(top, row.data.z ?? 0), 0)
  const extractedAt = Date.now()
  const photos = data.slides.filter((_, index) => selected.has(index)).map((slide, index) => {
    const frame = photoFrame(slide.aspect || 1.35)
    if (right - frame.w < gap) {
      right = width - gap
      y += rowHeight + gap
      rowHeight = 0
    }
    const x = right - frame.w
    right = x - gap
    rowHeight = Math.max(rowHeight, frame.h)
    const photo = newItem('photo', item.page_id, [], { ...slide, ...frame, x, y, z: ++z })
    return { ...photo, created_at: new Date(extractedAt + index).toISOString() }
  })
  return { remaining, photos }
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(value, max))
}

export function newItem(kind, pageId, items, extra = {}) {
  const box = {
    photo: { w: 276, h: 246, rotation: -4, label: '' },
    carousel: { w: 276, h: 246, rotation: -3, label: '' },
    video: { w: 340, h: 237, rotation: -3, label: '' },
    note: { w: 228, h: 193, rotation: 4, text: 'רגע קטן לזכור', color: '#f6e4a8', tape: true },
    text: { w: 258, h: 86, rotation: 0, text: 'סיפור קטן שלנו', color: '#8c4c65', font: 'hand', size: 43 },
    sticker: { w: 102, h: 102, rotation: -8, color: '#bd6a89' },
  }[kind]
  const offset = (items.length % 5) * 21
  return {
    id: crypto.randomUUID(),
    page_id: pageId,
    created_at: new Date().toISOString(),
    data: {
      kind, x: width / 2 - (extra.w ?? box.w) / 2 + offset, y: height / 2 - (extra.h ?? box.h) / 2 + offset,
      z: Math.max(0, ...items.map(item => item.data.z)) + 1, ...box, ...extra,
    },
  }
}
