// How a knowledge file is shown: Markdown rendered (raw HTML escaped), CSV as a table, JSON pretty-printed, anything
// else as plain text. Used for cloud files (server) and for files read from this computer on /local (browser).
import { renderMarkdown } from './markdown.js';

/** Minimal CSV parser (quoted fields, doubled quotes). @param {string} text */
export function parseCsv(text, maxRows = 500) {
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

/** @typedef {{ kind: 'md', html: string } | { kind: 'csv', rows: string[][] } | { kind: 'text', text: string }} FileViewData */

/** @param {string} path @param {string} text @returns {FileViewData} */
export function fileView(path, text) {
	const ext = path.split('.').pop()?.toLowerCase();
	if (ext === 'md') return { kind: 'md', html: renderMarkdown(text) };
	if (ext === 'csv') return { kind: 'csv', rows: parseCsv(text) };
	if (ext === 'json') {
		try { return { kind: 'text', text: JSON.stringify(JSON.parse(text), null, 2) }; } catch { return { kind: 'text', text }; }
	}
	return { kind: 'text', text: text.slice(0, 200000) };
}

/** Files grouped by folder, in order. @template {{ path: string }} F @param {F[]} files @returns {[string, F[]][]} */
export function groupByFolder(files) {
	/** @type {Map<string, F[]>} */
	const m = new Map();
	for (const f of files) {
		const dir = f.path.includes('/') ? f.path.slice(0, f.path.lastIndexOf('/')) : '';
		m.set(dir, [...(m.get(dir) ?? []), f]);
	}
	return [...m.entries()];
}
