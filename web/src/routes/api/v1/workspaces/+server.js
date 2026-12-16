import { json } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { apiAuth } from '#lib/server/api.js';
import { label, memberCount, workspacesOf } from '#lib/server/workspace.js';

/** The workspaces the signed-in user belongs to. @type {import('./$types').RequestHandler} */
export function GET({ request }) {
	const { user, ws, res } = apiAuth(request);
	if (res) return res;
	return json({
		current: ws.id,
		workspaces: workspacesOf(user.id).map((w) => {
			const p = planById(w.plan);
			return { id: w.id, name: label(w), owner_email: w.owner_email, role: w.role, personal: w.personal, plan: { id: p.id, name: p.name, cloud: p.cloud }, members: memberCount(w.id), seats: p.seats };
		})
	});
}
