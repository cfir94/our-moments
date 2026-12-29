import React, { memo, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { Layers2, Plus } from 'lucide-react'
import { height, pagePaper, width } from './model'
import { newPageTarget } from './usePageTransfer'

const empty = []

const PagePreview = memo(function PagePreview({ items, page, albumTheme, Photo }) {
  const ordered = [...items].sort((a, b) => a.data.z - b.data.z)
  const pageHeight = ordered.reduce((bottom, item) => Math.max(bottom, item.data.y + item.data.h + 36), height)
  return <div className="transfer-miniature page-paper" data-paper-pattern={page.pattern}
    style={pagePaper(page.theme, albumTheme)} aria-hidden="true">
    {ordered.map(({ id, data }, index) => {
      const photo = ['photo', 'carousel', 'video'].includes(data.kind)
      return <div key={id} className={`transfer-mini-item${photo ? ' transfer-mini-photo' : ''}`} style={{
        left: `${data.x / width * 100}%`, top: `${data.y / pageHeight * 100}%`,
        width: `${data.w / width * 100}%`, height: `${data.h / pageHeight * 100}%`,
        rotate: `${data.rotation ?? 0}deg`, backgroundColor: photo ? undefined : data.kind === 'note' ? data.color : undefined,
        color: data.color,
      }}>
        {photo && index >= ordered.length - 9 && (data.kind !== 'video' || data.path)
          ? <Photo data={data} /> : !photo ? data.text : null}
      </div>
    })}
  </div>
})

export default function PageTransfer({ view, pages, pageId, albumTheme, items, scale, list, Photo }) {
  const { phase, item, target, offset, x, y } = view
  const byPage = useMemo(() => {
    if (phase !== 'overview') return null
    const groups = new Map()
    for (const item of items) {
      if (!groups.has(item.page_id)) groups.set(item.page_id, [])
      groups.get(item.page_id).push(item)
    }
    return groups
  }, [items, phase])
  const overview = phase === 'overview'
  const placing = phase === 'place'
  const dragScale = overview ? Math.min(.42, 120 / item.data.w, 135 / item.data.h) : scale
  const pageTitle = target === newPageTarget ? 'עמוד חדש' : pages.find(page => page.id === target)?.title
  return createPortal(
    <>
      {overview ? <section className="page-transfer-overview" dir="rtl" aria-label="עמודי האלבום">
        <header>
          <h2>עמודי האלבום</h2>
          <p>החזיקו מעל עמוד כדי לפתוח אותו</p>
        </header>
        <div className="page-transfer-scroll" ref={list}>
          <div className="page-transfer-grid">
            {pages.map((page, index) => <div key={page.id} data-transfer-page={page.id}
              className={`transfer-page-card${target === page.id ? ' is-target' : ''}`}>
              <PagePreview items={byPage.get(page.id) ?? empty} page={page} albumTheme={albumTheme} Photo={Photo} />
              <span className="transfer-page-name"><b>{index + 1}</b><strong>{page.title}</strong>
                {page.id === pageId && <small>עמוד נוכחי</small>}</span>
            </div>)}
            <div data-transfer-page={newPageTarget} className={`transfer-page-card${target === newPageTarget ? ' is-target' : ''}`}>
              <div className="transfer-miniature transfer-new-page"><Plus size={30} /></div>
              <strong className="transfer-page-name">עמוד חדש</strong>
            </div>
          </div>
        </div>
      </section> : <div className={`page-transfer-hint${phase === 'hold' ? ' is-holding' : ''}`} dir="rtl" role="status">
        <Layers2 size={17} /> {placing ? `הניחו בעמוד ${pageTitle ?? 'היעד'}` : 'החזיקו כאן למעבר לעמוד'}
      </div>}
      {(overview || placing) && <div className="page-transfer-ghost" aria-hidden="true" style={{
        left: x - offset.x * dragScale, top: y - offset.y * dragScale,
        width: item.data.w * dragScale, height: item.data.h * dragScale,
        rotate: `${item.data.rotation ?? 0}deg`,
      }}><Photo data={item.data} /></div>}
    </>,
    document.body,
  )
}
