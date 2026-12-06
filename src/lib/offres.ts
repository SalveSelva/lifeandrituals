import { getCollection } from 'astro:content';
import { parDate } from './dates';

// Catégories du menu « Offres », dans l'ordre d'affichage.
// Pour en ajouter une : l'ajouter ici ET dans .pages.yml (champ « Catégorie » des offres).
export const CATEGORIES = [
  'Transmissions',
  'Immersions privées',
  'Retraites collectives',
  'Cérémonies (privées et collectives)',
  'Accompagnements',
];
export const AUTRES = 'Autres offres';

export const lienOffre = (e: { id: string }) => `/events/${e.id}`;
export const nomOffre = (e: { data: any }) => e.data.menu_label || [e.data.title, e.data.title_line2].filter(Boolean).join(' ');

// Offres visibles (publiées, hors versions B des tests A/B).
export async function offresVisibles() {
  return getCollection('events', (e) => e.data.published && !e.data.variant_of);
}

const parOrdre = (a: any, b: any) =>
  (a.data.ordre ?? 999) - (b.data.ordre ?? 999) || parDate(a, b) || nomOffre(a).localeCompare(nomOffre(b), 'fr');

// [{ nom, offres }] : seulement les catégories qui ont au moins une offre.
export async function offresParCategorie() {
  const offres = await offresVisibles();
  const noms = [...CATEGORIES, AUTRES];
  return noms
    .map((nom) => ({
      nom,
      offres: offres
        .filter((e) => (CATEGORIES.includes(e.data.categorie ?? '') ? e.data.categorie : AUTRES) === nom)
        .sort(parOrdre),
    }))
    .filter((c) => c.offres.length > 0);
}

export async function offresALaUne() {
  return (await offresVisibles()).filter((e) => e.data.a_la_une).sort((a, b) => parDate(a, b) || parOrdre(a, b));
}

// Ancre d'une catégorie sur la page Offres (ex. /offres#retraites-collectives).
export const ancre = (nom: string) =>
  nom.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
