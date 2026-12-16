import { fail, redirect } from '@sveltejs/kit';
import { planById, seatsLabel } from '#lib/plans.js';
import { usage } from '#lib/server/storage.js';
import {
	WS_COOKIE, WorkspaceError, createInvite, deleteWorkspaceData, label, leave, members, membership, pendingInvites,
	personalWorkspace, removeMember, revokeInvite, seats, workspacesOf
} from '#lib/server/workspace.js';

/** @param {URL} url */
const origin = (url) => (process.env.ORIGIN || url.origin).replace(/\/$/, '');

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	if (!locals.user || !locals.workspace) redirect(303, '/sign-in?next=/workspace');
	const ws = locals.workspace;
	const { stripePriceEnv, ...plan } = planById(ws.plan);
	const owner = ws.role === 'owner';
	return {
		ws: { id: ws.id, name: label(ws), owner_email: ws.owner_email, role: ws.role, personal: ws.personal },
		plan,
		seatsText: seatsLabel(planById(ws.plan)),
		seats: seats(ws),
		members: members(ws.id).map((m) => ({ ...m, you: m.id === locals.user.id })),
		// Invite links are only shown to the owner.
		invites: owner ? pendingInvites(ws.id).map((i) => ({ ...i, link: `${origin(url)}/invite/${i.token}`, token: undefined })) : [],
		files: usage(ws.id).files,
		all: workspacesOf(locals.user.id).map((w) => ({ id: w.id, name: label(w), role: w.role, plan: planById(w.plan).name, current: w.id === ws.id }))
	};
}

/** Run an owner/member action and turn a WorkspaceError into a form error. @param {() => object} fn */
function guarded(fn) {
	try {
		return fn();
	} catch (e) {
		if (e instanceof WorkspaceError) return fail(e.status, { error: e.message });
		throw e;
	}
}

/** @param {App.Locals} locals */
function need(locals) {
	if (!locals.user || !locals.workspace) redirect(303, '/sign-in?next=/workspace');
	return { user: locals.user, ws: locals.workspace };
}

/** @type {import('./$types').Actions} */
export const actions = {
	switch: async ({ request, locals, cookies, url }) => {
		const { user } = need(locals);
		const f = await request.formData();
		const ws = membership(user.id, Number(f.get('id'))) ?? personalWorkspace(user.id);
		cookies.set(WS_COOKIE, String(ws.id), { path: '/', httpOnly: true, sameSite: 'lax', secure: url.protocol === 'https:', maxAge: 400 * 86400 });
		const back = String(f.get('back') ?? '');
		// Knowledge pages name companies of the old workspace: go back to the list instead.
		redirect(303, /^\/(workspace|account|knowledge|local|pricing)?$/.test(back) ? back || '/' : back.startsWith('/knowledge') ? '/knowledge' : '/workspace');
	},
	invite: async ({ request, locals }) => {
		const { user, ws } = need(locals);
		const note = String((await request.formData()).get('note') ?? '');
		return guarded(() => {
			createInvite(ws, user.id, note);
			return { invited: true };
		});
	},
	revoke: async ({ request, locals }) => {
		const { ws } = need(locals);
		const id = Number((await request.formData()).get('id'));
		return guarded(() => ({ revoked: revokeInvite(ws, id) }));
	},
	remove: async ({ request, locals }) => {
		const { ws } = need(locals);
		const id = Number((await request.formData()).get('id'));
		return guarded(() => ({ removed: removeMember(ws, id) }));
	},
	leave: async ({ locals, cookies }) => {
		const { user, ws } = need(locals);
		const r = guarded(() => ({ left: leave(ws, user.id) }));
		if ('left' in r) {
			cookies.delete(WS_COOKIE, { path: '/' });
			redirect(303, '/workspace?left=1');
		}
		return r;
	},
	deleteData: async ({ request, locals }) => {
		const { ws } = need(locals);
		if ((await request.formData()).get('confirm') !== 'yes') return fail(400, { error: 'Tick the box to confirm that every cloud file of this workspace is deleted.' });
		return guarded(() => ({ deleted: deleteWorkspaceData(ws) }));
	}
};
