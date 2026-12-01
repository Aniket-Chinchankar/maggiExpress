# Maggi Express — implementation and launch checklist

## Implemented
- Live database-backed menu, initially Chicken Maggi at ₹150, quantity selection, signed-in persistent cart, checkout validation and COD order placement.
- Email/password registration with name, phone and hostel/room details, email confirmation, sign-in, password-reset page, profile editing and sign-out/cache cleanup.
- Customer order history, progress and status history with 20-second refresh.
- Separate administrator sign-in and protected dashboard, orders, products, customers, payments and settings pages.
- Order status transitions, customer calling, delivered-COD cash collection, product availability/price/description/photo editing, new products and ordering pause/resume.
- Date-filtered aggregate reports, collected-only revenue, payment transaction references and CSV export.
- Mobile bottom navigation, 320–430px phone layout, desktop layout, real generated food photograph and manifest-only home-screen installation; no offline ordering or service worker.

## Database tables
`profiles`, `user_roles`, `products`, `business_settings`, `cart_items`, `orders`, `order_items`, `payments`, `order_status_history`.

All tables have explicit grants and RLS. Customers see their own private records; only admins manage business records. Roles are deliberately separate from profiles to prevent self-promotion. Product photographs use a private storage bucket with signed read links and admin-only write policies.

## Secure operations
- Database RPCs: `has_role`, `provision_admin`, `update_cart`, `place_order`, `admin_order_action`, `verify_payment`, `record_failed_payment`, `admin_report`.
- Server functions: public catalog/payment availability; authenticated account/cart/order reads and mutations, owner provisioning, administrator actions/reports/customers/payment records, payment-session creation and verification.
- `place_order` snapshots database prices inside a transaction and uses a per-customer lock plus request UUID for retry deduplication. Customers cannot change totals/status/payment flags.
- `verify_payment` and failed-payment recording are service-role-only and check exact order, INR and amount. Row locking and unique provider references prevent duplicate successful payment processing.
- `/api/public/cashfree-webhook` validates the raw-body timestamp+HMAC signature before any privileged work, then reconciles directly against the Cashfree API. Redirects never mark orders paid.

## Authentication configuration
Email/password is enabled; email confirmation remains on. No SMS OTP or social providers are added. No administrator password is hardcoded.

First owner setup: register `a1n0i4ket@gmail.com`, confirm the email, then sign in at `/admin/login`. The database verifies both that email and its confirmed ownership before granting the admin role. Other registrants cannot provision an administrator.

## Cashfree status: awaiting credentials, not live
The server integration and webhook endpoint are implemented. Online payment selection is disabled until configured. The secure credentials form was declined; no Cashfree credentials are saved and no live/test transaction has been run.

Add in Project Settings → Secrets:
- `CASHFREE_CLIENT_ID`: sandbox app ID.
- `CASHFREE_CLIENT_SECRET`: sandbox PG secret key.
- `CASHFREE_WEBHOOK_SECRET`: the PG signing key (Cashfree currently signs payment webhooks with the PG client secret; set the same value).

The default mode is sandbox. Use `CASHFREE_ENV=production` only after merchant onboarding and successful sandbox verification. Cashfree fees and onboarding are external-provider responsibilities; no paid services were purchased.

After publishing, whitelist the published domain in Cashfree and configure the published `/api/public/cashfree-webhook` URL for payment success/failure webhooks. Configure Cashfree’s supported checkout methods (UPI and QR where supported). The payment return points to `/orders` for authenticated server verification. The hosted checkout handles device-specific method availability.

## Verification
- Automated price tests: ₹150 / ₹300 / ₹450 with no extra charges.
- Automated revenue tests exclude pending payments and uncollected COD.
- Automated verification tests cover exact ID, exact amount, INR, success, failure, pending, COD rejection and raw-body signature validity/tampering.
- Routing tests check the homepage and every customer/admin route’s protected parent.
- Browser: real database product visible at `/`, quantity controls, sign-in redirect from add-to-cart, all private routes redirect when signed out, registration shows six fields, images load, no horizontal overflow at 320/390/430px and no observed runtime errors.
- Latest app build checked successfully.

## Not verified / remaining launch steps
The temporary signed-in test account was declined and the owner has no account yet. Registration email delivery, password recovery, signed-in cart persistence, COD creation/readback, administrator updates, CSV export, RLS under real user sessions, and duplicate payment processing under real concurrent calls have NOT been exercised end-to-end. They must not be treated as tested production flows.

Cashfree sandbox success/failure/pending/duplicate webhook tests need credentials and have NOT been run. Home-screen installation needs verification on a published HTTPS app/device.

1. Register and verify the owner account, then provision through admin sign-in.
2. Run a customer COD order and all administrator fulfilment/cash collection actions.
3. Add Cashfree sandbox credentials, publish and configure Cashfree domain/webhooks.
4. Run complete sandbox verification including duplicate and incorrect-amount events before switching to live.
5. Check auth return/reset URLs for the final published domain and install on target phones.
