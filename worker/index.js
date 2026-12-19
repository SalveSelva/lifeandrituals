// Petit serveur Cloudflare : sert le site, et reçoit le formulaire de contact.
// Le message est envoyé par email à l'adresse gardée en secret dans Cloudflare
// (variable CONTACT_TO) : elle n'apparaît jamais dans le site ni dans GitHub.
//
// Deux façons d'envoyer l'email (configurer l'une des deux dans Cloudflare) :
//  A. Cloudflare Email Routing (gratuit, quand le domaine est chez Cloudflare) :
//     liaison « send_email » nommée MAILER + variables CONTACT_TO et CONTACT_FROM.
//  B. Brevo (déjà utilisé, gratuit jusqu'à 300 emails/jour) : secret BREVO_API_KEY + CONTACT_TO + CONTACT_FROM.
//  C. Resend (gratuit jusqu'à 3 000 emails/mois) : secret RESEND_API_KEY + CONTACT_TO.
// Attention : l'option A remplace les MX du domaine. Avec Google Workspace, utiliser B ou C.
// Anti-robots : champ piège invisible + Cloudflare Turnstile si TURNSTILE_SECRET est défini.

import { EmailMessage } from 'cloudflare:email';
import { stripeWebhook } from './meta.js';
import { track, dashboard, feedback } from './stats.js';
import { abTest } from './ab.js';
import { guide } from './guide.js';

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const emailOk = (s) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(s);
const b64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};

async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip ?? '' }),
  });
  const j = await r.json().catch(() => ({}));
  return j.success === true;
}

async function sendMail(env, { name, email, message, host }) {
  const subject = `Message du site ${host} — ${name}`;
  const text = `Nom : ${name}\nEmail : ${email}\nSite : ${host}\n\n${message}\n`;

  if (env.MAILER && env.CONTACT_TO && env.CONTACT_FROM) {
    const raw = [
      `From: Site ${host} <${env.CONTACT_FROM}>`,
      `To: <${env.CONTACT_TO}>`,
      `Reply-To: <${email}>`,
      `Subject: =?UTF-8?B?${b64(subject)}?=`,
      `Message-ID: <${crypto.randomUUID()}@${env.CONTACT_FROM.split('@')[1]}>`,
      `Date: ${new Date().toUTCString()}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      b64(text).replace(/.{76}/g, '$&\r\n'),
    ].join('\r\n');
    await env.MAILER.send(new EmailMessage(env.CONTACT_FROM, env.CONTACT_TO, raw));
    return true;
  }
  if (env.BREVO_API_KEY && env.CONTACT_TO && env.CONTACT_FROM) {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: `Site ${host}`, email: env.CONTACT_FROM }, to: [{ email: env.CONTACT_TO }], replyTo: { email, name }, subject, textContent: text }),
    });
    if (!r.ok) throw new Error(`Brevo ${r.status}`);
    return true;
  }
  if (env.RESEND_API_KEY && env.CONTACT_TO) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.CONTACT_FROM || 'Site <onboarding@resend.dev>', to: [env.CONTACT_TO], reply_to: email, subject, text }),
    });
    if (!r.ok) throw new Error(`Resend ${r.status}`);
    return true;
  }
  return false;
}

async function contact(request, env) {
  if (request.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);
  const data = await request.json().catch(() => null);
  if (!data) return json({ error: 'Formulaire illisible.' }, 400);
  if (data.website) return json({ ok: true }); // champ piège rempli : robot, on ignore en silence

  const name = clean(data.name, 120);
  const email = clean(data.email, 200).replace(/\n/g, '');
  const message = clean(data.message, 5000);
  if (!name || !message) return json({ error: 'Merci de remplir votre nom et votre message.' }, 400);
  if (!emailOk(email)) return json({ error: 'Cette adresse email ne semble pas valide.' }, 400);

  const ip = request.headers.get('cf-connecting-ip');
  if (!(await verifyTurnstile(env, data['cf-turnstile-response'], ip)))
    return json({ error: 'La vérification anti-robot a échoué. Rechargez la page et réessayez.' }, 400);

  try {
    const sent = await sendMail(env, { name, email, message, host: new URL(request.url).hostname });
    if (!sent) return json({ error: "Le formulaire n'est pas encore relié à une boîte email." }, 503);
    return json({ ok: true });
  } catch (e) {
    console.error('contact', e);
    return json({ error: "Le message n'a pas pu être envoyé. Réessayez dans un instant." }, 502);
  }
}

// La clé Brevo peut s'appeler BREVO_API_KEY ou BREVO_LR_API_KEY dans Cloudflare.
function withBrevoKey(env) {
  if (env.BREVO_API_KEY || !env.BREVO_LR_API_KEY) return env;
  return Object.create(env, { BREVO_API_KEY: { value: env.BREVO_LR_API_KEY } });
}

// Brevo désactive une clé restée 90 jours sans appel réussi : une lecture légère par semaine la garde active.
async function keepBrevoKeyAlive(env) {
  if (!env.BREVO_API_KEY) return;
  const r = await fetch('https://api.brevo.com/v3/contacts/lists?limit=1', {
    headers: { 'api-key': env.BREVO_API_KEY, accept: 'application/json' },
  });
  if (!r.ok) console.error('Brevo keep-alive', r.status);
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(keepBrevoKeyAlive(withBrevoKey(env)));
  },

  async fetch(request, env) {
    env = withBrevoKey(env);
    const url = new URL(request.url);
    if (url.pathname === '/api/contact') return contact(request, env);
    if (url.pathname === '/api/guide') return guide(request, env);
    if (url.pathname === '/api/stripe-webhook') return stripeWebhook(request, env);
    if (url.pathname === '/api/t') return track(request, env);
    if (url.pathname === '/api/feedback') return feedback(request, env);
    if (url.pathname === '/stats' || url.pathname === '/stats/') return dashboard(request, env);
    // Ancienne liste « Événements » → page Offres.
    if (url.pathname === '/events' || url.pathname === '/events/') return Response.redirect(new URL('/offres' + url.search, url), 301);
    if (url.pathname.startsWith('/events/')) {
      const ab = await abTest(request, env);
      if (ab) return ab;
    }
    return env.ASSETS.fetch(request);
  },
};
