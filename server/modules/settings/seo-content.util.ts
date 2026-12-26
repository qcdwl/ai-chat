import type { Request } from 'express';
import type { SeoSettings } from '@shared/api.interface';

export function buildRobotsText(seo: SeoSettings): string {
  const siteUrl = (seo.siteUrl || '').replace(/\/+$/, '');
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /settings',
    'Disallow: /chat',
    'Disallow: /draw',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /forgot-password',
    'Disallow: /api/',
  ];
  if (siteUrl) {
    lines.push('', `Sitemap: ${siteUrl}/sitemap.xml`);
  }
  return lines.join('\n');
}

export function resolveSiteUrl(req: Request, configured: string): string {
  if (configured) return configured.replace(/\/+$/, '');
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string' && forwardedProto
      ? forwardedProto.split(',')[0].trim()
      : req.protocol || 'https';
  const host = req.headers.host || 'localhost';
  return `${proto}://${host}`;
}

export function buildSitemapXml(siteUrl: string): string {
  const base = siteUrl.replace(/\/+$/, '');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${base}/</loc>`,
    '    <changefreq>daily</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
  ].join('\n');
}
