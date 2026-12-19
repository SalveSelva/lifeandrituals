// Catalogue lu par le guide IA (worker/guide.js) : les offres que le guide a le droit de proposer,
// avec leur texte. Recalculé à chaque mise à jour du site. Ne contient que des informations déjà publiques.
//
// Une offre est proposée par le guide si elle est cochée « Active » (comme pour le menu Offres), pas passée,
// pas cochée « Guide IA : ne pas proposer cette offre », et qui a un résumé (page Offres) ou un texte « Guide IA : pour qui ».
// Les pages encore « En cours de construction » (sans résumé) sont donc ignorées automatiquement.
import type { APIRoute } from 'astro';
import { offresActives, nomOffre, lienOffre } from '../../lib/offres';
import { dateRange, isUpcoming, parDate } from '../../lib/dates';
import bio from '../../data/bio.json';
import guide from '../../data/guide.json';
import site from '../../data/site.json';

// Champs de blocs qui ne sont pas du texte à lire (images, liens, réglages d'affichage…).
const IGNORER = /^(type|hidden|bloc_nom|image|images|src|url|lien|link|href|video|youtube|format_video|anchor|background|decor_.*|style|align|show_dates|tarifs_de|icone|logo|stripe.*|buy_url|id|card_image|.*_size|.*taille.*|.*signature.*|mobile_compact)$/i;

const propre = (s: string) =>
  s.replace(/<[^>]+>/g, ' ').replace(/[*_#>`]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

function textes(v: unknown, out: string[]) {
  if (typeof v === 'string') {
    const t = propre(v);
    if (t && !/^(https?:|\/|mailto:)/.test(t)) out.push(t);
  } else if (Array.isArray(v)) v.forEach((x) => textes(x, out));
  else if (v && typeof v === 'object') {
    if ((v as any).hidden) return;
    for (const [k, x] of Object.entries(v)) if (!IGNORER.test(k)) textes(x, out);
  }
}

export const GET: APIRoute = async () => {
  const offres = (await offresActives())
    .filter((e) => isUpcoming(e.data) && !e.data.guide_masquer && (e.data.card_summary || e.data.guide_pour_qui))
    .sort(parDate)
    .map((e) => {
      const d = e.data as any;
      const morceaux: string[] = [];
      textes(d.sections, morceaux);
      return {
        slug: e.id,
        titre: nomOffre(e),
        url: lienOffre(e),
        categorie: d.categorie ?? '',
        quand: dateRange(d.date_start, d.date_end) || 'Offre continue (sans date fixe)',
        lieu: d.location ?? '',
        format: d.format ?? '',
        duree: d.duration ?? '',
        resume: propre(d.card_summary ?? ''),
        pour_qui: propre(d.guide_pour_qui ?? ''),
        image: d.card_image ?? '',
        texte: [...new Set(morceaux)].join(' · ').slice(0, 6000),
      };
    });

  return new Response(
    JSON.stringify({
      actif: guide.actif !== false,
      consignes: guide.consignes ?? '',
      limite_jour: Number(guide.limite_jour) || 300,
      guide_nom: bio.name ?? 'Jana Yana',
      guide_bio: propre(bio.short ?? ''),
      contact: { formulaire: '/contact', whatsapp: site.whatsapp ? true : false },
      offres,
    }),
    { headers: { 'content-type': 'application/json; charset=utf-8' } },
  );
};
