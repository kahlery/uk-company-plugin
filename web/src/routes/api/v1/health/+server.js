import { json } from '@sveltejs/kit';
export const GET = () => json({ ok: true, service: 'ukcompany-cloud', api: 1 });
