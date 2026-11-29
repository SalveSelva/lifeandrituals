const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const frDate = (d: Date) => fmt.format(d);

// « Du 28 février 2027 au 26 janvier 2028 » ou « Le 3 mars 2027 »
export function dateRange(start: Date, end?: Date) {
  if (!end || +end === +start) return `Le ${frDate(start)}`;
  return `Du ${frDate(start)} au ${frDate(end)}`;
}

// Paragraphes séparés par une ligne vide → tableau de paragraphes
export const paras = (s?: string) => (s ?? '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
