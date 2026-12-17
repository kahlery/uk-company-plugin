// Dates and sizes shown on the site. Times are UK time, so the server and the browser print the same text.
const TZ = 'Europe/London';

/** 16 Dec 2026 @param {number | null | undefined} t seconds */
export const dateShort = (t) => (t ? new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }) : '–');
/** 16 December 2026 @param {number | null | undefined} t seconds */
export const dateLong = (t) => (t ? new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ }) : 'Never');
/** 16 Dec 2026, 20:15 @param {number | null | undefined} t seconds */
export const dateTime = (t) =>
	t ? new Date(t * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TZ }) : '–';
/** A YYYY-MM-DD day as "22 Dec 2026" @param {string} d */
export const day = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** Parts for a date badge: { d: '22', m: 'Dec' } @param {string} d YYYY-MM-DD */
export const dayParts = (d) => {
	const x = new Date(d + 'T12:00:00Z');
	return { d: String(x.getUTCDate()), m: x.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }) };
};
/** "Today", "Tomorrow", "In 6 days", "3 days ago" @param {number} n days left */
export const daysLeft = (n) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n > 1 ? `In ${n} days` : n === -1 ? '1 day ago' : `${-n} days ago`);

/** Icon for a knowledge file by its extension. @param {string} path */
export function fileIcon(path) {
	const ext = path.split('.').pop()?.toLowerCase();
	return ext === 'md' ? 'article' : ext === 'csv' ? 'table_chart' : ext === 'json' ? 'data_object' : ext === 'ics' ? 'event' : 'description';
}

/** "1 file", "3 files" @param {number} n @param {string} one @param {string} [many] */
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/** An accounting reference date "MM-DD" as "31 March". @param {string | null | undefined} mmdd */
export function ardText(mmdd) {
	const m = /^(\d{2})-(\d{2})$/.exec(mmdd ?? '');
	if (!m) return mmdd ?? '–';
	return new Date(Date.UTC(2001, Number(m[1]) - 1, Number(m[2]), 12)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** How urgent a deadline is: overdue (red), soon (amber, 14 days or less) or later (slate). @param {number} n days left */
export const urgency = (n) => (n < 0 ? 'overdue' : n <= 14 ? 'soon' : 'later');
/** Chip tone for a deadline. @param {number} n days left */
export const urgencyTone = (n) => (n < 0 ? 'error' : n <= 14 ? 'warning' : 'info');
