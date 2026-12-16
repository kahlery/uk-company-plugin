import { error, redirect } from '@sveltejs/kit';
import { getFile, listFiles, validCompany } from '#lib/server/storage.js';
import { renderMarkdown } from '#lib/server/markdown.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, params }) {
	if (!locals.user || !locals.workspace) redirect(303, `/sign-in?next=/knowledge/${params.company}`);
	if (!validCompany(params.company)) error(404, 'Not found');
	const files = listFiles(locals.workspace.id, params.company);
	if (!files.length) error(404, 'Not found');
	let profile = null;
	const p = getFile(locals.workspace.id, params.company, 'profile.json');
	if (p) {
		try {
			profile = JSON.parse(p.content.toString('utf8'));
		} catch {
			/* ignore */
		}
	}
	const index = getFile(locals.workspace.id, params.company, 'knowledge/INDEX.md');
	return {
		company: params.company,
		files,
		profile: profile && { name: profile.name, number: profile.number, ard: profile.ard, vat_registered: profile.vat_registered, paye_registered: profile.paye_registered },
		indexHtml: index ? renderMarkdown(index.content.toString('utf8')) : null
	};
}
