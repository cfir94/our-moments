import { defineConfig } from 'vite'

export default defineConfig({
  root: 'src',
  envDir: '..',
  publicDir: '../public',
  base: './',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    assetsDir: 'site-assets',
  },
})
