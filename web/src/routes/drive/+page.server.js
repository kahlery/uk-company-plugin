import { error, fail, redirect } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { companyInsights } from '#lib/server/insights.js';
import {
	DriveError, GENERAL, SUGGESTED, allFolders, createFolder, deleteFile, deleteFolder, driveStatus, folderExists, listFolder,
	moveFile, moveFolder, parseLocation, recentFiles, renameFile, searchDrive, topFolders
} from '#lib/server/drive.js';
import { label } from '#lib/server/workspace.js';

/** Display names for company folders: the company's name from its knowledge, else its slug. @param {number} wsId */
function namer(wsId) {
	/** @type {Map<string, { name: string, number: string | null }>} */
	const cache = new Map();
	return (/** @type {string} */ company) => {
		if (company === GENERAL) return { name: 'General', number: null };
		if (!cache.has(company)) {
			const i = companyInsights(wsId, company);
			cache.set(company, { name: i.name || company, number: i.number ?? null });
		}
		return /** @type {{ name: string, number: string | null }} */ (cache.get(company));
	};
}

/** @type {import('./$types').PageServerLoad} */
export function load({ locals, url }) {
	if (!locals.user || !locals.workspace) redirect(303, '/sign-in?next=' + encodeURIComponent(url.pathname + url.search));
	const ws = locals.workspace;
	const plan = planById(ws.plan);
	const status = driveStatus(ws);
	const name = namer(ws.id);
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	const raw = url.searchParams.get('in');
	const loc = raw ? parseLocation(raw) : null;
	if (raw && (!loc || !folderExists(ws.id, loc.company, loc.folder))) error(404, 'That folder is not in this workspace’s Drive.');

	const base = {
		owner: ws.role === 'owner',
		ownerEmail: ws.owner_email,
		wsName: label(ws),
		plan: { id: plan.id, name: plan.name, driveBytes: plan.driveBytes, companies: plan.companies },
		status,
		q,
		destinations: allFolders(ws.id).map((d) => ({ ...d, label: [name(d.company).name, ...(d.path ? d.path.split('/') : [])].join(' / ') }))
	};
	const withCompany = (/** @type {any} */ f) => ({ ...f, companyName: name(f.company).name });

	if (q.length >= 1) {
		return { ...base, view: 'search', loc: null, crumbs: [], results: searchDrive(ws.id, q).map(withCompany) };
	}
	if (!loc) {
		return {
			...base,
			view: 'root',
			loc: null,
			crumbs: [],
			top: topFolders(ws.id).map((t) => ({ ...t, ...name(t.company) })),
			recent: recentFiles(ws.id, 8).map(withCompany)
		};
	}
	const { folders, files } = listFolder(ws.id, loc.company, loc.folder);
	const parts = loc.folder ? loc.folder.split('/') : [];
	const crumbs = [
		{ label: 'Drive', href: '/drive' },
		{ label: name(loc.company).name, href: `/drive?in=${encodeURIComponent(loc.company)}` },
		...parts.map((p, i) => ({ label: p, href: `/drive?in=${encodeURIComponent([loc.company, ...parts.slice(0, i + 1)].join('/'))}` }))
	];
	const existing = new Set(folders.map((f) => f.name.toLowerCase()));
	return {
		...base,
		view: 'folder',
		loc: { ...loc, ...name(loc.company) },
		crumbs,
		folders,
		files: files.map(withCompany),
		suggested: loc.company !== GENERAL && !loc.folder && status.canUpload ? SUGGESTED.filter((s) => !existing.has(s.toLowerCase())) : []
	};
}

/** @param {App.Locals} locals */
function need(locals) {
	if (!locals.user || !locals.workspace) redirect(303, '/sign-in?next=/drive');
	return { user: locals.user, ws: locals.workspace };
}

/** Where to go after an action: a Drive page the form named, if any. @param {FormData} f */
function backTo(f) {
	const b = String(f.get('back') ?? '');
	return /^\/drive(\?|\/view\/|$)/.test(b) ? b : null;
}

/** Run a Drive change; a DriveError becomes a form error. @param {FormData} f @param {() => object} fn */
function run(f, fn) {
	let r;
	try {
		r = fn();
	} catch (e) {
		if (e instanceof DriveError) return fail(e.status, { error: e.message });
		throw e;
	}
	const back = backTo(f);
	if (back) redirect(303, back);
	return r;
}

/** @param {FormData} f */
const where = (f) => parseLocation(String(f.get('in') ?? ''));

/** @type {import('./$types').Actions} */
export const actions = {
	folder: async ({ request, locals }) => {
		const { ws } = need(locals);
		const f = await request.formData();
		const loc = where(f);
		if (!loc) return fail(400, { error: 'Choose where the folder goes.' });
		const name = String(f.get('name') ?? '');
		return run(f, () => ({ created: createFolder(ws, loc.company, [loc.folder, name.replace(/\//g, '-')].filter(Boolean).join('/')) }));
	},
	suggested: async ({ request, locals }) => {
		const { ws } = need(locals);
		const f = await request.formData();
		const loc = where(f);
		if (!loc || loc.company === GENERAL) return fail(400, { error: 'Suggested folders are for company folders.' });
		const names = f.getAll('name').map(String).filter((n) => SUGGESTED.includes(n));
		return run(f, () => {
			for (const n of names.length ? names : SUGGESTED) createFolder(ws, loc.company, n);
			return { created: names.length === 1 ? names[0] : `${names.length || SUGGESTED.length} folders` };
		});
	},
	rename: async ({ request, locals }) => {
		const { ws } = need(locals);
		const f = await request.formData();
		const id = String(f.get('id') ?? '');
		const name = String(f.get('name') ?? '');
		if (id) return run(f, () => ({ renamed: renameFile(ws, id, name).name }));
		const loc = where(f);
		if (!loc || !loc.folder) return fail(400, { error: 'Choose a folder to rename.' });
		const parent = loc.folder.includes('/') ? loc.folder.slice(0, loc.folder.lastIndexOf('/')) : '';
		return run(f, () => {
			const p = moveFolder(ws, loc.company, loc.folder, loc.company, [parent, name.replace(/\//g, '-')].filter(Boolean).join('/'));
			return { renamed: p.split('/').pop(), location: `${loc.company}/${p}` };
		});
	},
	move: async ({ request, locals }) => {
		const { ws } = need(locals);
		const f = await request.formData();
		const to = parseLocation(String(f.get('to') ?? ''));
		if (!to) return fail(400, { error: 'Choose a folder to move to.' });
		const id = String(f.get('id') ?? '');
		if (id) return run(f, () => ({ moved: moveFile(ws, id, to.company, to.folder).name }));
		const loc = where(f);
		if (!loc || !loc.folder) return fail(400, { error: 'Choose a folder to move.' });
		const last = loc.folder.split('/').pop();
		return run(f, () => {
			const p = moveFolder(ws, loc.company, loc.folder, to.company, [to.folder, last].filter(Boolean).join('/'));
			return { moved: p.split('/').pop(), location: `${to.company}/${p}` };
		});
	},
	delete: async ({ request, locals }) => {
		const { ws } = need(locals);
		const f = await request.formData();
		const id = String(f.get('id') ?? '');
		if (id) return run(f, () => ({ deleted: deleteFile(ws, id).name }));
		const loc = where(f);
		if (!loc || !loc.folder) return fail(400, { error: 'Choose a folder to delete.' });
		return run(f, () => {
			const n = deleteFolder(ws, loc.company, loc.folder);
			return { deleted: `${loc.folder.split('/').pop()}${n ? ` and ${n} document${n === 1 ? '' : 's'}` : ''}` };
		});
	}
};

