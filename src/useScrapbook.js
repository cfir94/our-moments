import { useCallback, useEffect, useRef, useState } from 'react'
import { extractCarouselData, mergeCarouselData } from './model'
import { loadLocal, loadRemote, saveLocal, supabase } from './storage'

const blank = { albums: [], pages: [], items: [], shared_notes: [] }

export function useScrapbook(user, notify) {
  const [records, setRecords] = useState(blank)
  const [status, setStatus] = useState('loading')
  const [saving, setSaving] = useState(0)
  const current = useRef(blank)
  const pending = useRef(0)
  const revision = useRef(0)
  const scope = useRef(0)
  const queue = useRef(Promise.resolve())
  const activeUser = user?.id

  const refresh = useCallback(async () => {
    if (pending.current || (supabase && !activeUser)) return
    const version = ++revision.current
    try {
      const next = await (supabase ? loadRemote() : loadLocal())
      if (version !== revision.current || pending.current) return
      current.current = next ?? blank
      setRecords(current.current)
      setStatus(next ? 'ready' : 'denied')
    } catch {
      if (version === revision.current) setStatus(previous => previous === 'ready' ? 'offline' : 'error')
    }
  }, [activeUser])

  useEffect(() => {
    setStatus('loading')
    setRecords(blank)
    current.current = blank
    refresh()
    if (supabase && activeUser) {
      const timer = window.setInterval(() => {
        if (document.visibilityState === 'visible') refresh()
      }, 7000)
      window.addEventListener('focus', refresh)
      return () => {
        clearInterval(timer)
        window.removeEventListener('focus', refresh)
        revision.current++
        scope.current++
      }
    }
    return () => {
      revision.current++
      scope.current++
    }
  }, [activeUser, refresh])

  function change(next, remote) {
    const version = scope.current
    current.current = next
    setRecords(next)
    revision.current++
    pending.current++
    setSaving(pending.current)
    const job = queue.current.catch(() => {}).then(async () => {
      if (version !== scope.current) return
      if (supabase) {
        const response = await remote()
        if (response?.error) throw response.error
      } else {
        await saveLocal(next)
      }
    })
    queue.current = job
    job.catch(() => notify('השינוי לא נשמר. אפשר לנסות שוב.')).finally(() => {
      pending.current--
      setSaving(pending.current)
      if (!pending.current && supabase) refresh()
    })
    return job
  }

  function createAlbum(album, page) {
    const data = current.current
    return change({ ...data, albums: [...data.albums, album], pages: [...data.pages, page] }, () =>
      supabase.rpc('create_album_with_page', {
        album_id: album.id, album_title: album.title, album_description: album.description,
        album_theme: album.theme, page_id: page.id, page_title: page.title,
      }))
  }

  function addSharedNote(note) {
    const { id, body, color, x_position, y_position, width_px } = note
    const data = current.current
    return change({ ...data, shared_notes: [...data.shared_notes, note] }, () =>
      supabase.from('shared_notes').insert({ id, body, color, x_position, y_position, width_px }))
  }

  function setAppIcon(path) {
    return change({ ...current.current, iconPath: path }, () =>
      supabase.from('scrapbook_settings').update({ icon_path: path }).eq('id', 1).select('id').single())
  }

  function setAlbumOrder(order) {
    return change({ ...current.current, albumOrder: order }, () =>
      supabase.from('scrapbook_settings').update({ album_order: order }).eq('id', 1).select('id').single())
  }

  function insertMany(table, rows) {
    const data = current.current
    return change({ ...data, [table]: [...data[table], ...rows] }, () => supabase.from(table).insert(rows))
  }

  function insert(table, row) {
    return insertMany(table, [row])
  }

  function update(table, id, patch) {
    const data = current.current
    return change(
      { ...data, [table]: data[table].map(row => row.id === id ? { ...row, ...patch } : row) },
      () => supabase.from(table).update(patch).eq('id', id).select('id').single(),
    )
  }

  function remove(table, id, expectedData) {
    const data = current.current
    if (expectedData && JSON.stringify(data[table].find(row => row.id === id)?.data) !== JSON.stringify(expectedData)) {
      return Promise.reject(new Error('Item changed'))
    }
    return change(
      { ...data, [table]: data[table].filter(row => row.id !== id) },
      () => expectedData
        ? supabase.rpc('delete_scrapbook_item', { item_id: id, previous_data: expectedData })
        : supabase.from(table).delete().eq('id', id).select('id').single(),
    )
  }

  function removeDrawings(ids) {
    const data = current.current
    const removing = new Set(ids)
    return change(
      { ...data, items: data.items.filter(row => row.data.kind !== 'drawing' || !removing.has(row.id)) },
      () => supabase.from('items').delete().in('id', ids).eq('data->>kind', 'drawing'),
    )
  }

  function moveItems(sourcePage, targetPage, ids, newPage) {
    const data = current.current
    const moving = new Set(ids)
    return change({
      ...data,
      pages: newPage ? [...data.pages, newPage] : data.pages,
      items: data.items.map(item => item.page_id === sourcePage && moving.has(item.id) ? { ...item, page_id: targetPage } : item),
    }, () => supabase.rpc('move_album_items', {
      source_page: sourcePage, target_page: targetPage, item_ids: ids, new_page_title: newPage?.title ?? null,
    }))
  }

  function moveItemAt(item, targetPage, position, newPage) {
    const data = current.current
    const z = data.items.reduce((top, entry) => entry.page_id === targetPage ? Math.max(top, entry.data.z ?? 0) : top, 0) + 1
    return change({
      ...data,
      pages: newPage ? [...data.pages, newPage] : data.pages,
      items: data.items.map(entry => entry.id === item.id && entry.page_id === item.page_id
        ? { ...entry, page_id: targetPage, data: { ...entry.data, ...position, z } } : entry),
    }, () => supabase.rpc('move_album_item_at', {
      source_page: item.page_id, target_page: targetPage, item_id: item.id,
      item_x: position.x, item_y: position.y, new_page_title: newPage?.title ?? null,
    }))
  }

  function mergePhotos(dragged, target) {
    const data = current.current
    const merged = mergeCarouselData(dragged.data, target.data)
    return change({
      ...data,
      items: data.items.filter(item => item.id !== dragged.id)
        .map(item => item.id === target.id ? { ...item, data: merged } : item),
    }, () => supabase.rpc('merge_album_photos', {
      dragged_id: dragged.id, target_id: target.id, dragged_data: dragged.data, target_data: target.data, carousel_data: merged,
    }))
  }

  async function extractPhotos(carousel, changes, indices) {
    const data = current.current
    const item = data.items.find(row => row.id === carousel.id && row.page_id === carousel.page_id && row.data.kind === 'carousel')
    if (!item || JSON.stringify(item.data.slides) !== JSON.stringify(carousel.data.slides)) throw new Error('Carousel changed')

    const neighbors = data.items.filter(row => row.page_id === item.page_id)
    const { remaining, photos } = extractCarouselData(item, changes, indices, neighbors)
    if (!photos.length) throw new Error('No photos selected')
    const items = remaining
      ? data.items.map(row => row.id === item.id ? { ...row, data: remaining } : row)
      : data.items.filter(row => row.id !== item.id)
    await change({ ...data, items: [...items, ...photos] }, () => supabase.rpc('extract_carousel_photos', {
      carousel_id: item.id, expected_page: item.page_id, previous_data: item.data, remaining_data: remaining,
      extracted: photos.map(({ id, data, created_at }) => ({ id, data, created_at })),
    }))
    return photos
  }

  function updateItem(id, patch) {
    const item = current.current.items.find(row => row.id === id)
    if (!item) return Promise.resolve()
    const data = current.current
    return change(
      { ...data, items: data.items.map(row => row.id === id ? { ...row, data: { ...row.data, ...patch } } : row) },
      () => supabase.rpc('patch_scrapbook_item', { item_id: id, patch }),
    )
  }

  return { records, status, saving, refresh, createAlbum, addSharedNote, setAppIcon, setAlbumOrder, insert, insertMany, update, remove, removeDrawings, moveItems, moveItemAt, mergePhotos, extractPhotos, updateItem }
}
