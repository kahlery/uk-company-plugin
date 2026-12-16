// What the website can tell about a company from the files the plugin pushed: its profile (profile.json), the open
// actions in knowledge/INDEX.md, and its deadlines from the calendar file `ukco ics` writes (<company>-deadlines.ics).
// Nothing here is worked out by the website itself: if a file is missing, the answer is "not known".
import { getFile, listFiles } from './storage.js';

/** Today in the UK as YYYY-MM-DD. */
export const ukToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

/** @param {string} a @param {string} b YYYY-MM-DD */
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

/** @param {string} s */
const icsUnescape = (s) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');

/** Events in an iCalendar file: date, summary (without the "[Company] " prefix) and category.
 * @param {string} text @param {string} [companyName] */
export function parseIcs(text, companyName) {
	const lines = text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
	/** @type {{ date: string, title: string, category: string }[]} */
	const out = [];
	/** @type {Record<string, string> | null} */
	let ev = null;
	for (const line of lines) {
		if (line === 'BEGIN:VEVENT') ev = {};
		else if (line === 'END:VEVENT' && ev) {
			const m = /^(\d{4})(\d{2})(\d{2})/.exec(ev.DTSTART ?? '');
			if (m && ev.SUMMARY) {
				let title = icsUnescape(ev.SUMMARY);
				if (companyName && title.startsWith(`[${companyName}] `)) title = title.slice(companyName.length + 3);
				else title = title.replace(/^\[[^\]]{1,120}\]\s+/, '');
				out.push({ date: `${m[1]}-${m[2]}-${m[3]}`, title, category: icsUnescape(ev.CATEGORIES ?? '') });
			}
			ev = null;
		} else if (ev) {
			const i = line.indexOf(':');
			if (i > 0) ev[line.slice(0, i).split(';')[0].toUpperCase()] = line.slice(i + 1);
		}
	}
	return out.sort((a, b) => a.date.localeCompare(b.date));
}

const AUTHORITY = /** @type {Record<string, string>} */ ({ companies_house: 'Companies House', corporation_tax: 'HMRC', vat: 'HMRC', payroll: 'HMRC', personal_tax: 'HMRC', bookkeeping: 'You' });

/** The open actions listed under "## Open actions" in INDEX.md ("(none)" means none). @param {string} md */
export function openActions(md) {
	const m = /^##\s+Open actions\s*$([\s\S]*?)(?=^#{1,2}\s|(?![\s\S]))/im.exec(md);
	if (!m) return [];
	return m[1]
		.split('\n')
		.map((l) => /^\s*[-*]\s+(.*)$/.exec(l)?.[1]?.trim() ?? '')
		.filter((x) => x && !/^\(none\)$/i.test(x))
		.map((x) => x.replace(/[*_`]/g, ''));
}

/** @param {number} wsId @param {string} company */
export function companyInsights(wsId, company) {
	const files = listFiles(wsId, company);
	/** @type {any} */
	let profile = null;
	const p = getFile(wsId, company, 'profile.json');
	if (p) {
		try {
			profile = JSON.parse(p.content.toString('utf8'));
		} catch {
			/* a broken profile is shown as no profile */
		}
	}
	const name = typeof profile?.name === 'string' ? profile.name : null;
	const today = ukToday();
	const ics = files.find((f) => f.path === `${company}-deadlines.ics`) ?? files.find((f) => !f.path.includes('/') && f.path.endsWith('.ics'));
	/** @type {{ date: string, title: string, authority: string, days_left: number }[] | null} */
	let deadlines = null;
	if (ics) {
		const f = getFile(wsId, company, ics.path);
		deadlines = f
			? parseIcs(f.content.toString('utf8'), name ?? undefined)
					.filter((e) => e.date >= today)
					.slice(0, 8)
					.map((e) => ({ date: e.date, title: e.title, authority: AUTHORITY[e.category] ?? '', days_left: daysBetween(today, e.date) }))
			: null;
	}
	const index = getFile(wsId, company, 'knowledge/INDEX.md');
	return {
		company,
		name: name ?? company,
		number: typeof profile?.number === 'string' ? profile.number : null,
		profile: profile && {
			ard: typeof profile.ard === 'string' ? profile.ard : null,
			incorporation_date: typeof profile.incorporation_date === 'string' ? profile.incorporation_date : null,
			vat_registered: Boolean(profile.vat_registered),
			paye_registered: Boolean(profile.paye_registered)
		},
		files,
		bytes: files.reduce((n, f) => n + f.size, 0),
		updated_at: files.reduce((n, f) => Math.max(n, f.updated_at), 0),
		deadlines,
		deadlinesFile: ics ? { path: ics.path, updated_at: ics.updated_at } : null,
		indexText: index ? index.content.toString('utf8') : null,
		openActions: index ? openActions(index.content.toString('utf8')) : []
	};
}
