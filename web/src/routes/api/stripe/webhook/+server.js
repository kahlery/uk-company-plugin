import { error, json } from '@sveltejs/kit';
import { alreadyHandled, applySubscription, markHandled, stripe } from '#lib/server/stripe.js';

/** @type {import('./$types').RequestHandler} */
export async function POST({ request }) {
	const secret = process.env.STRIPE_WEBHOOK_SECRET;
	if (!secret || !process.env.STRIPE_SECRET_KEY) error(503, 'webhook not configured');
	const body = await request.text();
	let event;
	try {
		event = stripe().webhooks.constructEvent(body, request.headers.get('stripe-signature') ?? '', secret);
	} catch {
		error(400, 'bad signature');
	}
	// One line per event: type and id only, never the payload.
	if (alreadyHandled(event.id)) {
		console.log(`stripe webhook ${event.type} ${event.id} duplicate`);
		return json({ received: true, duplicate: true });
	}
	switch (event.type) {
		case 'checkout.session.completed': {
			const s = event.data.object;
			if (s.mode === 'subscription' && typeof s.subscription === 'string') {
				applySubscription(await stripe().subscriptions.retrieve(s.subscription));
			}
			break;
		}
		case 'customer.subscription.created':
		case 'customer.subscription.updated':
		case 'customer.subscription.deleted':
			// Re-read so that out-of-order deliveries cannot leave an old state behind.
			applySubscription(await stripe().subscriptions.retrieve(event.data.object.id));
			break;
	}
	markHandled(event.id);
	console.log(`stripe webhook ${event.type} ${event.id}`);
	return json({ received: true });
}
