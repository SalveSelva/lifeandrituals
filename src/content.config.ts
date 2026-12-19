import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const sections = z.array(z.object({ type: z.string() }).passthrough()).default([]);

// Offres (landing pages) : un fichier par offre → /events/<nom-du-fichier>
const events = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
  schema: z.object({
    title: z.string(),
    title_line2: z.string().optional(),
    published: z.boolean().default(true),
    // Active : listée dans le menu Offres et sur la page de sa catégorie. Décochée = page en ligne mais non listée.
    actif: z.boolean().optional().nullable(),
    // Facultative : une offre sans date est une offre continue.
    date_start: z.coerce.date().optional().nullable(),
    date_end: z.coerce.date().optional().nullable(),
    time: z.string().optional(),
    location: z.string().optional(),
    format: z.string().optional(),
    duration: z.string().optional(),
    card_summary: z.string().optional(),
    card_image: z.string().optional(),
    seo_description: z.string().optional(),
    // Test A/B : cette page est une autre version de la page indiquée (nom de fichier, ex. venus-7-seas).
    categorie: z.string().optional().nullable(),
    ordre: z.coerce.number().optional().nullable(),
    ordre_accueil: z.coerce.number().optional().nullable(),
    a_la_une: z.boolean().optional().nullable(),
    menu_label: z.string().optional().nullable(),
    variant_of: z.string().optional().nullable(),
    variant_name: z.string().optional().nullable(),
    // Test A/B : décoché = version visible seulement par son adresse directe (aperçu), sans recevoir de trafic.
    test_actif: z.boolean().optional().nullable(),
    // Guide IA de l'accueil (worker/guide.js) : texte d'aide pour bien orienter, ou offre à ne pas proposer.
    guide_pour_qui: z.string().optional().nullable(),
    guide_masquer: z.boolean().optional().nullable(),
    sections,
  }).passthrough(),
});

// Pages fixes : accueil, jana-yana, contact…
const pages = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/pages' }),
  schema: z.object({ title: z.string(), seo_description: z.string().optional(), sections }).passthrough(),
});

// Pages « Merci » après paiement : cachées, jamais listées.
const merci = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/merci' }),
  schema: z.object({
    event: z.string().optional(),
    title: z.string(),
    details: z.string().optional(),
    message: z.string().optional(),
    image: z.string().optional(),
    tracking_event: z.string().default('purchase'),
    value: z.coerce.number().default(0),
    currency: z.string().default('EUR'),
  }),
});

// Articles (écrits par Jana dans l'éditeur) : un fichier par article → /articles/<nom-du-fichier>
// Le texte de l'article est le contenu du fichier (HTML produit par l'éditeur de texte).
const articles = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/articles' }),
  schema: z.object({
    title: z.string(),
    date: z.coerce.date(),
    brouillon: z.boolean().optional().nullable(),
    auteur: z.string().optional().nullable(),
    categorie: z.string().optional().nullable(),
    couverture: z.string().optional().nullable(),
    resume: z.string().optional().nullable(),
    offre: z.string().optional().nullable(),
    seo_description: z.string().optional().nullable(),
  }).passthrough(),
});

export const collections = { events, pages, merci, articles };
