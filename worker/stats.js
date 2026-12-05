// Statistiques de lecture (anonymes, sans cookie) stockées dans la base Cloudflare D1 « STATS ».
//  POST /api/t : reçoit l'état d'une visite (bloc le plus loin atteint, temps, clic paiement).
//  GET  /stats : tableau par page, protégé par le mot de passe du secret STATS_PASSWORD.
// Les visites de plus de 13 mois sont effacées automatiquement.

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS visits (sid TEXT NOT NULL, page TEXT NOT NULL, day TEXT NOT NULL,
      max_block INTEGER NOT NULL DEFAULT 0, n_blocks INTEGER NOT NULL DEFAULT 0, pay INTEGER NOT NULL DEFAULT 0,
      secs INTEGER NOT NULL DEFAULT 0, src TEXT, dev TEXT, updated INTEGER NOT NULL, PRIMARY KEY (sid, page))`),
    db.prepare('CREATE INDEX IF NOT EXISTS visits_page_day ON visits (page, day)'),
    db.prepare('CREATE TABLE IF NOT EXISTS pages (page TEXT PRIMARY KEY, names TEXT NOT NULL, updated INTEGER NOT NULL)'),
  ]);
  ready = true;
}

const int = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));

export async function track(request, env) {
  if (request.method !== 'POST' || !env.STATS) return new Response(null, { status: 204 });
  let d;
  try { d = JSON.parse((await request.text()).slice(0, 20000)); } catch { return new Response(null, { status: 204 }); }
  const page = String(d.p || '');
  const sid = String(d.s || '');
  if (!/^\/[\w\-/.]{0,150}$/.test(page) || !/^[a-z0-9]{6,40}$/.test(sid)) return new Response(null, { status: 204 });
  const n = int(d.n, 200);
  const now = Date.now();
  const db = env.STATS;
  await setup(db);
  const stmts = [
    db.prepare(`INSERT INTO visits (sid, page, day, max_block, n_blocks, pay, secs, src, dev, updated)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
      ON CONFLICT (sid, page) DO UPDATE SET max_block = max(max_block, excluded.max_block),
        n_blocks = excluded.n_blocks, pay = max(pay, excluded.pay), secs = max(secs, excluded.secs), updated = excluded.updated`)
      .bind(sid, page, new Date(now).toISOString().slice(0, 10), Math.min(int(d.m, 200), n), n, d.c ? 1 : 0,
        int(d.t, 86400), String(d.src || 'direct').slice(0, 40), d.d === 'mobile' ? 'mobile' : 'ordinateur', now),
  ];
  if (Array.isArray(d.names) && d.names.length === n) {
    const names = JSON.stringify(d.names.map((x) => String(x).slice(0, 90)));
    stmts.push(db.prepare(`INSERT INTO pages (page, names, updated) VALUES (?1, ?2, ?3)
      ON CONFLICT (page) DO UPDATE SET names = excluded.names, updated = excluded.updated`).bind(page, names, now));
  }
  if (Math.random() < 0.01) stmts.push(db.prepare('DELETE FROM visits WHERE updated < ?1').bind(now - 400 * 864e5));
  await db.batch(stmts);
  return new Response(null, { status: 204 });
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

function authorized(request, env) {
  const h = request.headers.get('authorization') || '';
  if (!h.startsWith('Basic ')) return false;
  try { return atob(h.slice(6)).split(':').slice(1).join(':') === env.STATS_PASSWORD; } catch { return false; }
}

export async function dashboard(request, env) {
  const html = (body, status = 200, extra = {}) => new Response(page(body), { status, headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store', ...extra } });
  if (!env.STATS) return html('<p>La base de statistiques n’est pas encore reliée (liaison D1 « STATS »).</p>', 503);
  if (!env.STATS_PASSWORD) return html('<p>Ajoutez le secret <b>STATS_PASSWORD</b> dans Cloudflare (Settings → Variables and Secrets) pour ouvrir ce tableau.</p>', 503);
  if (!authorized(request, env)) return html('<p>Mot de passe requis.</p>', 401, { 'www-authenticate': 'Basic realm="Statistiques", charset="UTF-8"' });

  const db = env.STATS;
  await setup(db);
  const url = new URL(request.url);
  const days = [7, 30, 90, 365].includes(+url.searchParams.get('jours')) ? +url.searchParams.get('jours') : 30;
  const since = new Date(Date.now() - (days - 1) * 864e5).toISOString().slice(0, 10);
  const src = url.searchParams.get('source') || '';
  const dev = url.searchParams.get('appareil') || '';
  const where = ['day >= ?1'], args = [since];
  if (src) { args.push(src); where.push(`src = ?${args.length}`); }
  if (dev) { args.push(dev); where.push(`dev = ?${args.length}`); }
  const w = where.join(' AND ');

  const pagesRes = await db.prepare(`SELECT page, count(*) AS v, sum(pay) AS p FROM visits WHERE ${w} GROUP BY page ORDER BY v DESC`).bind(...args).all();
  const pages = pagesRes.results;
  const sel = url.searchParams.get('page') || pages[0]?.page || '';
  const srcs = (await db.prepare('SELECT src, count(*) AS v FROM visits WHERE day >= ?1 GROUP BY src ORDER BY v DESC LIMIT 15').bind(since).all()).results;

  const link = (o) => { const u = new URLSearchParams({ jours: days, page: sel, source: src, appareil: dev, ...o }); for (const [k, v] of [...u]) if (!v) u.delete(k); return '/stats?' + u; };
  const opt = (k, v, label, cur) => `<a class="${String(cur) === String(v) ? 'on' : ''}" href="${esc(link({ [k]: v }))}">${esc(label)}</a>`;
  let body = `<h1>Lecture des pages</h1>
  <p class="filtres">Période : ${[7, 30, 90, 365].map((d) => opt('jours', d, d === 365 ? '1 an' : d + ' jours', days)).join('')}</p>
  <p class="filtres">Appareil : ${opt('appareil', '', 'tous', dev)}${opt('appareil', 'mobile', 'mobile', dev)}${opt('appareil', 'ordinateur', 'ordinateur', dev)}</p>
  <p class="filtres">Source : ${opt('source', '', 'toutes', src)}${srcs.map((s) => opt('source', s.src, `${s.src} (${s.v})`, src)).join('')}</p>
  <table class="liste"><tr><th>Page</th><th>Visites</th><th>Clics paiement</th></tr>
  ${pages.map((p) => `<tr class="${p.page === sel ? 'on' : ''}"><td><a href="${esc(link({ page: p.page }))}">${esc(p.page)}</a></td><td>${p.v}</td><td>${p.p} (${pct(p.p, p.v)} %)</td></tr>`).join('') || '<tr><td colspan="3">Aucune visite sur cette période.</td></tr>'}
  </table>`;

  if (sel) {
    const a2 = [...args, sel], ws = `${w} AND page = ?${a2.length}`;
    const tot = await db.prepare(`SELECT count(*) AS v, sum(pay) AS p, avg(secs) AS t FROM visits WHERE ${ws}`).bind(...a2).first();
    const deep = (await db.prepare(`SELECT max_block AS m, count(*) AS v, sum(pay) AS p FROM visits WHERE ${ws} GROUP BY max_block`).bind(...a2).all()).results;
    const pg = await db.prepare('SELECT names FROM pages WHERE page = ?1').bind(sel).first();
    const names = pg ? JSON.parse(pg.names) : [];
    const n = Math.max(names.length, ...deep.map((r) => r.m + 1), 0);
    const stop = Array(n).fill(0), payAt = Array(n).fill(0);
    for (const r of deep) { stop[r.m] += r.v; payAt[r.m] += r.p; }
    let reach = tot.v, prev = tot.v, rows = '';
    for (let i = 0; i < n; i++) {
      const r = pct(reach, tot.v), lost = prev - reach, lossPct = pct(lost, prev);
      rows += `<tr class="${lossPct >= 15 && i > 0 ? 'alerte' : ''}"><td>${i + 1}</td><td>${esc(names[i] ?? 'Bloc ' + (i + 1))}</td>
        <td><div class="barre"><span style="width:${r}%"></span></div></td><td>${r} %</td><td>${i ? (lost ? `−${lossPct} %` : '—') : ''}</td><td>${stop[i]}</td></tr>`;
      prev = reach; reach -= stop[i];
    }
    body += `<h2>${esc(sel)}</h2>
    <p class="resume"><b>${tot.v}</b> visites · <b>${tot.p ?? 0}</b> clics vers le paiement (${pct(tot.p, tot.v)} %) · temps moyen <b>${Math.round((tot.t ?? 0) / 60 * 10) / 10}</b> min</p>
    <table class="blocs"><tr><th>#</th><th>Bloc</th><th colspan="2">Visites qui l’atteignent</th><th>Perte</th><th>S’arrêtent ici</th></tr>${rows}</table>
    <p class="note">« Perte » : part des visiteuses qui ont lu le bloc précédent mais n’arrivent pas à celui-ci. Les lignes en rose perdent 15 % ou plus.
    Un clic sur un lien « Je prends la mer » qui saute vers les tarifs compte comme si les blocs intermédiaires avaient été atteints.
    Si l’ordre des blocs a changé pendant la période, les chiffres anciens se rapportent à l’ancien ordre.</p>`;
  }
  return html(body);
}

const page = (body) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Statistiques</title>
<style>
body{font:15px/1.5 system-ui,sans-serif;margin:0;padding:24px 16px 60px;background:#f7f3ee;color:#2a1f24}
main{max-width:1000px;margin:auto}h1,h2{color:#744b5d;font-weight:600}h2{margin-top:36px}
table{border-collapse:collapse;width:100%;background:#fff;margin:12px 0}th,td{padding:7px 10px;border-bottom:1px solid #eee;text-align:left;vertical-align:middle}
th{font-size:13px;color:#777;font-weight:600}tr.on td{background:#f3ebef}tr.alerte td{background:#fbe9ee}
.barre{background:#eee;height:10px;border-radius:5px;min-width:120px}.barre span{display:block;height:10px;border-radius:5px;background:#744b5d}
.filtres a{display:inline-block;margin:2px 6px 2px 0;padding:3px 10px;border:1px solid #d8c9cf;border-radius:14px;color:#744b5d;text-decoration:none;font-size:14px}
.filtres a.on{background:#744b5d;color:#fff}.note{font-size:13px;color:#666}.resume{font-size:17px}
@media(max-width:640px){td,th{padding:6px}.barre{min-width:60px}}
</style></head><body><main>${body}</main></body></html>`;
