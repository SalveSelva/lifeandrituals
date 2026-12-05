// Inscription à la mailing list Brevo, avec double opt-in (la personne confirme par un clic dans un email).
// Appelée par le popup de sortie : POST /api/newsletter avec { prenom, email, source }.
//
// À régler dans Cloudflare → Settings → Variables and Secrets (jamais dans GitHub) :
//  - BREVO_API_KEY          (secret) clé API Brevo, déjà utilisée par le formulaire de contact
//  - BREVO_LIST_ID          numéro de la liste Brevo (ex. 3)
//  - BREVO_DOI_TEMPLATE_ID  numéro du modèle d'email de confirmation (modèle « double opt-in » dans Brevo)
// Facultatif :
//  - BREVO_REDIRECT_URL     page affichée après le clic de confirmation (par défaut : la page d'accueil)
//  - BREVO_FIRSTNAME_ATTR   nom de l'attribut prénom dans Brevo (par défaut PRENOM)
//  - BREVO_SOURCE_ATTR      nom d'un attribut texte créé dans Brevo pour garder l'origine (ex. SOURCE)

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

const clean = (s, max) => String(s ?? '').replace(/[\r\n]/g, ' ').trim().slice(0, max);
const emailOk = (s) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(s);

export async function newsletter(request, env) {
  if (request.method !== 'POST') return json({ error: 'Méthode non autorisée.' }, 405);
  const data = await request.json().catch(() => null);
  if (!data) return json({ error: 'Formulaire illisible.' }, 400);
  if (data.website) return json({ ok: true }); // champ piège rempli : robot, on ignore

  const prenom = clean(data.prenom, 80);
  const email = clean(data.email, 200).toLowerCase();
  const source = clean(data.source, 120);
  if (!emailOk(email)) return json({ error: 'Cette adresse email ne semble pas valide.' }, 400);

  const listId = Number(env.BREVO_LIST_ID);
  const templateId = Number(env.BREVO_DOI_TEMPLATE_ID);
  if (!env.BREVO_API_KEY || !listId || !templateId)
    return json({ error: "L'inscription n'est pas encore ouverte." }, 503);

  const origin = new URL(request.url).origin;
  const attributes = {};
  if (prenom) attributes[env.BREVO_FIRSTNAME_ATTR || 'PRENOM'] = prenom;
  if (source && env.BREVO_SOURCE_ATTR) attributes[env.BREVO_SOURCE_ATTR] = source;

  try {
    const res = await fetch('https://api.brevo.com/v3/contacts/doubleOptinConfirmation', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        email,
        attributes,
        includeListIds: [listId],
        templateId,
        redirectionUrl: env.BREVO_REDIRECT_URL || `${origin}/`,
      }),
    });
    if (!res.ok) {
      console.error('newsletter', res.status, await res.text());
      return json({ error: "L'inscription n'a pas pu être enregistrée. Réessayez dans un instant." }, 502);
    }
    console.log('newsletter ok', source);
    return json({ ok: true });
  } catch (e) {
    console.error('newsletter', e);
    return json({ error: "L'inscription n'a pas pu être enregistrée. Réessayez dans un instant." }, 502);
  }
}
