import React, { useEffect, useRef, useState } from 'react'
import { Archive, MapPin } from 'lucide-react'
import { Dialog } from './Dialogs'

export default function ImportDialog({ book, user, onClose, onOpenAlbum }) {
  const input = useRef(null)
  const activePlan = useRef(null)
  const [plan, setPlan] = useState(null)
  const [report, setReport] = useState(null)
  const [phase, setPhase] = useState('')
  const [progress, setProgress] = useState([0, 0])
  const [error, setError] = useState('')
  const busy = Boolean(phase)
  const close = busy ? undefined : onClose

  useEffect(() => () => { activePlan.current?.close() }, [])

  async function select(files) {
    if (!files.length) return
    setError('')
    setReport(null)
    setPlan(null)
    setPhase('scan')
    setProgress([0, 0])
    await activePlan.current?.close()
    activePlan.current = null
    try {
      const { scanPhotos } = await import('./photoImport')
      const next = await scanPhotos(files, book.records.items, (total, max) => setProgress([total, max]))
      activePlan.current = next
      setPlan(next)
    } catch {
      setError('לא הצלחנו לקרוא את הקבצים או לזהות את המיקומים. אפשר לנסות לבחור אותם מחדש.')
    } finally {
      setPhase('')
    }
  }

  async function save() {
    setPhase('upload')
    setProgress([0, plan.count])
    setError('')
    try {
      const { importPhotos } = await import('./photoImport')
      setReport(await importPhotos(plan, book, user, (total, max) => setProgress([total, max])))
      await activePlan.current?.close()
      activePlan.current = null
      setPlan(null)
    } catch {
      setError('הייבוא נעצר. אפשר לבחור את הקבצים שוב ולהמשיך לפי התמונות שנשמרו.')
      await activePlan.current?.close()
      activePlan.current = null
      setPlan(null)
    } finally {
      setPhase('')
    }
  }

  return <Dialog title="ייבוא תמונות לפי מקום" onClose={close}>
    <input ref={input} type="file" hidden multiple accept="image/*,.zip,.json,.heic,.heif"
      onChange={event => {
        const files = [...event.currentTarget.files]
        event.currentTarget.value = ''
        select(files)
      }} />
    {busy ? <div className="import-progress" role="status">
      <p>{phase === 'scan' ? 'קוראים את מקומות הצילום…' : 'מעלים תמונות לאלבומים…'}</p>
      <progress max={progress[1] || 1} value={progress[1] ? progress[0] : undefined} />
      {!!progress[1] && <span>{progress[0]} מתוך {progress[1]}</span>}
    </div> : <>
      {report && <div className="import-summary" role="status">
        <p><strong>{report.uploaded}</strong> תמונות נוספו לאלבומים.</p>
        {!!report.failed && <p>{report.failed} תמונות לא הועלו. אפשר לבחור שוב את אותם קבצים ולנסות את התמונות החסרות.</p>}
        {report.firstAlbum && <button className="primary" onClick={() => { onOpenAlbum(report.firstAlbum); onClose() }}>פתיחת האלבום הראשון</button>}
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!plan && <button className="upload-area" onClick={() => input.current.click()}>
        <Archive size={30} strokeWidth={1.5} />
        <strong>בחירת ZIP או תמונות</strong>
        <span>אפשר לבחור גם קובצי JSON נלווים של Google Photos</span>
      </button>}
      {plan && <div className="import-summary">
        {plan.groups.length ? <ul className="import-groups">
          {plan.groups.map(group => <li key={group.title}><MapPin size={16} /><span>{group.title}</span><strong>{group.photos.length}</strong></li>)}
        </ul> : <p>לא נמצאו תמונות חדשות לייבוא.</p>}
        {!!plan.duplicates && <p>{plan.duplicates === 1 ? 'תמונה כפולה אחת דולגה.' : `${plan.duplicates} תמונות כפולות דולגו.`}</p>}
        {!!plan.skipped && <p>{plan.skipped} קבצים דולגו. הייבוא תומך בתמונות של עד 30 מ״ב.</p>}
        <div className="dialog-actions">
          {!!plan.count && <button className="primary" onClick={save}>ייבוא {plan.count === 1 ? 'תמונה אחת' : `${plan.count} תמונות`}</button>}
          <button className="secondary" onClick={() => input.current.click()}>בחירה מחדש</button>
        </div>
      </div>}
    </>}
    <p className="import-attribution">החלוקה נעשית במכשיר לפי היישוב הקרוב לנתוני הצילום. <a href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a></p>
  </Dialog>
}
