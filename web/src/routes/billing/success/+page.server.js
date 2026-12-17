import { redirect } from '@sveltejs/kit';
import { applySubscription, stripe, stripeConfigured } from '#lib/server/stripe.js';
import { getDb } from '#lib/server/db.js';
import { effectivePlanId, planById } from '#lib/plans.js';

/** Apply the subscription right away so the user does not wait for the webhook. @type {import('./$types').PageServerLoad} */
export async function load({ locals, url }) {
	if (!locals.user) redirect(303, '/sign-in?next=/account');
	const id = url.searchParams.get('session_id');
	if (id && stripeConfigured()) {
		try {
			const s = await stripe().checkout.sessions.retrieve(id, { expand: ['subscription'] });
			if (s.customer === locals.user.stripe_customer_id && s.subscription && typeof s.subscription !== 'string') {
				applySubscription(s.subscription);
			}
		} catch {
			/* the webhook will catch up */
		}
	}
	const user = /** @type {any} */ (getDb().prepare('SELECT plan, plan_override FROM users WHERE id = ?').get(locals.user.id));
	return { plan: planById(effectivePlanId(user.plan_override, user.plan)).name };
}
