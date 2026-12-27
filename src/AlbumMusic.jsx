import React, { useEffect, useRef, useState } from 'react'
import { Music, Pause, Pencil, Play } from 'lucide-react'
import { useMediaSource } from './Canvas'
import { musicLimitMb, privateAlbumMusic } from './storage'

const fadeTime = 420

function fadeTrack(audio) {
  if (!audio || audio.paused) return null
  const startingVolume = audio.volume
  const start = performance.now()
  let frame
  let context
  let gain
  let done = false

  function lower(now) {
    const remaining = Math.max(0, 1 - (now - start) / fadeTime)
    if (gain) gain.gain.value = remaining
    else audio.volume = startingVolume * remaining
    if (remaining > 0 && !done) frame = requestAnimationFrame(lower)
  }

  // iOS keeps the media element at the system volume, so use a gain node when available.
  const AudioContext = window.AudioContext || window.webkitAudioContext
  if (AudioContext) {
    try {
      context = new AudioContext()
      context.resume().then(() => {
        if (done || context.state !== 'running') return
        const node = context.createGain()
        node.gain.value = Math.max(0, 1 - (performance.now() - start) / fadeTime)
        context.createMediaElementSource(audio).connect(node).connect(context.destination)
        gain = node
        audio.volume = startingVolume
      }).catch(() => {})
    } catch {
      // The media volume ramp is also used when Web Audio is unavailable.
    }
  }
  frame = requestAnimationFrame(lower)
  return new Promise(resolve => setTimeout(() => {
    done = true
    cancelAnimationFrame(frame)
    audio.pause()
    context?.close().catch(() => {})
    resolve()
  }, fadeTime))
}

function Track({ path, title, onExit }) {
  const source = useMediaSource(path, privateAlbumMusic)
  const player = useRef(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const unavailable = failed || (source && !source.url)
  useEffect(() => {
    onExit.current = () => fadeTrack(player.current)
    return () => { onExit.current = null }
  }, [onExit])

  useEffect(() => {
    const audio = player.current
    if (!source?.url || !audio) return
    audio.volume = 0.45
    audio.play().catch(() => {})
    return () => audio.pause()
  }, [source?.url])

  function toggle() {
    const audio = player.current
    if (audio.paused) audio.play().catch(error => {
      if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') setFailed(true)
    })
    else audio.pause()
  }

  return <>
    <audio ref={player} src={source?.url} crossOrigin="anonymous" preload="auto" loop onPlay={() => setPlaying(true)}
      onPause={() => setPlaying(false)} onError={() => setFailed(true)} />
    <button type="button" className="icon-button music-toggle" onClick={toggle} disabled={!source?.url || unavailable}
      title={playing ? 'השהיית מוזיקה' : 'ניגון מוזיקה'} aria-label={playing ? 'השהיית מוזיקה' : 'ניגון מוזיקה'}>
      {playing ? <Pause size={17} /> : <Play size={17} />}
    </button>
    <span className="album-track-title" dir="auto" title={title} role={unavailable ? 'status' : undefined}>
      {unavailable ? 'המוזיקה לא נטענה' : title}
    </span>
  </>
}

export default function AlbumMusic({ album, editing, manage, onExit }) {
  const { music_path: path, music_title: title } = album
  if (!path && !editing) return null
  return <div className="album-music" aria-label="מוזיקת האלבום">
    {path && <Track key={path} path={path} title={title} onExit={onExit} />}
    {editing && (path
      ? <button className="icon-button music-settings" title="הגדרות מוזיקה" aria-label="הגדרות מוזיקה" onClick={manage}><Pencil size={16} /></button>
      : <button className="secondary add-music" onClick={manage}><Music size={16} /> הוספת מוזיקה</button>)}
  </div>
}

export function MusicSettings({ title, busy, upload, remove }) {
  const input = useRef(null)
  return <div className="form-stack">
    {title && <p className="music-setting-title" dir="auto">{title}</p>}
    <input ref={input} hidden type="file" accept=".mp3,audio/mpeg" onChange={event => {
      const file = event.currentTarget.files[0]
      event.currentTarget.value = ''
      if (file) upload(file)
    }} />
    <button className="upload-area" disabled={busy} onClick={() => input.current.click()}>
      <Music size={30} strokeWidth={1.5} />
      <strong>{busy ? 'מעלים את השיר…' : title ? 'החלפת קובץ MP3' : 'בחירת קובץ MP3 מהמכשיר'}</strong>
      <span>עד {musicLimitMb} מ״ב</span>
    </button>
    {title && <button className="text-action danger music-remove" disabled={busy} onClick={remove}>הסרת השיר מהאלבום</button>}
  </div>
}
