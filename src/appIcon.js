const iconSize = 180
const background = '#fcf9f6'
const isOldPadding = (r, g, b, a) => r === 252 && g === 249 && b === 246 && a === 255
const isBlackBar = (r, g, b, a) => Math.max(r, g, b) <= 30 && a === 255

function trimBars(image, bounds, axis, matches, minimum) {
  const other = axis === 'x' ? 'y' : 'x'
  const start = bounds[axis]
  const end = bounds[axis + 'End']
  const limit = Math.floor((end - start) * 0.38)
  const span = bounds[other + 'End'] - bounds[other]
  const misses = Math.floor(span * 0.02)

  function isBar(line) {
    let remaining = misses
    for (let cross = bounds[other]; cross < bounds[other + 'End']; cross++) {
      const index = 4 * (axis === 'x' ? cross * image.width + line : line * image.width + cross)
      const { data } = image
      if (!matches(data[index], data[index + 1], data[index + 2], data[index + 3]) && --remaining < 0) return false
    }
    return true
  }

  let before = 0
  let after = 0
  while (before <= limit && isBar(start + before)) before++
  while (after <= limit && isBar(end - after - 1)) after++
  if (before >= minimum && after >= minimum && before <= limit && after <= limit) {
    bounds[axis] += before
    bounds[axis + 'End'] -= after
  }
}

export async function prepareAppIcon(file, { saved = false, size = iconSize } = {}) {
  const bitmap = await createImageBitmap(file)
  try {
    const sample = document.createElement('canvas')
    const scale = Math.min(1, 360 / Math.max(bitmap.width, bitmap.height))
    sample.width = Math.max(1, Math.round(bitmap.width * scale))
    sample.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = sample.getContext('2d', { willReadFrequently: true })
    context.drawImage(bitmap, 0, 0, sample.width, sample.height)
    const pixels = context.getImageData(0, 0, sample.width, sample.height)
    const bounds = { x: 0, y: 0, xEnd: sample.width, yEnd: sample.height }
    if (saved) {
      trimBars(pixels, bounds, 'x', isOldPadding, 1)
      trimBars(pixels, bounds, 'y', isOldPadding, 1)
    }
    trimBars(pixels, bounds, 'x', isBlackBar, 2)
    trimBars(pixels, bounds, 'y', isBlackBar, 2)
    if (saved && bitmap.width === size && bitmap.height === size &&
      bounds.x === 0 && bounds.y === 0 && bounds.xEnd === sample.width && bounds.yEnd === sample.height) return file

    const scaleX = bitmap.width / sample.width
    const scaleY = bitmap.height / sample.height
    const cropWidth = (bounds.xEnd - bounds.x) * scaleX
    const cropHeight = (bounds.yEnd - bounds.y) * scaleY
    const side = Math.min(cropWidth, cropHeight)
    const x = bounds.x * scaleX + (cropWidth - side) / 2
    const y = bounds.y * scaleY + (cropHeight - side) / 2
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const output = canvas.getContext('2d')
    output.fillStyle = background
    output.fillRect(0, 0, size, size)
    output.drawImage(bitmap, x, y, side, side, 0, 0, size, size)
    const icon = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    if (!icon) throw new Error('לא הצלחנו להכין אייקון מהתמונה.')
    return icon
  } finally {
    bitmap.close()
  }
}

export async function resizeAppIcon(file, sizes) {
  const bitmap = await createImageBitmap(file)
  try {
    return await Promise.all(sizes.map(size => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      canvas.getContext('2d').drawImage(bitmap, 0, 0, size, size)
      return new Promise(resolve => canvas.toBlob(resolve, 'image/png'))
    }))
  } finally {
    bitmap.close()
  }
}
