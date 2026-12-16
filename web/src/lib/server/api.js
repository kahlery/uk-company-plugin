import { json } from '@sveltejs/kit';
import { userFromBearer } from './auth.js';
import { membership, personalWorkspace } from './workspace.js';

/** JSON error in the shape the plugin expects: { error, message, ... }. */
export function apiError(/** @type {number} */ status, /** @type {string} */ code, message = code, extra = {}) {
	return json({ error: code, message, ...extra }, { status });
}

/** @param {Request} request */
export function requireToken(request) {
	return userFromBearer(request);
}

export const WS_HEADER = 'x-ukco-workspace';

/** The signed-in plugin and the workspace it acts on: the one named in X-Ukco-Workspace (it must be a member),
 * otherwise the user's personal workspace, which is what plugins before 0.9.0 always use.
 * @param {Request} request
 * @returns {{ user: any, ws: import('./workspace.js').Workspace, res?: undefined } | { res: Response, user?: undefined, ws?: undefined }} */
export function apiAuth(request) {
	const user = userFromBearer(request);
	if (!user) return { res: apiError(401, 'unauthorized', 'Sign in again') };
	const raw = request.headers.get(WS_HEADER);
	if (raw === null || raw === '') return { user, ws: personalWorkspace(user.id) };
	const ws = /^\d{1,12}$/.test(raw) ? membership(user.id, Number(raw)) : null;
	if (!ws) return { res: apiError(403, 'not_a_member', 'You are not a member of that workspace. Run `ukco cloud workspaces` and `ukco cloud use <workspace>`.') };
	return { user, ws };
}
