import { json } from '@sveltejs/kit';
import { planById } from '#lib/plans.js';
import { listCompanies, usage } from '#lib/server/storage.js';
import { apiAuth } from '#lib/server/api.js';
import { driveUsage } from '#lib/server/drive.js';
import { label, memberCount } from '#lib/server/workspace.js';

/** @type {import('./$types').RequestHandler} */
export function GET({ request }) {
	const { user, ws, res } = apiAuth(request);
	if (res) return res;
	// `plan` is the plan of the workspace the plugin acts on (its owner's plan); `account_plan` is the user's own.
	const plan = planById(ws.plan);
	const u = usage(ws.id);
	return json({
		email: user.email,
		plan: { id: plan.id, name: plan.name, cloud: plan.cloud, companies: plan.companies, storage_bytes: plan.storageBytes, drive_bytes: plan.driveBytes, seats: plan.seats },
		account_plan: planById(user.plan).id,
		workspace: { id: ws.id, name: label(ws), owner_email: ws.owner_email, role: ws.role, personal: ws.personal, members: memberCount(ws.id) },
		usage: { bytes: u.bytes, files: u.files, companies: u.companies.length },
		drive: driveUsage(ws.id),
		companies: listCompanies(ws.id)
	});
}
