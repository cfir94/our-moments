import React, { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Share2 } from 'lucide-react'
import { Dialog } from './Dialogs'

function supportsShare(files) {
  try {
    return !!navigator.share && !!navigator.canShare?.({ files })
  } catch {
    return false
  }
}

export default function AlbumDownload({ title, photos, onClose }) {
  const request = useRef(null)
  const zipUrl = useRef(null)
  const [canSharePhotos] = useState(() => supportsShare([new File([], 'photo.jpg', { type: 'image/jpeg' })]))
  const [progress, setProgress] = useState(null)
  const [ready, setReady] = useState(null)
  const [error, setError] = useState('')
  const count = photos.length
  const zip = ready?.format === 'zip' ? ready.files[0] : null
  const galleryReady = ready?.format === 'photos'
  const canShareZip = zip && supportsShare(ready.files)

  function releaseZip() {
    if (zipUrl.current) URL.revokeObjectURL(zipUrl.current)
    zipUrl.current = null
  }

  useEffect(() => () => {
    request.current?.abort()
    releaseZip()
  }, [])

  async function prepare(format) {
    if (request.current || !count) return
    releaseZip()
    const controller = new AbortController()
    request.current = controller
    setReady(null)
    setError('')
    setProgress(0)
    try {
      const { prepareAlbumDownload } = await import('./albumDownload')
      const files = await prepareAlbumDownload(title, photos, format, controller.signal, setProgress)
      if (controller.signal.aborted) return
      if (format === 'zip') zipUrl.current = URL.createObjectURL(files[0])
      else if (!supportsShare(files)) {
        setError('המכשיר לא יכול לשתף את כל התמונות יחד. אפשר להוריד אותן בקובץ ZIP.')
        return
      }
      setReady({ files, format, url: zipUrl.current })
    } catch {
      if (!controller.signal.aborted) setError('לא הצלחנו להכין את כל התמונות. אפשר לנסות שוב.')
    } finally {
      request.current = null
      if (!controller.signal.aborted) setProgress(null)
    }
  }

  async function share() {
    setError('')
    try {
      await navigator.share({ files: ready.files })
    } catch (failure) {
      if (failure.name !== 'AbortError') setError('תפריט השיתוף לא נפתח. אפשר לנסות שוב או לבחור בהורדת ZIP.')
    }
  }

  return <Dialog title="הורדת תמונות מהאלבום" onClose={onClose}>
    <div className="form-stack album-download">
      <p>{count === 0 ? 'אין תמונות להורדה באלבום הזה.' : count === 1 ? 'תמונה אחת באלבום' : `${count} תמונות מכל עמודי האלבום`}</p>
      {progress !== null && <>
        <progress aria-label="התקדמות הכנת התמונות" value={progress} max={count} />
        <p role="status">מכינים תמונות… {progress} מתוך {count}</p>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {progress === null && count > 0 && <div className="dialog-actions">
        {zip
          ? <a className="primary" href={ready.url} download={zip.name}><ArrowDownToLine size={17} /> הורדת ZIP</a>
          : <button type="button" className={galleryReady ? 'secondary' : 'primary'} onClick={() => prepare('zip')}>
            <ArrowDownToLine size={17} /> הכנת ZIP
          </button>}
        {(galleryReady || canShareZip) && <button type="button" className={galleryReady ? 'primary' : 'secondary'} onClick={share}>
          <Share2 size={16} /> {galleryReady ? 'פתיחת תפריט השיתוף' : 'שיתוף קובץ ZIP'}
        </button>}
        {!galleryReady && canSharePhotos && <button type="button" className="secondary" onClick={() => prepare('photos')}>
          <Share2 size={16} /> הכנה לשמירה בגלריה
        </button>}
      </div>}
      {zip && <p className="album-order-hint">בטלפון, פתחו את קובץ ה־ZIP באפליקציית הקבצים כדי לחלץ את התמונות.</p>}
      {galleryReady && <p className="album-order-hint">אם מופיעה האפשרות ״שמירת תמונות״ בתפריט השיתוף, בחרו בה להוספה לגלריה.</p>}
    </div>
  </Dialog>
}
