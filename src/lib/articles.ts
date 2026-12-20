import { getCollection } from 'astro:content';

// Articles publiés (non brouillons), du plus récent au plus ancien.
export async function articlesPublies() {
  return (await getCollection('articles', (a) => !a.data.brouillon)).sort((a, b) => +b.data.date - +a.data.date);
}

// Catégorie normalisée (pour regrouper « rituels » et « Rituels »).
export const cleCategorie = (c?: string | null) =>
  String(c ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// Temps de lecture estimé (230 mots par minute).
export const tempsLecture = (html?: string) => {
  const mots = String(html ?? '').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(mots / 230));
};

// Offre liée : l'éditeur enregistre le chemin du fichier (src/content/events/xxx.md) → xxx
export const slugOffre = (v?: string | null) => (v ? String(v).split('/').pop()!.replace(/\.md$/, '') : '');

// Article choisi dans un bloc « Article à l'honneur » : l'éditeur enregistre le chemin du fichier → nom du fichier
export const slugArticle = slugOffre;
