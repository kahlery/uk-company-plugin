import { redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { companyInsights } from '#lib/server/insights.js';
import { listCompanies, search } from '#lib/server/storage.js';
import { label } from '#lib/server/workspace.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	if (!locals.user) redirect(303, '/sign-in?next=/knowledge');
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const ws = /** @type {import('#lib/server/workspace.js').Workspace} */ (locals.workspace);
	return {
		cloud: planById(ws.plan).cloud,
		owner: ws.role === 'owner',
		workspaceId: ws.id,
		workspaceName: label(ws),
		companies: listCompanies(ws.id).map((c) => {
			const i = companyInsights(ws.id, c.company);
			return { ...c, name: i.name, number: i.number, next: i.deadlines?.[0] ?? null, openActions: i.openActions.length };
		}),
		q,
		results: q.length >= 2 ? search(ws.id, q) : null
	};
}
