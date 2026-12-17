import { json } from '@sveltejs/kit';
import { apiAuth, apiError } from '#lib/server/api.js';
import { planById } from '#lib/plans.js';
import { driveStatus, folderExists, listFolder, parseLocation, recentFiles, searchDrive, topFolders } from '#lib/server/drive.js';

/** The Drive of the workspace: its usage and top folders, or with ?path=<company>/<folder> that folder's contents,
 * or with ?q= the documents whose name contains the text.
 * @type {import('./$types').RequestHandler} */
export function GET({ request, url }) {
	const { ws, res } = apiAuth(request);
	if (res) return res;
	const plan = planById(ws.plan);
	const head = { plan: { id: plan.id, name: plan.name, drive_bytes: plan.driveBytes }, usage: driveStatus(ws) };
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
	if (q) return json({ ...head, results: searchDrive(ws.id, q) });
	const raw = url.searchParams.get('path');
	if (!raw) return json({ ...head, path: '', folders: topFolders(ws.id).map((t) => ({ name: t.company, path: t.company, files: t.files, bytes: t.bytes, updated_at: t.updated_at })), files: [], recent: recentFiles(ws.id, 10) });
	const loc = parseLocation(raw);
	if (!loc || !folderExists(ws.id, loc.company, loc.folder)) return apiError(404, 'not_found', 'No such folder in this workspace’s Drive.');
	const { folders, files } = listFolder(ws.id, loc.company, loc.folder);
	const path = [loc.company, loc.folder].filter(Boolean).join('/');
	return json({ ...head, path, folders: folders.map((f) => ({ ...f, path: `${loc.company}/${f.path}` })), files });
}
