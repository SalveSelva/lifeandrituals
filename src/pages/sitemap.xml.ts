// Plan du site pour Google. Les pages « Merci » n'y figurent jamais.
import { getCollection } from 'astro:content';
import { CATEGORIES, lienCategorie } from '../lib/offres';
export async function GET({ site }: { site: URL }) {
  const events = await getCollection('events', (e) => e.data.published && !e.data.variant_of);
  const pages = await getCollection('pages', (p) => p.id !== 'accueil');
  const articles = await getCollection('articles', (a) => !a.data.brouillon);
  const urls = ['/', '/offres', ...CATEGORIES.map((c) => lienCategorie(c.nom)), '/articles', ...pages.map((p) => `/${p.id}`), ...events.map((e) => `/events/${e.id}`), ...articles.map((a) => `/articles/${a.id}`)];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${new URL(u, site).href}</loc></url>`).join('\n')}\n</urlset>\n`;
  return new Response(body, { headers: { 'content-type': 'application/xml' } });
}
