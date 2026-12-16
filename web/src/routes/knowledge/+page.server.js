import { redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { listCompanies, search } from '#lib/server/storage.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	if (!locals.user) redirect(303, '/sign-in?next=/knowledge');
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	return {
		cloud: planById(locals.user.plan).cloud,
		companies: listCompanies(locals.user.id),
		q,
		results: q.length >= 2 ? search(locals.user.id, q) : null
	};
}
