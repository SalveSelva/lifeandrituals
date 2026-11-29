import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

// Les événements : un fichier par événement dans src/content/events/.
// Seuls les champs ci-dessous sont obligatoires ; le reste est libre.
const events = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/events' }),
  schema: z
    .object({
      title: z.string(),
      title_line2: z.string().optional(),
      published: z.boolean().default(true),
      date_start: z.coerce.date(),
      date_end: z.coerce.date().optional(),
      format: z.string().optional(),
      duration: z.string().optional(),
      cta_label: z.string().optional(),
      cta_url: z.string().optional(),
      card_summary: z.string().optional(),
      hero_image: z.string().optional(),
    })
    .passthrough(),
});

export const collections = { events };
