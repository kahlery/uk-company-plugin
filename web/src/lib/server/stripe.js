import Stripe from 'stripe';
import { getDb, now } from './db.js';
import { PLANS } from '#lib/plans.js';

/** @type {Stripe | null} */
let client = null;

export function stripeConfigured() {
	return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function stripe() {
	if (!process.env.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not set');
	client ??= new Stripe(process.env.STRIPE_SECRET_KEY);
	return client;
}

/** @param {string} planId */
export function priceIdFor(planId) {
	const plan = PLANS.find((p) => p.id === planId);
	return plan?.stripePriceEnv ? process.env[plan.stripePriceEnv] || null : null;
}

/** @param {string | null | undefined} priceId */
export function planForPrice(priceId) {
	if (!priceId) return 'free';
	return PLANS.find((p) => p.stripePriceEnv && process.env[p.stripePriceEnv] === priceId)?.id ?? 'free';
}

/** Stripe customer for a user, created on first checkout. @param {any} user */
export async function customerFor(user) {
	if (user.stripe_customer_id) return user.stripe_customer_id;
	const c = await stripe().customers.create({ email: user.email, metadata: { user_id: String(user.id) } });
	getDb().prepare('UPDATE users SET stripe_customer_id = ? WHERE id = ?').run(c.id, user.id);
	return c.id;
}

const ACTIVE = new Set(['active', 'trialing', 'past_due']);

/** Store a subscription's state on its user. @param {Stripe.Subscription} sub */
export function applySubscription(sub) {
	const customer = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
	const item = sub.items?.data?.[0];
	const plan = ACTIVE.has(sub.status) ? planForPrice(item?.price?.id) : 'free';
	const periodEnd = /** @type {any} */ (item)?.current_period_end ?? /** @type {any} */ (sub).current_period_end ?? null;
	// A cancellation in the portal is recorded as cancel_at (newer API versions) or cancel_at_period_end (older ones).
	const cancelAt = sub.status === 'canceled' ? null : (sub.cancel_at ?? (sub.cancel_at_period_end ? periodEnd : null));
	getDb()
		.prepare('UPDATE users SET plan = ?, stripe_subscription_id = ?, subscription_status = ?, current_period_end = ?, cancel_at = ? WHERE stripe_customer_id = ?')
		.run(plan, sub.id, sub.status, periodEnd, cancelAt, customer);
}

/** Stripe retries deliveries: skip events already handled. @param {string} id */
export function alreadyHandled(id) {
	return Boolean(getDb().prepare('SELECT 1 FROM stripe_events WHERE id = ?').get(id));
}

/** Record an event only after it was handled, so a failed one is retried. @param {string} id */
export function markHandled(id) {
	getDb().prepare('INSERT OR IGNORE INTO stripe_events (id, received_at) VALUES (?, ?)').run(id, now());
}
