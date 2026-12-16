import { fail, redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { WS_COOKIE, WorkspaceError, acceptInvite, inviteByToken, membership } from '#lib/server/workspace.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, params }) {
	const inv = inviteByToken(params.token);
	const next = `/invite/${params.token}`;
	return {
		next,
		signedIn: Boolean(locals.user),
		email: locals.user?.email ?? null,
		invite: inv && {
			owner_email: inv.owner_email,
			name: inv.workspace_name,
			plan: planById(inv.plan).name,
			problem: inv.problem,
			already: locals.user ? Boolean(membership(locals.user.id, inv.workspace_id)) : false
		}
	};
}

/** @type {import('./$types').Actions} */
export const actions = {
	default: async ({ locals, params, cookies, url }) => {
		if (!locals.user) redirect(303, `/sign-in?next=/invite/${params.token}`);
		try {
			const wsId = acceptInvite(params.token, locals.user.id);
			cookies.set(WS_COOKIE, String(wsId), { path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 400 * 86400 });
		} catch (e) {
			if (e instanceof WorkspaceError) return fail(e.status, { error: e.message });
			throw e;
		}
		redirect(303, '/workspace');
	}
};
