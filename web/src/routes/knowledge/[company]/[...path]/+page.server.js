import { error, redirect } from '@sveltejs/kit';
import { getFile, validCompany, validPath } from '#lib/server/storage.js';
import { fileView } from '#lib/viewer.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, params }) {
	if (!locals.user || !locals.workspace) redirect(303, `/sign-in?next=/knowledge/${params.company}/${params.path}`);
	if (!validCompany(params.company) || !validPath(params.path)) error(404, 'Not found');
	const f = getFile(locals.workspace.id, params.company, params.path);
	if (!f) error(404, 'Not found');
	const view = fileView(params.path, f.content.toString('utf8'));
	return { company: params.company, path: params.path, version: f.version, updated_at: Number(f.updated_at), size: f.size, view };
}
