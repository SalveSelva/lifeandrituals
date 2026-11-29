# Life And Rituals : pilote du nouveau site

Site en code (Astro), hébergé gratuitement (Cloudflare Pages ou Netlify), modifiable :
- par Laurent, dans l'éditeur visuel **Pages CMS** (app.pagescms.org), connecté avec un compte GitHub ;
- par Claude, directement dans les fichiers.

## Où sont les choses
| Ce que vous voulez changer | Où |
|---|---|
| Dates, titre, bouton d'inscription d'un événement | Pages CMS → Événements → l'événement (ou `src/content/events/*.md`) |
| Textes des sections d'un événement | même fiche, sections plus bas |
| Logo, réseaux sociaux, email, widget Instagram, lien « Se connecter » | Pages CMS → Réglages du site (`src/data/site.json`) |
| Images | Pages CMS → Médias (`public/images/`) |

La ligne « Du … au … » se calcule toute seule à partir des dates. Un événement disparaît de la liste `/events` après sa date de fin. Décocher « Visible sur le site » le masque immédiatement.

## Pour aller en ligne (à faire par Laurent, aucun compte n'a été créé)
1. Créer un compte GitHub (avec info@cosmoswave.be si c'est le compte partagé) et un dépôt pour ce site.
2. Créer un compte Cloudflare Pages ou Netlify, le relier au dépôt (build : `npm run build`, dossier : `dist`).
3. Se connecter sur app.pagescms.org avec GitHub et ouvrir le dépôt.
4. Quand tout est validé : pointer le domaine lifeandrituals.com vers le nouveau site.

## À reprendre avant la mise en ligne
- Images : celles du pilote sont en basse résolution (copiées depuis la page Wix). Remplacer par les originaux.
- Bouton d'inscription : pointe encore vers `/events/venus-rising` comme sur Wix. Mettre le lien Stripe si besoin.
- Email de contact et lien d'espace membre à remplir dans les réglages.
- Widget Instagram : créer un widget Behold (gratuit) et coller son identifiant dans les réglages.

## Commandes
```
npm install
npm run dev     # aperçu local
npm run build   # site final dans dist/
```
