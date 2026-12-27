import React, { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus } from 'lucide-react'
import { useMediaSource } from './Canvas'
import { privateVideo } from './storage'
import { jpegFromCanvas, videoFrameCanvas } from './videoFrames'

export default function VideoPosterEditor({ videoPath, poster, onChange, busy }) {
  const video = useRef(null)
  const upload = useRef(null)
  const [open, setOpen] = useState(false)
  const [preview, setPreview] = useState(null)
  const [message, setMessage] = useState('')
  const source = useMediaSource(open ? videoPath : null, privateVideo)

  useEffect(() => {
    if (!poster) return
    const url = URL.createObjectURL(poster)
    setPreview({ poster, url })
    return () => URL.revokeObjectURL(url)
  }, [poster])

  async function capture() {
    try {
      const frame = video.current && videoFrameCanvas(video.current)
      const image = frame && await jpegFromCanvas(frame)
      if (!image) throw new Error('Frame unavailable')
      setMessage('')
      onChange(image)
    } catch {
      setMessage('נגנו את הסרטון ובחרו פריים, או בחרו תמונה מהמכשיר.')
    }
  }

  return <details className="poster-editor" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>תמונה מקדימה לסרטון</summary>
    {open && <div className="form-stack">
      {source?.url && <video ref={video} src={source.url} crossOrigin="anonymous" preload="metadata"
        controls playsInline aria-label="בחירת פריים מהסרטון" onError={() => {
          setMessage('אפשר לבחור תמונה מהמכשיר.')
        }} />}
      {source && !source.url && <p className="album-order-hint">לא הצלחנו לטעון את הסרטון לבחירת פריים.</p>}
      <div className="poster-actions">
        <button type="button" className="secondary" onClick={capture} disabled={busy || !source?.url}><Camera size={16} /> שימוש בפריים הנוכחי</button>
        <button type="button" className="secondary" onClick={() => upload.current.click()} disabled={busy}><ImagePlus size={16} /> בחירת תמונה מהמכשיר</button>
      </div>
      <input type="file" hidden ref={upload} accept="image/*" onChange={event => {
        const file = event.currentTarget.files[0]
        event.currentTarget.value = ''
        if (file) {
          setMessage('')
          onChange(file)
        }
      }} />
      {message && <p className="album-order-hint" role="status">{message}</p>}
      {preview?.poster === poster && preview?.url && <img className="poster-selection" src={preview.url} alt="התמונה המקדימה שתישמר" />}
    </div>}
  </details>
}
