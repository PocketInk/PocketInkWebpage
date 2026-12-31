import { defineConfig } from 'astro/config'
export default defineConfig({
  site: 'https://pocketink.net',
  base: process.env.PAGES_BASE || '/',
  output: 'static',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
})
