import { url } from '../catalog'

export function GET() {
  const sitemap = new URL(url('sitemap.xml'), import.meta.env.SITE)
  return new Response(`User-agent: *\nAllow: /\nSitemap: ${sitemap}\n`)
}
