import { getCollection } from 'astro:content';
import { parDate } from './dates';
import data from '../data/categories.json';

// Catégories du menu « Offres », dans l'ordre d'affichage, éditables dans Pages CMS (« Catégories d'offres »).
// Pour en ajouter une : l'ajouter dans Pages CMS ET dans .pages.yml (champ « Catégorie » des offres).
export type Categorie = { nom: string; accroche?: string; intro?: string };
export const CATEGORIES: Categorie[] = data.categories.filter((c: Categorie) => c.nom);

export const lienOffre = (e: { id: string }) => `/events/${e.id}`;
export const nomOffre = (e: { data: any }) => e.data.menu_label || [e.data.title, e.data.title_line2].filter(Boolean).join(' ');

// Adresse d'une catégorie (ex. « Retraites collectives » → retraites-collectives).
export const ancre = (nom: string) =>
  nom.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const lienCategorie = (nom: string) => `/offres/${ancre(nom)}`;

// Offres publiées et cochées « Active » (hors versions B des tests A/B).
// Les autres pages restent en ligne à leur adresse, mais ne sont plus listées.
export async function offresActives() {
  return getCollection('events', (e) => e.data.published && !!e.data.actif && !e.data.variant_of);
}

const parOrdre = (a: any, b: any) =>
  (a.data.ordre ?? 999) - (b.data.ordre ?? 999) || parDate(a, b) || nomOffre(a).localeCompare(nomOffre(b), 'fr');

// Toutes les catégories, chacune avec ses offres actives (éventuellement aucune).
export async function offresParCategorie() {
  const offres = await offresActives();
  return CATEGORIES.map((c) => ({
    ...c,
    slug: ancre(c.nom),
    offres: offres.filter((e) => e.data.categorie === c.nom).sort(parOrdre),
  }));
}

export async function offresALaUne() {
  return (await offresActives()).filter((e) => e.data.a_la_une).sort((a, b) => parDate(a, b) || parOrdre(a, b));
}
