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

Chaque bloc a une case « Cacher ce bloc » : coché, il reste dans l'éditeur mais n'apparaît plus sur le site.

Chaque bloc peut aussi recevoir un **décor en haut** et un **décor en bas** (une icône SVG du dossier icones, ou n'importe quelle image), centré, sur le même fond que le bloc, en taille petite, moyenne ou grande.

Chaque bloc « Biographie de Jana » a son propre texte : le modifier ne change aucune autre page. Un champ laissé vide reprend le texte commun (« Biographie de Jana »). La signature se règle une fois, dans ce texte commun.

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
- Un lien Stripe par tarif : ajouter le tarif et le montant à l'adresse de retour, pour que le suivi reçoive la bonne valeur :
  `…/events/venus-7-seas-merci?session_id={CHECKOUT_SESSION_ID}&tarif=early-bird&montant=1347`

## Tarifs datés
Dans le bloc « Tarifs », chaque tarif a une date « Offre valable jusqu'au » : il est affiché jusqu'à ce jour inclus, puis disparaît.
Sans date, il est affiché en permanence.

Mode dynamique (champ « Mode dynamique : heures offertes… », ex. 48) : une visiteuse qui a vu un tarif avant sa fin
et revient après reçoit, pour elle seule, 48 h de plus (une fois, pour le dernier tarif expiré qu'elle a vu),
avec la mention « Offre prolongée pour vous : encore X heures ». Le lien Stripe de ce tarif doit donc rester actif.

## API Conversions Meta (achats envoyés par le serveur)
En plus du pixel (dans le navigateur, via Google Tag Manager), chaque paiement Stripe réussi est envoyé
directement à Meta par le serveur (`worker/meta.js`). Meta reçoit ainsi l'achat même si le visiteur
bloque les cookies ou ferme la page, avec son email chiffré, ce qui améliore le ciblage des pubs. Gratuit.

**Pixels des visites** : le pixel Meta et le pixel TikTok sont intégrés directement (Réglages du site : « Pixel Meta », « Pixel TikTok »), sans Google Tag Manager. Le pixel Meta n'envoie que les visites ; les achats Meta passent uniquement par le serveur. TikTok reçoit l'achat (`CompletePayment`) depuis la page merci.

**Pas de double comptage** : le pixel et le serveur envoient le même numéro (le `session_id` Stripe).
Dans Google Tag Manager, la balise Meta « Purchase » de la page merci doit utiliser ce numéro comme
`eventID` : `fbq('track', 'Purchase', {value, currency}, {eventID: <variable dataLayer transaction_id>})`.

À configurer une fois :
1. **Meta** → Events Manager → dataset du site → Paramètres → API Conversions → « Generate access token ».
2. **Stripe** → Développeurs → Webhooks → Ajouter un endpoint :
   `https://www.lifeandrituals.com/api/stripe-webhook`, événements `checkout.session.completed`
   et `checkout.session.async_payment_succeeded`. Copier la « clé de signature » (`whsec_…`).
3. **Cloudflare** (Workers & Pages → lifeandrituals → Settings → Variables and Secrets) :
   - `META_PIXEL_ID` : le numéro du dataset (texte) ;
   - `META_ACCESS_TOKEN` (secret) : le jeton Meta ;
   - `STRIPE_WEBHOOK_SECRET` (secret) : la clé `whsec_…` ;
   - `META_SITE_DOMAIN` : `lifeandrituals` (dans wrangler.jsonc ; couvre lifeandrituals.com et l'adresse de test workers.dev) (n'envoie que les paiements de ce site) ;
   - `META_TEST_CODE` : facultatif, le code de l'outil « Test events » de Meta, à supprimer après le test.

Tant que ces réglages manquent, le serveur ne fait rien et ne gêne pas les paiements.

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

## Statistiques de lecture
Tableau : `https://www.lifeandrituals.com/stats` (mot de passe = secret Cloudflare `STATS_PASSWORD`, nom d'utilisateur au choix).
Pour chaque page : nombre de visites, clics vers le paiement Stripe, et pour chaque bloc la part des visiteuses qui l'atteignent
et celles qui s'arrêtent là. Filtres par période, appareil et source (facebook, tiktok, instagram…).
Anonyme et sans cookie : pas d'adresse IP, pas d'identifiant durable (un onglet = une visite). Données dans la base D1 « lifeandrituals-stats ».
Pour ne pas compter vos propres visites : ouvrez une fois `https://www.lifeandrituals.com/?nostats` sur chaque appareil (`?stats` pour annuler).

## Test A/B (plusieurs versions d'une page)
1. Dupliquer la page de l'événement (ou demander à Claude), par exemple `venus-7-seas-b.md`.
2. Dans la copie, remplir « Test A/B : autre version de la page » = `venus-7-seas` et « nom de la version » = `B`, puis modifier ce que l'on veut tester.
3. Toutes les pubs pointent vers l'adresse normale `/events/venus-7-seas`. Le site tire au sort A ou B pour chaque visiteuse (même version si elle revient, cookie de 30 jours sans donnée personnelle). La variante n'apparaît ni dans les listes, ni dans Google.
4. Voir une version précise : `/events/venus-7-seas?version=b`.
5. Résultats dans `/stats` : visites, arrivée aux tarifs, clics paiement, achats et montant par version, avec un verdict statistique à partir de 100 visites par version.
6. Fin du test : décocher « Visible sur le site » sur la variante (ou la supprimer), et reporter la version gagnante dans la page principale.

Les achats sont reliés grâce au paramètre `client_reference_id` ajouté automatiquement aux liens Stripe et lu par le webhook Stripe déjà en place.

## Fenêtre de sortie et bouton « Une question ? » (pages d'événement)
- **Fenêtre de sortie** : une seule fois par mois et par visiteuse, seulement après 45 s sur la page et un peu de lecture,
  quand la souris part vers le haut (ordinateur) ou après une remontée rapide (mobile). Jamais après un clic vers le paiement.
  Si la personne part avant les tarifs et que « proposer l'inscription à la liste » est coché : inscription (route `/api/newsletter`, Brevo).
  Sinon : petit sondage « Qu'est-ce qui vous retient ? ». Réponses dans `/stats`.
- **Bouton « Une question ? »** (en bas à droite) : affiché quand le numéro WhatsApp est rempli dans « Réglages du site ».
  Trois choix (tarif, contenu, entretien) qui ouvrent WhatsApp avec un message prérempli. Clics comptés dans `/stats`.

## Offres (menu et page /offres)

- Le menu « Offres » s'ouvre sur un sous-menu automatique : une colonne « À la une », puis une colonne par catégorie avec ses pages.
- Sur chaque offre, dans l'éditeur : **Catégorie**, **Ordre dans la catégorie**, **Nom dans le menu** (vide = titre) et **À la une**.
- La **date de début** est facultative : sans date, l'offre est « continue » (toujours affichée, sans date sur la carte ni dans l'en-tête).
- Les catégories sont listées dans `src/lib/offres.ts` et dans `.pages.yml` (champ Catégorie). Pour en ajouter une, il faut la mettre aux deux endroits.
- L'ancienne adresse /events redirige vers /offres.

## Articles (/articles)

- Dans l'éditeur : section **Articles**. Un article reste invisible tant que **Brouillon** est coché.
- Champs : titre, date, catégorie (texte libre ; même nom = même filtre), image de couverture, résumé, texte (éditeur riche), offre liée (proposée en bas de l'article), auteur (vide = Jana Yana).
- En bas de chaque article : l'offre liée puis 3 articles de la même catégorie (ou les plus récents).
- Les anciennes adresses du blog Wix (/blog, /post/…) redirigent vers /articles.

### Aperçu d'une version B avant le test

- Case **« Test A/B : en test »** décochée : la version B existe à son adresse directe (ex. /events/venus-7-seas-b/?nostats) mais ne reçoit aucun trafic. Cochée : le trafic est partagé 50/50.
- Bloc Tarifs, champ **« Reprendre les tarifs de la page »** : la B reprend automatiquement les tarifs, liens Stripe et notes de la page A. Changer les prix dans A suffit.
- En-tête, case **« Sur mobile : image réduite »** : le texte apparaît dès le premier écran sur téléphone.
