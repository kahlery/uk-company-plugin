import { json } from '@sveltejs/kit';
import { userFromBearer } from './auth.js';

/** JSON error in the shape the plugin expects: { error, message, ... }. */
export function apiError(/** @type {number} */ status, /** @type {string} */ code, message = code, extra = {}) {
	return json({ error: code, message, ...extra }, { status });
}

/** @param {Request} request */
export function requireToken(request) {
	return userFromBearer(request);
}
