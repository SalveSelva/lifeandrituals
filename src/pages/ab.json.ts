// Liste des tests A/B, lue par le worker : { "venus-7-seas": { "B": "/events/venus-7-seas-b/" } }
// Une variante est en test tant qu'elle est « Visible sur le site » et que « Test actif » n'est pas décoché.
import { getCollection } from 'astro:content';
export async function GET() {
  const all = await getCollection('events', (e) => e.data.published);
  const out: Record<string, Record<string, string>> = {};
  for (const e of all) {
    if (!e.data.variant_of || e.data.test_actif === false || !all.some((m) => m.id === e.data.variant_of)) continue;
    const v = String(e.data.variant_name || e.id.split('-').pop()).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'B';
    (out[e.data.variant_of] ??= {})[v] = `/events/${e.id}/`;
  }
  return new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json' } });
}
