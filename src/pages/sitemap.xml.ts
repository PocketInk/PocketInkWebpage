import { guide, devices, url } from '../catalog'
export function GET() {
  const pages = [
    '',
    'devices/',
    'install/',
    'docs/',
    'releases/',
    ...Object.keys(guide).map((k) => k + '/'),
    ...devices.map((d) => 'devices/' + d.id + '/'),
  ]
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      pages.map((p) => '<url><loc>' + new URL(url(p), import.meta.env.SITE) + '</loc></url>').join('') +
      '</urlset>',
    { headers: { 'Content-Type': 'application/xml' } },
  )
}
