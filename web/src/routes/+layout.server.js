import { planById } from '#lib/plans.js';
import { label, workspacesOf } from '#lib/server/workspace.js';

/** @type {import('./$types').LayoutServerLoad} */
export function load({ locals }) {
	const u = locals.user;
	const ws = locals.workspace;
	const all = u ? workspacesOf(u.id) : [];
	return {
		// `admin` only shows the Admin menu item; /admin checks the database again on every request.
		user: u ? { email: u.email, plan: u.plan, admin: u.is_admin === true } : null,
		workspace: ws ? { id: ws.id, name: label(ws), role: ws.role, plan: planById(ws.plan).name, cloud: planById(ws.plan).cloud, personal: ws.personal } : null,
		workspaces: all.map((w) => ({ id: w.id, name: label(w), role: w.role, plan: planById(w.plan).name, personal: w.personal })),
		personalId: all.find((w) => w.personal)?.id ?? null
	};
}
