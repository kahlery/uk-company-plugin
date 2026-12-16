import { json } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { listCompanies, usage } from '#lib/server/storage.js';
import { requireToken, apiError } from '#lib/server/api.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ request }) {
	const user = requireToken(request);
	if (!user) return apiError(401, 'unauthorized', 'Sign in again');
	const plan = planById(user.plan);
	const u = usage(user.id);
	return json({
		email: user.email,
		plan: { id: plan.id, name: plan.name, cloud: plan.cloud, companies: plan.companies, storage_bytes: plan.storageBytes },
		usage: { bytes: u.bytes, files: u.files, companies: u.companies.length },
		companies: listCompanies(user.id)
	});
}
