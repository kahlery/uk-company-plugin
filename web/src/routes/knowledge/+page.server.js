import { redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { listCompanies, search } from '#lib/server/storage.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	if (!locals.user) redirect(303, '/sign-in?next=/knowledge');
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const ws = /** @type {import('#lib/server/workspace.js').Workspace} */ (locals.workspace);
	return {
		cloud: planById(ws.plan).cloud,
		owner: ws.role === 'owner',
		workspaceId: ws.id,
		companies: listCompanies(ws.id),
		q,
		results: q.length >= 2 ? search(ws.id, q) : null
	};
}
