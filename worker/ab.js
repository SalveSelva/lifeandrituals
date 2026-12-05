// Test A/B : toutes les pubs pointent vers /events/<page>/ ; chaque visiteuse reçoit au hasard
// la version A (page principale) ou une variante (B, C…), et la garde ensuite (cookie de 30 jours,
// sans donnée personnelle). L'adresse affichée ne change pas.
// Pour voir une version précise : ajouter ?version=b à l'adresse.

let cache = { at: 0, map: {} };
async function tests(request, env) {
  if (Date.now() - cache.at < 60_000) return cache.map;
  try {
    const r = await env.ASSETS.fetch(new URL('/ab.json', request.url));
    cache = { at: Date.now(), map: r.ok ? await r.json() : {} };
  } catch { cache = { at: Date.now(), map: {} }; }
  return cache.map;
}

export async function abTest(request, env) {
  if (request.method !== 'GET') return null;
  const url = new URL(request.url);
  const m = url.pathname.match(/^\/events\/([a-z0-9-]+)\/?$/);
  if (!m) return null;
  const slug = m[1];
  const variants = (await tests(request, env))[slug];
  if (!variants || !Object.keys(variants).length) return null;

  const versions = ['A', ...Object.keys(variants)];
  const name = `ab_${slug.replace(/-/g, '_')}`;
  const cookie = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([A-Z0-9]+)`))?.[1];
  const forced = (url.searchParams.get('version') || '').toUpperCase();
  let v = versions.includes(forced) ? forced : versions.includes(cookie) ? cookie : versions[Math.floor(Math.random() * versions.length)];

  let res;
  if (v === 'A') {
    res = await env.ASSETS.fetch(new Request(new URL(`/events/${slug}/` + url.search, url), request));
  } else {
    res = await env.ASSETS.fetch(new Request(new URL(variants[v] + url.search, url), request));
  }
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'private, no-store');
  out.headers.append('vary', 'Cookie');
  if (cookie !== v) out.headers.append('set-cookie', `${name}=${v}; Path=/; Max-Age=2592000; SameSite=Lax; Secure`);
  return out;
}
