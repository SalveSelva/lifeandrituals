import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const sections = z.array(z.object({ type: z.string() }).passthrough()).default([]);

// Événements : un fichier par événement → /events/<nom-du-fichier>
const events = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
  schema: z.object({
    title: z.string(),
    title_line2: z.string().optional(),
    published: z.boolean().default(true),
    date_start: z.coerce.date(),
    date_end: z.coerce.date().optional().nullable(),
    time: z.string().optional(),
    location: z.string().optional(),
    format: z.string().optional(),
    duration: z.string().optional(),
    card_summary: z.string().optional(),
    card_image: z.string().optional(),
    seo_description: z.string().optional(),
    // Test A/B : cette page est une autre version de la page indiquée (nom de fichier, ex. venus-7-seas).
    variant_of: z.string().optional().nullable(),
    variant_name: z.string().optional().nullable(),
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

export const collections = { events, pages, merci };
