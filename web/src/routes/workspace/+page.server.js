import { fail, redirect } from '@sveltejs/kit';
import { planById, seatsLabel } from '#lib/plans.js';
import { usage } from '#lib/server/storage.js';
import { driveUsage } from '#lib/server/drive.js';
import {
	INVITE_DAYS, NAME_MAX, WS_COOKIE, WorkspaceError, canManage, createInvite, deleteWorkspaceData, label, leave, members, membership, pendingInvites,
	personalWorkspace, removeMember, renameWorkspace, revokeInvite, seats, setMailList, setRole, workspacesOf
} from '#lib/server/workspace.js';

/** @param {URL} url */
const origin = (url) => (process.env.ORIGIN || url.origin).replace(/\/$/, '');

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	if (!locals.user || !locals.workspace) redirect(303, '/sign-in?next=/workspace');
	const ws = locals.workspace;
	const { stripePriceEnv, ...plan } = planById(ws.plan);
	const manager = canManage(ws);
	return {
		ws: { id: ws.id, name: label(ws), owner_email: ws.owner_email, role: ws.role, personal: ws.personal },
		nameMax: NAME_MAX,
		inviteDays: INVITE_DAYS,
		// ?invite=1 and ?rename=1 open those dialogs (links from the dashboard, and the no-JavaScript fallback).
		open: url.searchParams.has('invite') ? 'invite' : url.searchParams.has('rename') ? 'rename' : null,
		plan,
		seatsText: seatsLabel(planById(ws.plan)),
		seats: seats(ws),
		members: members(ws.id).map((m) => ({ ...m, you: m.id === locals.user.id })),
		// Only the owner and admins see pending invites. Their links are stored hashed, so they are shown once, when created.
		invites: manager ? pendingInvites(ws.id) : [],
		files: usage(ws.id).files + driveUsage(ws.id).files,
		all: workspacesOf(locals.user.id).map((w) => ({ id: w.id, name: label(w), role: w.role, plan: planById(w.plan).name, current: w.id === ws.id, personal: w.personal, owner_email: w.owner_email }))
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
	invite: async ({ request, locals, url }) => {
		const { user, ws } = need(locals);
		const note = String((await request.formData()).get('note') ?? '');
		return guarded(() => {
			const inv = createInvite(ws, user.id, note);
			// The only time the full link exists outside the person's browser: it is not stored.
			return { invited: { link: `${origin(url)}/invite/${inv.token}`, expires_at: inv.expires_at, label: note.trim().slice(0, 120) } };
		});
	},
	revoke: async ({ request, locals }) => {
		const { ws } = need(locals);
		const id = Number((await request.formData()).get('id'));
		return guarded(() => ({ revoked: revokeInvite(ws, id) }));
	},
	role: async ({ request, locals }) => {
		const { ws } = need(locals);
		const f = await request.formData();
		const id = Number(f.get('id'));
		const role = String(f.get('role') ?? '');
		const who = members(ws.id).find((m) => m.id === id)?.email ?? 'The member';
		return guarded(() => ({ roleChanged: setRole(ws, id, role) ? `${who} is now ${role === 'admin' ? 'an admin' : 'a member'}.` : null }));
	},
	mail: async ({ request, locals }) => {
		const { user, ws } = need(locals);
		const f = await request.formData();
		const id = Number(f.get('id'));
		const on = f.get('on') === '1';
		const who = id === user.id ? 'You' : (members(ws.id).find((m) => m.id === id)?.email ?? 'The member');
		return guarded(() => {
			setMailList(ws, user.id, id, on);
			return { mailChanged: `${who} ${on ? (id === user.id ? 'now get' : 'now gets') : id === user.id ? 'no longer get' : 'no longer gets'} the reminder emails.` };
		});
	},
	remove: async ({ request, locals }) => {
		const { ws } = need(locals);
		const id = Number((await request.formData()).get('id'));
		const who = members(ws.id).find((m) => m.id === id)?.email ?? null;
		return guarded(() => ({ removed: removeMember(ws, id) && (who ?? true) }));
	},
	rename: async ({ request, locals }) => {
		const { ws } = need(locals);
		const name = String((await request.formData()).get('name') ?? '');
		return guarded(() => ({ renamed: renameWorkspace(ws, name) }));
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
