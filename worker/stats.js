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
    db.prepare(`CREATE TABLE IF NOT EXISTS purchases (session TEXT PRIMARY KEY, sid TEXT, page TEXT, version TEXT,
      amount INTEGER, currency TEXT, day TEXT, created INTEGER)`),
  ]);
  await db.prepare(`CREATE TABLE IF NOT EXISTS feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, page TEXT, version TEXT,
    kind TEXT, reason TEXT, comment TEXT, max_block INTEGER, day TEXT, created INTEGER)`).run();
  // Colonne « version » (test A/B) ajoutée après coup : sans effet si elle existe déjà.
  await db.prepare("ALTER TABLE visits ADD COLUMN version TEXT NOT NULL DEFAULT 'A'").run().catch(() => {});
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
  const ver = String(d.v || 'A').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'A';
  const now = Date.now();
  const db = env.STATS;
  await setup(db);
  const stmts = [
    db.prepare(`INSERT INTO visits (sid, page, day, max_block, n_blocks, pay, secs, src, dev, updated, version)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
      ON CONFLICT (sid, page) DO UPDATE SET max_block = max(max_block, excluded.max_block),
        n_blocks = excluded.n_blocks, pay = max(pay, excluded.pay), secs = max(secs, excluded.secs), updated = excluded.updated,
        version = excluded.version`)
      .bind(sid, page, new Date(now).toISOString().slice(0, 10), Math.min(int(d.m, 200), n), n, d.c ? 1 : 0,
        int(d.t, 86400), String(d.src || 'direct').slice(0, 40), d.d === 'mobile' ? 'mobile' : 'ordinateur', now, ver),
  ];
  if (Array.isArray(d.names) && d.names.length === n) {
    const names = JSON.stringify(d.names.map((x) => String(x).slice(0, 90)));
    stmts.push(db.prepare(`INSERT INTO pages (page, names, updated) VALUES (?1, ?2, ?3)
      ON CONFLICT (page) DO UPDATE SET names = excluded.names, updated = excluded.updated`).bind(`${page}#${ver}`, names, now));
  }
  if (Math.random() < 0.01) stmts.push(db.prepare('DELETE FROM visits WHERE updated < ?1').bind(now - 400 * 864e5));
  await db.batch(stmts);
  return new Response(null, { status: 204 });
}

// Fenêtre de sortie et bouton WhatsApp : raisons de départ, inscriptions, contacts.
export async function feedback(request, env) {
  if (request.method !== 'POST' || !env.STATS) return new Response(null, { status: 204 });
  let d;
  try { d = JSON.parse((await request.text()).slice(0, 4000)); } catch { return new Response(null, { status: 204 }); }
  const page = String(d.p || '');
  const kind = String(d.k || '');
  if (!/^\/[\w\-/.]{0,150}$/.test(page) || !['sortie', 'raison', 'liste', 'contact', 'whatsapp'].includes(kind)) return new Response(null, { status: 204 });
  await setup(env.STATS);
  const now = Date.now();
  await env.STATS.prepare('INSERT INTO feedback (page, version, kind, reason, comment, max_block, day, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
    .bind(page, String(d.v || 'A').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'A', kind, String(d.r || '').slice(0, 80),
      String(d.c || '').replace(/\s+/g, ' ').trim().slice(0, 300), int(d.m, 200), new Date(now).toISOString().slice(0, 10), now).run();
  return new Response(null, { status: 204 });
}

// Achat Stripe (appelé par le webhook) : client_reference_id = lr_<visite>_<page>_<version>, ajouté par le site.
export async function recordPurchase(env, session) {
  if (!env.STATS) return;
  const m = String(session.client_reference_id || '').match(/^lr_([a-z0-9]{6,40})_([a-z0-9-]{1,120})_([A-Z0-9]{1,3})$/);
  if (!m) return;
  await setup(env.STATS);
  const created = (session.created ? session.created * 1000 : Date.now());
  await env.STATS.prepare(`INSERT OR IGNORE INTO purchases (session, sid, page, version, amount, currency, day, created)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`)
    .bind(String(session.id), m[1], m[2] === 'site' ? '/' : `/events/${m[2]}/`, m[3], int(session.amount_total, 1e9),
      String(session.currency || 'eur').toUpperCase(), new Date(created).toISOString().slice(0, 10), created).run();
}

// Test statistique simple (deux proportions) : la version fait-elle mieux ou moins bien que A ?
function verdict(a, an, b, bn) {
  if (an < 100 || bn < 100) return 'pas encore assez de visites';
  const p = (a + b) / (an + bn), se = Math.sqrt(p * (1 - p) * (1 / an + 1 / bn));
  if (!se) return 'pas de différence nette';
  const z = (b / bn - a / an) / se;
  return z > 1.96 ? 'meilleure que A' : z < -1.96 ? 'moins bonne que A' : 'pas de différence nette';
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
  const buys = Object.fromEntries((await db.prepare('SELECT page, count(*) AS n FROM purchases WHERE day >= ?1 GROUP BY page').bind(since).all()).results.map((r) => [r.page, r.n]));
  const sel = url.searchParams.get('page') || pages[0]?.page || '';
  const srcs = (await db.prepare('SELECT src, count(*) AS v FROM visits WHERE day >= ?1 GROUP BY src ORDER BY v DESC LIMIT 15').bind(since).all()).results;

  const verSel = (url.searchParams.get('version') || '').toUpperCase();
  const link = (o) => { const u = new URLSearchParams({ jours: days, page: sel, source: src, appareil: dev, version: verSel, ...o }); for (const [k, v] of [...u]) if (!v) u.delete(k); return '/stats?' + u; };
  const opt = (k, v, label, cur) => `<a class="${String(cur) === String(v) ? 'on' : ''}" href="${esc(link({ [k]: v }))}">${esc(label)}</a>`;
  let body = `<h1>Lecture des pages</h1>
  <p class="filtres">Période : ${[7, 30, 90, 365].map((d) => opt('jours', d, d === 365 ? '1 an' : d + ' jours', days)).join('')}</p>
  <p class="filtres">Appareil : ${opt('appareil', '', 'tous', dev)}${opt('appareil', 'mobile', 'mobile', dev)}${opt('appareil', 'ordinateur', 'ordinateur', dev)}</p>
  <p class="filtres">Source : ${opt('source', '', 'toutes', src)}${srcs.map((s) => opt('source', s.src, `${s.src} (${s.v})`, src)).join('')}</p>
  <table class="liste"><tr><th>Page</th><th>Visites</th><th>Clics paiement</th><th>Achats</th></tr>
  ${pages.map((p) => `<tr class="${p.page === sel ? 'on' : ''}"><td><a href="${esc(link({ page: p.page, version: '' }))}">${esc(p.page)}</a></td><td>${p.v}</td><td>${p.p} (${pct(p.p, p.v)} %)</td><td>${buys[p.page] ?? 0}</td></tr>`).join('') || '<tr><td colspan="4">Aucune visite sur cette période.</td></tr>'}
  </table>`;

  if (sel) {
    // Comparaison des versions (test A/B)
    const a1 = [...args, sel], w1 = `${w} AND page = ?${a1.length}`;
    const vrows = (await db.prepare(`SELECT version, count(*) AS v, sum(pay) AS p, avg(secs) AS t FROM visits WHERE ${w1} GROUP BY version ORDER BY version`).bind(...a1).all()).results;
    const prow = Object.fromEntries((await db.prepare('SELECT version, count(*) AS n, sum(amount) AS a FROM purchases WHERE page = ?1 AND day >= ?2 GROUP BY version').bind(sel, since).all()).results.map((r) => [r.version, r]));
    const names0 = {};
    for (const r of vrows) { const pg = await db.prepare('SELECT names FROM pages WHERE page = ?1 OR page = ?2 ORDER BY length(page) DESC LIMIT 1').bind(`${sel}#${r.version}`, r.version === 'A' ? sel : '-').first(); names0[r.version] = pg ? JSON.parse(pg.names) : []; }
    const reachPrice = async (v) => {
      const i = (names0[v] || []).findIndex((x) => x.startsWith('Tarifs'));
      if (i < 0) return null;
      const r = await db.prepare(`SELECT count(*) AS n FROM visits WHERE ${w1} AND version = ?${a1.length + 1} AND max_block >= ?${a1.length + 2}`).bind(...a1, v, i).first();
      return r.n;
    };
    if (vrows.length > 1) {
      const A = vrows.find((r) => r.version === 'A') || vrows[0];
      let tr = '';
      for (const r of vrows) {
        const rp = await reachPrice(r.version), pr = prow[r.version] || { n: 0, a: 0 };
        tr += `<tr><td><b>${esc(r.version)}</b></td><td>${r.v}</td><td>${rp == null ? '—' : pct(rp, r.v) + ' %'}</td><td>${r.p} (${pct(r.p, r.v)} %)</td>
          <td>${pr.n} (${Math.round((pr.n / (r.v || 1)) * 1000) / 10} %)</td><td>${Math.round((pr.a || 0) / 100).toLocaleString('fr-FR')} €</td>
          <td>${r === A ? 'référence' : esc(verdict(A.p, A.v, r.p, r.v))}</td></tr>`;
      }
      body += `<h2>Test A/B · ${esc(sel)}</h2>
      <table class="liste"><tr><th>Version</th><th>Visites</th><th>Arrivent aux tarifs</th><th>Clics paiement</th><th>Achats</th><th>Montant</th><th>Verdict (clics paiement)</th></tr>${tr}</table>
      <p class="note">Le verdict compare les clics vers le paiement de chaque version à ceux de A (seuil statistique de 95 %), à partir de 100 visites par version. Les achats sont comptés grâce au webhook Stripe.</p>`;
    }
    const vers = vrows.map((r) => r.version);
    const curV = vers.includes(verSel) ? verSel : vers.includes('A') ? 'A' : vers[0] || 'A';
    if (vers.length > 1) body += `<p class="filtres">Lecture bloc par bloc de la version : ${vers.map((v) => opt('version', v, v, curV)).join('')}</p>`;
    const a2 = [...args, sel, curV], ws = `${w} AND page = ?${a2.length - 1} AND version = ?${a2.length}`;
    const tot = await db.prepare(`SELECT count(*) AS v, sum(pay) AS p, avg(secs) AS t FROM visits WHERE ${ws}`).bind(...a2).first();
    const deep = (await db.prepare(`SELECT max_block AS m, count(*) AS v, sum(pay) AS p FROM visits WHERE ${ws} GROUP BY max_block`).bind(...a2).all()).results;
    const names = names0[curV] || [];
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
    // Fenêtre de sortie et contacts
    const fb = (await db.prepare(`SELECT kind, reason, count(*) AS n FROM feedback WHERE page = ?1 AND day >= ?2 GROUP BY kind, reason ORDER BY n DESC`).bind(sel, since).all()).results;
    const comments = (await db.prepare(`SELECT day, version, reason, comment FROM feedback WHERE page = ?1 AND day >= ?2 AND comment != '' ORDER BY created DESC LIMIT 20`).bind(sel, since).all()).results;
    if (fb.length) {
      const count = (k, r) => fb.filter((x) => x.kind === k && (r == null || x.reason === r)).reduce((s, x) => s + x.n, 0);
      const waLabel = { tarif: 'Difficulté avec le tarif', contenu: 'Question sur le contenu', entretien: 'Entretien individuel' };
      const shown = count('sortie');
      body += `<h2>Avant de partir</h2>
      <p class="resume">Fenêtre de sortie affichée <b>${shown}</b> fois · <b>${count('raison')}</b> réponses · <b>${count('liste')}</b> inscriptions à la liste</p>
      <table class="liste"><tr><th>Raison donnée</th><th>Réponses</th></tr>${fb.filter((x) => x.kind === 'raison').map((x) => `<tr><td>${esc(x.reason)}</td><td>${x.n}</td></tr>`).join('') || '<tr><td colspan="2">Pas encore de réponse.</td></tr>'}</table>
      ${comments.length ? `<table class="liste"><tr><th>Date</th><th>Version</th><th>Raison</th><th>Commentaire</th></tr>${comments.map((c) => `<tr><td>${esc(c.day)}</td><td>${esc(c.version)}</td><td>${esc(c.reason)}</td><td>${esc(c.comment)}</td></tr>`).join('')}</table>` : ''}
      <h2>Contacts WhatsApp</h2>
      <table class="liste"><tr><th>Choix</th><th>Clics</th></tr>${Object.keys(waLabel).map((k) => `<tr><td>${waLabel[k]}</td><td>${count('whatsapp', k)}</td></tr>`).join('')}</table>`;
    }
    body += `<h2>${esc(sel)}${vers.length > 1 ? ' · version ' + esc(curV) : ''}</h2>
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
