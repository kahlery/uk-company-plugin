import { error, redirect } from '@sveltejs/kit';
import { companyInsights } from '#lib/server/insights.js';
import { validCompany } from '#lib/server/storage.js';
import { renderMarkdown } from '#lib/server/markdown.js';

/** The company, its files (for the list on the left) and what the overview shows. @type {import('./$types').LayoutServerLoad} */
export function load({ locals, params, url }) {
	if (!locals.user || !locals.workspace) redirect(303, `/sign-in?next=${encodeURIComponent(url.pathname)}`);
	if (!validCompany(params.company)) error(404, 'Not found');
	const i = companyInsights(locals.workspace.id, params.company);
	if (!i.files.length) error(404, 'Not found');
	return {
		company: params.company,
		name: i.name,
		number: i.number,
		profile: i.profile,
		files: i.files.map((f) => ({ path: f.path, size: f.size, updated_at: f.updated_at })),
		bytes: i.bytes,
		updated_at: i.updated_at,
		deadlines: i.deadlines,
		deadlinesFile: i.deadlinesFile,
		openActions: i.openActions,
		indexHtml: i.indexText ? renderMarkdown(i.indexText) : null
	};
}
