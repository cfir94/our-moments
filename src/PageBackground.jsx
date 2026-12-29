import React, { useState } from 'react'
import { pagePaper } from './model'
import { Swatches } from './Dialogs'

const patterns = [
  ['dots', 'נקודות'], ['plain', 'חלק'], ['gingham', 'משבצות'],
  ['confetti', 'קונפטי'], ['petals', 'פרחים'], ['stripes', 'פסים'],
]

export default function PageBackgroundForm({ page, albumTheme, onSave }) {
  const [theme, setTheme] = useState(page.theme ?? null)
  const [pattern, setPattern] = useState(page.pattern ?? 'dots')
  const paper = pagePaper(theme, albumTheme)
  return <form className="form-stack" onSubmit={event => {
    event.preventDefault()
    onSave({ theme, pattern })
  }}>
    <div className="field-label">צבע העמוד</div>
    <div className="page-background-colors">
      <button className="secondary" type="button" aria-pressed={theme === null} onClick={() => setTheme(null)}>צבע האלבום</button>
      <Swatches selected={theme} onChange={setTheme} />
    </div>
    <div className="field-label" id="page-pattern-label">דוגמת רקע</div>
    <div className="background-patterns" role="group" aria-labelledby="page-pattern-label">
      {patterns.map(([id, name]) => <button key={id} type="button" aria-pressed={id === pattern} onClick={() => setPattern(id)}>
        <span className="page-paper pattern-swatch" data-paper-pattern={id} style={paper} aria-hidden="true" />
        {name}
      </button>)}
    </div>
    <button className="primary submit">שמירת רקע העמוד</button>
  </form>
}
