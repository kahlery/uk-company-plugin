import { error, redirect } from '@sveltejs/kit';
import { companyInsights } from '#lib/server/insights.js';
import { GENERAL, allFolders, driveStatus, getDriveFile } from '#lib/server/drive.js';

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, params, url }) {
	if (!locals.user || !locals.workspace) redirect(303, '/sign-in?next=' + encodeURIComponent(url.pathname));
	const ws = locals.workspace;
	const f = getDriveFile(ws.id, params.id);
	if (!f) error(404, 'That document is not in this workspace’s Drive.');
	/** @type {Map<string, string>} */
	const names = new Map();
	const name = (/** @type {string} */ c) => {
		if (c === GENERAL) return 'General';
		if (!names.has(c)) names.set(c, companyInsights(ws.id, c).name || c);
		return /** @type {string} */ (names.get(c));
	};
	const parts = f.folder ? f.folder.split('/') : [];
	const folderHref = (/** @type {number} */ n) => `/drive?in=${encodeURIComponent([f.company, ...parts.slice(0, n)].join('/'))}`;
	return {
		file: { ...f, companyName: name(f.company) },
		owner: ws.role === 'owner',
		ownerEmail: ws.owner_email,
		status: driveStatus(ws),
		folderHref: folderHref(parts.length),
		crumbs: [
			{ label: 'Drive', href: '/drive' },
			{ label: name(f.company), href: folderHref(0) },
			...parts.map((p, i) => ({ label: p, href: folderHref(i + 1) })),
			{ label: f.name }
		],
		destinations: allFolders(ws.id).map((d) => ({ ...d, label: [name(d.company), ...(d.path ? d.path.split('/') : [])].join(' / ') }))
	};
}
