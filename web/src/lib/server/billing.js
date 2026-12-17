import { redirect } from '@sveltejs/kit';
import { customerFor, priceIdFor, stripe, stripeConfigured } from './stripe.js';

/** @param {URL} url */
const origin = (url) => (process.env.ORIGIN || url.origin).replace(/\/$/, '');

/** Start Stripe Checkout for a plan, or send a subscriber to the billing portal to change plan.
 * @param {any} user @param {string} planId @param {URL} url */
export async function checkout(user, planId, url) {
	if (!user) redirect(303, '/sign-in?next=/pricing');
	if (!stripeConfigured()) return { error: 'Payments are not set up yet. Try again later.' };
	const price = priceIdFor(planId);
	if (!price) return { error: 'That plan cannot be bought online yet.' };
	// A paying subscriber changes plan in the portal (`paid_plan`: an administrator's complimentary plan is not a subscription).
	if (user.stripe_subscription_id && (user.paid_plan ?? user.plan) !== 'free') return portal(user, url);
	const customer = await customerFor(user);
	const session = await stripe().checkout.sessions.create({
		mode: 'subscription',
		customer,
		client_reference_id: String(user.id),
		line_items: [{ price, quantity: 1 }],
		allow_promotion_codes: true,
		billing_address_collection: 'auto',
		// Always charge in pounds sterling, not a converted local currency.
		adaptive_pricing: { enabled: false },
		success_url: `${origin(url)}/billing/success?session_id={CHECKOUT_SESSION_ID}`,
		cancel_url: `${origin(url)}/pricing`
	});
	redirect(303, /** @type {string} */ (session.url), { external: ['https://checkout.stripe.com'] });
}

/** @param {any} user @param {URL} url */
export async function portal(user, url) {
	if (!user) redirect(303, '/sign-in?next=/account');
	if (!stripeConfigured() || !user.stripe_customer_id) return { error: 'There is no subscription to manage.' };
	// A Stripe account shared with other products keeps its own default portal; this site names its own.
	const configuration = process.env.STRIPE_PORTAL_CONFIGURATION || undefined;
	const s = await stripe().billingPortal.sessions.create({ customer: user.stripe_customer_id, return_url: `${origin(url)}/account`, configuration });
	redirect(303, s.url, { external: ['https://billing.stripe.com'] });
}
