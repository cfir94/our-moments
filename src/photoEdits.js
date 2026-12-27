export const presets = {
  original: { label: 'מקורי', css: '' },
  film: { label: 'פילם', css: 'sepia(.25) saturate(.80) contrast(.93)' },
  warm: { label: 'חמים', css: 'sepia(.27) saturate(1.17)' },
  dusk: { label: 'דמדומים', css: 'hue-rotate(14deg) saturate(.79) brightness(.91)' },
  mono: { label: 'שחור־לבן', css: 'grayscale(1) contrast(1.06)' },
}

export const defaultEdits = {
  preset: 'original', brightness: 100, contrast: 100, saturation: 100,
  red: 100, green: 100, blue: 100, zoom: 100, horizontal: 0, vertical: 0,
}

export function photoFrame(aspect, maxWidth = 320, maxHeight = 350) {
  const imageWidth = Math.min(maxWidth - 24, (maxHeight - 60) * aspect)
  return {
    w: Math.max(104, Math.round(imageWidth) + 24),
    h: Math.max(90, Math.round(imageWidth / aspect) + 60),
  }
}

export function imageStyle(values, filterId) {
  const edit = { ...defaultEdits, ...values }
  const usesRgb = edit.red !== 100 || edit.green !== 100 || edit.blue !== 100
  const zoom = edit.zoom
  return {
    edit,
    usesRgb,
    style: {
      width: `${zoom}%`, height: `${zoom}%`,
      left: `${-(zoom - 100) * (edit.horizontal + 100) / 200}%`,
      top: `${-(zoom - 100) * (edit.vertical + 100) / 200}%`,
      filter: [
        `brightness(${edit.brightness}%) contrast(${edit.contrast}%) saturate(${edit.saturation}%)`,
        presets[edit.preset]?.css,
        usesRgb ? `url("#${filterId}")` : '',
      ].filter(Boolean).join(' '),
    },
  }
}
