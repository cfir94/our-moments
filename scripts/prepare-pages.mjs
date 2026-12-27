import { copyFile, cp, rm } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const build = new URL('dist/', root)

for (const folder of ['site-assets', 'photos']) {
  const destination = new URL(folder, root)
  await rm(destination, { recursive: true, force: true })
  await cp(new URL(folder, build), destination, { recursive: true })
}
for (const file of ['index.html', 'app.webmanifest', 'app-worker.js']) {
  await copyFile(new URL(file, build), new URL(file, root))
}
