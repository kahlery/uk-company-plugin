// The three plans: the single source of truth for limits, including seats (people in a workspace, counting the
// owner). Change the limits and price labels here; the amount actually charged comes from the
// Stripe price ID in the environment variable named by `stripePriceEnv`.

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** The largest single document UK Company Drive accepts, on every plan. */
export const DRIVE_MAX_FILE_BYTES = 100 * MB;

/** @typedef {{ id: string, name: string, price: string, period: string, summary: string, cloud: boolean,
 *   companies: number, storageBytes: number, driveBytes: number, seats: number, stripePriceEnv: string | null, features: string[] }} Plan */

/** @type {Plan[]} */
export const PLANS = [
	{
		id: 'free',
		name: 'Free',
		price: '£0',
		period: '',
		summary: 'Use the plugin on your own computer. Knowledge stays in ~/.ukco and is never uploaded.',
		cloud: false,
		companies: 0,
		storageBytes: 0,
		driveBytes: 0,
		seats: 1,
		stripePriceEnv: null,
		features: ['Every plugin skill and calculator', 'Local knowledge only (~/.ukco), readable on this site from your computer', 'Just you (1 person)']
	},
	{
		id: 'starter',
		name: 'Starter',
		price: '£5',
		period: 'a month',
		summary: 'One company’s knowledge in the cloud, shared by every Claude session you sign in.',
		cloud: true,
		companies: 1,
		storageBytes: 25 * MB,
		driveBytes: 1 * GB,
		seats: 3,
		stripePriceEnv: 'STRIPE_PRICE_STARTER',
		features: ['1 company', '25 MB of cloud knowledge', 'UK Company Drive: 1 GB for documents', 'Up to 3 people in your workspace', 'Sync from any computer or Claude cloud session', 'Browse knowledge on the website']
	},
	{
		id: 'pro',
		name: 'Pro',
		price: '£15',
		period: 'a month',
		summary: 'Several companies in one shared brain, for directors and accountants with more than one company.',
		cloud: true,
		companies: 10,
		storageBytes: 500 * MB,
		driveBytes: 10 * GB,
		seats: 10,
		stripePriceEnv: 'STRIPE_PRICE_PRO',
		features: ['Up to 10 companies', '500 MB of cloud knowledge', 'UK Company Drive: 10 GB for documents', 'Up to 10 people in your workspace', 'Sync from any computer or Claude cloud session', 'Browse and search knowledge on the website']
	}
];

/** Drive storage in words: "Not included" or "1 GB". @param {Plan} plan */
export const driveLabel = (plan) => (plan.driveBytes > 0 ? formatBytes(plan.driveBytes) : 'Not included');

/** @param {string | null | undefined} id */
export function planById(id) {
	return PLANS.find((p) => p.id === id) ?? PLANS[0];
}

/** The plan a user actually has: an administrator's complimentary plan (`plan_override`) wins over the plan paid for
 * with Stripe (`plan`, which only webhooks change). @param {string | null | undefined} override @param {string | null | undefined} paid */
export function effectivePlanId(override, paid) {
	return override && PLANS.some((p) => p.id === override) ? override : planById(paid).id;
}

/** "Just you" or "Up to N people". @param {Plan} plan */
export const seatsLabel = (plan) => (plan.seats <= 1 ? 'Just you' : `Up to ${plan.seats} people`);

/** @param {number} bytes */
export function formatBytes(bytes) {
	if (bytes < 1024) return `${bytes} bytes`;
	if (bytes < MB) return `${(bytes / 1024).toFixed(1)} KB`;
	if (bytes < GB) {
		const mb = bytes / MB;
		return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
	}
	const gb = bytes / GB;
	return `${Number.isInteger(gb) ? gb : gb.toFixed(2).replace(/0$/, '')} GB`;
}
