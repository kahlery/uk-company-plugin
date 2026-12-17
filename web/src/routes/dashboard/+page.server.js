import { redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { getDb } from '#lib/server/db.js';
import { companyInsights } from '#lib/server/insights.js';
import { listCompanies, usage } from '#lib/server/storage.js';
import { driveStatus, recentFiles } from '#lib/server/drive.js';
import { label, seats } from '#lib/server/workspace.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals }) {
	const user = locals.user;
	const ws = locals.workspace;
	if (!user || !ws) redirect(303, '/sign-in?next=/dashboard');
	const { stripePriceEnv, ...plan } = planById(ws.plan);
	const tokens = /** @type {any[]} */ (
		getDb().prepare('SELECT id, name, created_at, last_used_at FROM api_tokens WHERE user_id = ? ORDER BY COALESCE(last_used_at, created_at) DESC').all(user.id)
	).map((t) => ({ id: Number(t.id), name: t.name, created_at: Number(t.created_at), last_used_at: t.last_used_at ? Number(t.last_used_at) : null }));
	const companies = listCompanies(ws.id).map((c) => {
		const i = companyInsights(ws.id, c.company);
		return {
			company: c.company,
			name: i.name,
			number: i.number,
			files: c.files,
			bytes: c.bytes,
			updated_at: c.updated_at,
			next: i.deadlines?.[0] ?? null,
			hasCalendar: Boolean(i.deadlinesFile),
			openActions: i.openActions.length,
			upcoming: (i.deadlines ?? []).slice(0, 4).map((d) => ({ ...d, company: c.company, companyName: i.name }))
		};
	});
	// What needs attention first: the next deadlines across all companies, soonest first.
	const upcoming = companies.flatMap((c) => c.upcoming).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
	return {
		email: user.email,
		ws: { id: ws.id, name: label(ws), owner: ws.role === 'owner', manager: ws.role === 'owner' || ws.role === 'admin', owner_email: ws.owner_email, personal: ws.personal },
		plan,
		seats: seats(ws),
		usage: usage(ws.id),
		drive: driveStatus(ws),
		recentDocs: recentFiles(ws.id, 3).map((f) => ({ id: f.id, name: f.name, kind: f.kind, updated_at: f.updated_at })),
		companies: companies.map(({ upcoming: _, ...c }) => c),
		upcoming,
		tokens
	};
}
