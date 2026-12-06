const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const frDate = (d: Date) => fmt.format(d);

// « Du 28 février 2027 au 26 janvier 2028 », « Les 11 & 12 juillet 2026 » ou « Le 3 mars 2027 »
export function dateRange(start?: Date | null, end?: Date | null) {
  if (!start) return end ? `Jusqu'au ${frDate(end)}` : '';
  if (!end || +end === +start) return `Le ${frDate(start)}`;
  const sameMonth = start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear();
  const nextDay = +end - +start === 86400000;
  if (sameMonth && nextDay) return `Les ${start.getUTCDate()} & ${frDate(end)}`;
  if (sameMonth) return `Du ${start.getUTCDate()} au ${frDate(end)}`;
  return `Du ${frDate(start)} au ${frDate(end)}`;
}

// Une offre sans date (offre continue) est toujours « à venir ».
export const isUpcoming = (e: { date_start?: Date | null; date_end?: Date | null }) => {
  const today = new Date(new Date().toISOString().slice(0, 10));
  const fin = e.date_end ?? e.date_start;
  return !fin || fin >= today;
};

// Tri : offres datées d'abord (de la plus proche à la plus lointaine), puis offres continues.
export const parDate = (a: { data: any }, b: { data: any }) =>
  (a.data.date_start ? +a.data.date_start : Infinity) - (b.data.date_start ? +b.data.date_start : Infinity);
