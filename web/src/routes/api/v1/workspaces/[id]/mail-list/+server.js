import { json } from '@sveltejs/kit';
import { apiAuth, apiError } from '#lib/server/api.js';
import { label, mailList, membership } from '#lib/server/workspace.js';

/** The workspace's mail list: who gets the plugin's emails (deadline reminders, the weekly update). Any member's plugin
 * may read it; it is changed only on the website. `:id` is a workspace id or `current` (the one in X-Ukco-Workspace,
 * otherwise the personal workspace). @type {import('./$types').RequestHandler} */
export function GET({ request, params }) {
	const { user, ws: current, res } = apiAuth(request);
	if (res) return res;
	const ws = params.id === 'current' ? current : /^\d{1,12}$/.test(params.id) ? membership(user.id, Number(params.id)) : null;
	if (!ws) return apiError(403, 'not_a_member', 'You are not a member of that workspace.');
	return json({ workspace: { id: ws.id, name: label(ws), role: ws.role }, mail_list: mailList(ws.id) });
}
