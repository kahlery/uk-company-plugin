import { error, redirect } from '@sveltejs/kit';
import { getFile, validCompany, validPath } from '#lib/server/storage.js';
import { renderMarkdown } from '#lib/server/markdown.js';

/** Minimal CSV parser (quoted fields, doubled quotes). @param {string} text */
function parseCsv(text, maxRows = 500) {
	const rows = [];
	let row = [], field = '', q = false;
	for (let i = 0; i < text.length && rows.length < maxRows; i++) {
		const c = text[i];
		if (q) {
			if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
			else if (c === '"') q = false;
			else field += c;
		} else if (c === '"') q = true;
		else if (c === ',') { row.push(field); field = ''; }
		else if (c === '\n' || c === '\r') {
			if (c === '\r' && text[i + 1] === '\n') i++;
			row.push(field); rows.push(row); row = []; field = '';
		} else field += c;
	}
	if (field || row.length) { row.push(field); rows.push(row); }
	return rows;
}

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, params }) {
	if (!locals.user) redirect(303, `/sign-in?next=/knowledge/${params.company}/${params.path}`);
	if (!validCompany(params.company) || !validPath(params.path)) error(404, 'Not found');
	const f = getFile(locals.user.id, params.company, params.path);
	if (!f) error(404, 'Not found');
	const text = f.content.toString('utf8');
	const ext = params.path.split('.').pop()?.toLowerCase();
	/** @type {{ kind: 'md', html: string } | { kind: 'csv', rows: string[][] } | { kind: 'text', text: string }} */
	let view;
	if (ext === 'md') view = { kind: 'md', html: renderMarkdown(text) };
	else if (ext === 'csv') view = { kind: 'csv', rows: parseCsv(text) };
	else if (ext === 'json') {
		try { view = { kind: 'text', text: JSON.stringify(JSON.parse(text), null, 2) }; } catch { view = { kind: 'text', text }; }
	} else view = { kind: 'text', text: text.slice(0, 200000) };
	return { company: params.company, path: params.path, version: f.version, updated_at: Number(f.updated_at), size: f.size, view };
}
