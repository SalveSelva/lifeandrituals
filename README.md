# Life & Rituals — site lifeandrituals.com

Site en code (Astro) hébergé gratuitement sur Cloudflare, modifiable :
- par vous, dans l'éditeur **Pages CMS** (app.pagescms.org) ;
- par Claude, directement dans ces fichiers.

À chaque enregistrement, Cloudflare reconstruit et remet le site en ligne en 1 à 2 minutes.

## Structure du site
| Page | Adresse | Fichier |
|---|---|---|
| Accueil | `/` | `src/content/pages/accueil.md` |
| Événements (liste automatique) | `/events` | — |
| Une page par événement | `/events/<nom>` | `src/content/events/<nom>.md` |
| Jana Yana | `/jana-yana` | `src/content/pages/jana-yana.md` |
| Contact | `/contact` | `src/content/pages/contact.md` |
| Pages « Merci » (cachées) | `/events/<nom>-merci` | `src/content/merci/<nom>-merci.md` |

Les anciennes adresses Wix (`/accueil`, `/reservations`, `/blog`, `/post/…`) renvoient vers l'accueil (`public/_redirects`).

## Les blocs
Chaque page est une suite de blocs que l'on ajoute, retire ou déplace dans l'éditeur :
en-tête, bandeau de mots-clés, texte (avec image), liste, grille de rubriques, cartes avec photo,
galerie, chiffres clés, témoignages, biographie, personnes, tarifs, calendrier, questions fréquentes,
citations, liste des événements, Instagram, formulaire de contact.

La biographie de Jana s'écrit une seule fois (« Biographie de Jana ») et apparaît partout où le bloc est placé.

## Le thème
Tout le style est dans **`src/styles/theme.css`** : couleurs, polices, tailles, boutons.
Changer une variable en haut du fichier change tout le site.

## Pages « Merci » et suivi publicitaire
- Jamais dans le menu, la liste des événements ni le plan du site, et marquées « ne pas indexer » pour Google.
- Elles ne s'affichent que si l'adresse contient `?session_id=…`, ce que Stripe ajoute après un paiement.
  Sinon, retour immédiat à l'accueil, sans rien envoyer au suivi.
- Avec un paiement, elles envoient à Google Tag Manager l'événement `purchase` (réglable),
  avec le numéro de paiement Stripe, une seule fois par paiement.
- Dans Stripe, pour chaque lien de paiement : « Après le paiement » → « Rediriger vers votre site » :
  `https://www.lifeandrituals.com/events/venus-rising-merci?session_id={CHECKOUT_SESSION_ID}`
- Mettre l'identifiant `GTM-…` dans « Réglages du site ».

## Formulaire de contact
Le formulaire envoie le message à `/api/contact` (`worker/index.js`), qui l'envoie par email.
L'adresse de réception n'apparaît ni sur le site ni dans GitHub : c'est un secret Cloudflare.
Protection anti-robots : champ piège invisible + Cloudflare Turnstile (gratuit).

À configurer dans Cloudflare (Workers & Pages → lifeandrituals → Settings → Variables and Secrets) :
- `CONTACT_TO` (secret) : l'adresse qui reçoit les messages ;
- `CONTACT_FROM` : l'adresse d'expédition (domaine déjà authentifié chez Brevo) ;
- envoi, au choix :
  - **Brevo** (recommandé, déjà utilisé) : secret `BREVO_API_KEY` ;
  - **Resend** (gratuit jusqu'à 3 000 emails/mois) : secret `RESEND_API_KEY` ;
  - Cloudflare Email Routing : à éviter tant que les emails passent par Google Workspace,
    car il remplace les MX du domaine.
- Turnstile : créer un widget (Cloudflare → Turnstile), mettre la clé de site dans « Réglages du site »
  et la clé secrète en secret `TURNSTILE_SECRET`.

## Commandes
```
npm install
npm run dev     # aperçu local
npm run build   # site final dans dist/
```
