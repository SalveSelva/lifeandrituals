import { marked } from 'marked';

// Texte saisi dans l'éditeur → HTML. Une ligne vide = nouveau paragraphe,
// **gras**, *italique*, [lien](https://…) fonctionnent.
export const md = (s?: string) => (s ? (marked.parse(s, { breaks: true, async: false }) as string) : '');
export const mdInline = (s?: string) => (s ? (marked.parseInline(s, { breaks: true, async: false }) as string) : '');
