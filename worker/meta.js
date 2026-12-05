// API Conversions Meta : Stripe prévient ce serveur à chaque paiement réussi,
// et le serveur envoie l'achat (« Purchase ») à Meta, directement, sans passer par le navigateur.
//
// Déduplication avec le pixel (Google Tag Manager) : les deux envoient le même numéro,
// celui du paiement Stripe (session_id). Meta reconnaît le doublon et ne compte l'achat qu'une fois.
//
// À configurer dans Cloudflare (Workers & Pages → lifeandrituals → Settings → Variables and Secrets) :
//   META_PIXEL_ID          : numéro du dataset Meta (ex. LR-Venus_Rising) — pas secret
//   META_ACCESS_TOKEN      : jeton Meta (secret)
//   STRIPE_WEBHOOK_SECRET  : clé « whsec_… » du webhook Stripe (secret)
//   META_SITE_DOMAIN       : facultatif, ex. lifeandrituals.com — n'envoie que les paiements
//                            qui reviennent vers ce site (utile si le compte Stripe sert à plusieurs sites)
//   META_TEST_CODE         : facultatif, code « TEST… » de l'outil Test events de Meta, à retirer après le test

const GRAPH = 'https://graph.facebook.com/v21.0';

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
// Meta demande les données personnelles normalisées puis chiffrées (SHA-256), jamais en clair.
const hashed = async (s) => {
  const v = String(s ?? '').trim().toLowerCase();
  return v ? [await sha256(v)] : undefined;
};

// Vérifie que le message vient bien de Stripe (signature « Stripe-Signature »).
async function stripeVerified(payload, header, secret, toleranceSec = 300) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(
    header.split(',').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k.trim(), v.trim()]),
  );
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const signatures = header.split(',').filter((p) => p.trim().startsWith('v1=')).map((p) => p.trim().slice(3));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = hex(await crypto.subtle.sign('HMAC', key, enc.encode(`${t}.${payload}`)));
  return signatures.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
}
function timingSafeEqual(a, b) {
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Construit l'événement « Purchase » à partir de la session de paiement Stripe.
export async function purchaseEvent(session) {
  const c = session.customer_details ?? {};
  const a = c.address ?? {};
  const [first, ...rest] = String(c.name ?? '').trim().split(/\s+/);
  const sourceUrl = String(session.success_url ?? '').replace('{CHECKOUT_SESSION_ID}', session.id);
  const page = sourceUrl ? new URL(sourceUrl).pathname.split('/').filter(Boolean).pop() ?? '' : '';

  const user_data = {
    em: await hashed(c.email),
    ph: await hashed(String(c.phone ?? '').replace(/\D/g, '')),
    fn: await hashed(first),
    ln: await hashed(rest.join(' ')),
    ct: await hashed(String(a.city ?? '').replace(/\s/g, '')),
    zp: await hashed(String(a.postal_code ?? '').replace(/\s/g, '')),
    country: await hashed(a.country),
    external_id: await hashed(session.customer ?? c.email),
  };
  for (const k of Object.keys(user_data)) if (!user_data[k]) delete user_data[k];

  return {
    event_name: 'Purchase',
    event_time: Math.floor(Date.now() / 1000),
    event_id: session.id, // même numéro que celui envoyé par la page « merci » → déduplication
    action_source: 'website',
    event_source_url: sourceUrl || undefined,
    user_data,
    custom_data: {
      value: (session.amount_total ?? 0) / 100,
      currency: String(session.currency ?? 'eur').toUpperCase(),
      content_name: page.replace(/-merci$/, '') || undefined,
      order_id: session.id,
    },
  };
}

import { recordPurchase } from './stats.js';

export async function stripeWebhook(request, env) {
  if (request.method !== 'POST') return new Response('Méthode non autorisée', { status: 405 });
  const payload = await request.text();
  if (!(await stripeVerified(payload, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET)))
    return new Response('Signature invalide', { status: 400 });

  const evt = JSON.parse(payload);
  const ok = (msg) => new Response(msg, { status: 200 });
  if (!['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(evt.type))
    return ok('Ignoré : type');
  const session = evt.data?.object ?? {};
  if (session.payment_status !== 'paid') return ok('Ignoré : pas encore payé');
  // Statistiques : relie l'achat à la visite (et à la version du test A/B) via client_reference_id.
  await recordPurchase(env, session).catch((e) => console.error('stats achat', e));
  if (env.META_SITE_DOMAIN && !String(session.success_url ?? '').includes(env.META_SITE_DOMAIN))
    return ok('Ignoré : autre site');
  if (!env.META_PIXEL_ID || !env.META_ACCESS_TOKEN) return ok('Ignoré : Meta pas configuré');

  const body = { data: [await purchaseEvent(session)] };
  if (env.META_TEST_CODE) body.test_event_code = env.META_TEST_CODE;
  const r = await fetch(`${GRAPH}/${env.META_PIXEL_ID}/events?access_token=${encodeURIComponent(env.META_ACCESS_TOKEN)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    console.error('meta', r.status, await r.text().catch(() => ''));
    return new Response('Meta a refusé, Stripe réessaiera', { status: 502 }); // Stripe renvoie automatiquement
  }
  return ok('Envoyé à Meta');
}
