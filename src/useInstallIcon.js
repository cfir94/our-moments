import { useEffect, useState } from 'react'
import { prepareAppIcon, resizeAppIcon } from './appIcon'
import { upgradeAppIcon } from './storage'

const cacheName = 'our-moments-install-icons-v1'
const sizes = [192, 512]
const pageUrl = name => new URL(`./${name}`, document.baseURI).href
const iconUrl = size => pageUrl(`install-icon-${size}.png`)

export function clearInstallIcons() {
  return window.caches?.delete(cacheName).catch(() => {})
}

function addLink(rel, href, size) {
  const link = document.createElement('link')
  link.rel = rel
  link.href = href
  if (size) {
    link.type = 'image/png'
    link.sizes.add(`${size}x${size}`)
  }
  document.head.append(link)
  return link
}

async function stageIcons(icon, signal) {
  const workers = navigator.serviceWorker
  const workerUrl = pageUrl('app-worker.js')
  await workers.register(workerUrl)
  const [small] = await resizeAppIcon(icon, sizes.slice(0, 1))
  if (!small) return false
  signal.throwIfAborted()
  const cache = await caches.open(cacheName)
  signal.throwIfAborted()
  await Promise.all([small, icon].map((image, index) =>
    cache.put(iconUrl(sizes[index]), new Response(image, {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' },
    }))))
  if (workers.controller?.scriptURL !== workerUrl) {
    await new Promise((resolve, reject) => {
      signal.throwIfAborted()
      const options = { once: true, signal }
      workers.addEventListener('controllerchange', resolve, options)
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  }
  signal.throwIfAborted()
  return workers.controller?.scriptURL === workerUrl
}

export function useInstallIcon(source, iconPath, userId) {
  const [prepared, setPrepared] = useState(null)
  useEffect(() => {
    if (!source) return
    const request = new AbortController()
    const appleLink = addLink('apple-touch-icon', source, 180)
    const links = [appleLink]
    let previewUrl
    let localAppleUrl

    async function prepare() {
      try {
        const response = await fetch(source, { signal: request.signal })
        if (!response.ok) throw new Error('Icon unavailable')
        const original = await response.blob()
        const apple = await prepareAppIcon(original, { saved: true, size: 180 })
        const [icon] = await resizeAppIcon(apple, [512])
        if (request.signal.aborted) return
        if (apple !== original && userId && iconPath) {
          const signed = await upgradeAppIcon(apple, iconPath, userId).catch(() => null)
          if (request.signal.aborted) return
          if (signed) appleLink.href = signed
        } else if (apple !== original && source.startsWith('blob:')) {
          localAppleUrl = URL.createObjectURL(apple)
          appleLink.href = localAppleUrl
        }
        previewUrl = URL.createObjectURL(icon)
        setPrepared({ source, url: previewUrl })
        const favicon = addLink('icon', previewUrl, 512)
        links.push(favicon)
        if (navigator.serviceWorker && window.caches && await stageIcons(icon, request.signal)) {
          favicon.href = iconUrl(192)
          favicon.sizes.value = '192x192'
          links.push(addLink('manifest', pageUrl('app.webmanifest')))
        }
      } catch {
        if (!request.signal.aborted && !previewUrl) setPrepared({ source, url: source })
      }
    }

    prepare()
    return () => {
      request.abort()
      for (const link of links) link.remove()
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      if (localAppleUrl) URL.revokeObjectURL(localAppleUrl)
    }
  }, [source, iconPath, userId])
  return prepared?.source === source ? prepared?.url : null
}
