import { planById } from '#lib/plans.js';
import { label, workspacesOf } from '#lib/server/workspace.js';

/** @type {import('./$types').LayoutServerLoad} */
export function load({ locals }) {
	const u = locals.user;
	const ws = locals.workspace;
	return {
		user: u ? { email: u.email, plan: u.plan } : null,
		workspace: ws ? { id: ws.id, name: label(ws), role: ws.role, plan: ws.plan, cloud: planById(ws.plan).cloud } : null,
		workspaces: u ? workspacesOf(u.id).map((w) => ({ id: w.id, name: label(w) })) : []
	};
}
