import React, { useEffect, useRef, useState } from 'react'
import { Image, PencilLine, Sparkles, StickyNote, Type } from 'lucide-react'
import { usePhoto } from './Canvas'
import { carouselCoverIndex, itemNames } from './model'

const newPageOption = 'new'
const objectIcons = { drawing: PencilLine, note: StickyNote, sticker: Sparkles, text: Type }

function MediaPreview({ data }) {
  const source = usePhoto(data.kind === 'carousel' ? data.slides[carouselCoverIndex(data)] : data)
  return source ? <img src={source} alt="" draggable="false" /> : <Image size={19} />
}

export function ItemPreview({ data }) {
  const preview = useRef(null)
  const [visible, setVisible] = useState(false)
  const ObjectIcon = objectIcons[data.kind]
  useEffect(() => {
    if (ObjectIcon || visible) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true)
    }, { rootMargin: '60px' })
    observer.observe(preview.current)
    return () => observer.disconnect()
  }, [ObjectIcon, visible])
  return <span className="move-item-preview" ref={preview} aria-hidden="true">
    {ObjectIcon ? <ObjectIcon size={19} color={data.color} /> : visible ? <MediaPreview data={data} /> : <Image size={19} />}
  </span>
}

export default function MoveItemsForm({ items, pages, selectedId, newPageName, onMove, onCancel }) {
  const [selected, setSelected] = useState(() => new Set(selectedId ? [selectedId] : []))
  const [destination, setDestination] = useState(pages[0]?.id ?? newPageOption)
  const ids = items.filter(item => selected.has(item.id)).map(item => item.id)
  const allSelected = ids.length > 0 && ids.length === items.length
  const isNewPage = destination === newPageOption

  function toggle(id, checked) {
    setSelected(current => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  return <form className="form-stack move-items-form" onSubmit={event => {
    event.preventDefault()
    if (!ids.length) return
    const title = isNewPage ? new FormData(event.currentTarget).get('title').trim() : ''
    if (isNewPage && !title) return
    onMove(ids, isNewPage ? null : destination, title)
  }}>
    <label>עמוד יעד
      <select value={destination} onChange={event => setDestination(event.target.value)}>
        {pages.map(page => <option value={page.id} key={page.id}>{page.title}</option>)}
        <option value={newPageOption}>יצירת עמוד חדש</option>
      </select>
    </label>
    {isNewPage && <label>שם העמוד החדש<input name="title" defaultValue={newPageName} maxLength={64} required /></label>}
    <div className="move-items-heading">
      <strong>פריטים להעברה</strong>
      <button className="text-action" type="button" onClick={() => setSelected(new Set(allSelected ? [] : items.map(item => item.id)))}>
        {allSelected ? 'ביטול בחירת הכול' : 'בחירת הכול'}
      </button>
    </div>
    <div className="move-items-list" role="group" aria-label="פריטים בעמוד">
      {items.map(({ id, data }, index) => {
        const kind = data.kind === 'drawing' ? 'ציור' : itemNames[data.kind]
        const caption = data.label || data.text
        return <label className="move-item-row" key={id}>
          <input type="checkbox" checked={selected.has(id)} onChange={event => toggle(id, event.target.checked)} />
          <ItemPreview data={data} />
          <span className="move-item-name"><strong>{kind} {index + 1}</strong>{caption && <span dir="auto">{caption}</span>}</span>
        </label>
      })}
    </div>
    <div className="dialog-actions">
      <button className="primary" disabled={!ids.length}>{ids.length > 1 ? `העברת ${ids.length} פריטים` : 'העברת פריט'}</button>
      <button type="button" className="secondary" onClick={onCancel}>ביטול</button>
    </div>
  </form>
}
