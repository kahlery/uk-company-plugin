// Applies a made-up Stripe subscription to the database the way the webhook does (applySubscription), so
// e2e-plugin.sh can check that subscription events never clear an administrator's complimentary plan.
//   DATABASE_PATH=... node tests/stripe-subscription.mjs <customer id> <status> [price id]
import { applySubscription } from '../src/lib/server/stripe.js';

const [customer, status, price] = process.argv.slice(2);
applySubscription(/** @type {any} */ ({
	id: 'sub_test_' + customer,
	customer,
	status,
	cancel_at: null,
	cancel_at_period_end: false,
	items: { data: [{ price: { id: price ?? null }, current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }] }
}));
