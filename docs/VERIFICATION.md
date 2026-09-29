# Verification record

Checked on Windows with Node.js 24.20.0 on September 27, 2026.

## Automated checks

- `npm run lint`: no errors or warnings.
- `npm test`: 27 passing tests, using isolated temporary databases.
- `npm run build`: successful production build.
- `npm audit`: zero known vulnerabilities after dependency updates.
- `git diff --check`: no whitespace errors.

Tests cover server authorization, cross-origin rejection, one-time local setup, account/session handling, exact money values, atomic order creation and payment rollback, concurrent numbering, safe request replay, stale cashier totals, unavailable products, immutable receipt prices, cancelled orders, local image validation, traversal protection, backups/restoration, restart persistence, admin recovery, menu import validation, and saved-cart/receipt validation.

## Browser checks

Used a separate database under `.test-data/browser`; none of these records are restaurant data.

- Viewed initial setup and empty-installation guidance.
- Browsed and searched the menu; unavailable dishes could not be added.
- Added products, reloaded, and verified the cart was retained.
- Submitted a take-out order with notes and received a server order number.
- Signed in, opened the cashier, recorded a test ₱200 cash payment against a ₱160.50 order, and verified ₱39.50 change in the paid receipt.
- Completed the paid order and confirmed preparation/item controls became disabled.
- Stopped the test server before checkout. The browser showed a connection error, retained the pending request, and locked changes. Restarted the server and retried successfully.
- Checked desktop (1366 × 900) and mobile (390 × 844) layouts, including the mobile checkout bar and absence of horizontal overflow.
- Verified the development proxy supports first setup and authenticated requests using an isolated development database.

## Deployment checks still needed at the restaurant

An actual second device on your Wi-Fi/Ethernet network and a physical receipt printer were not available for testing. Verify the private firewall rule, network reachability, printer driver, paper size, and a small test transaction before service. No real payments were taken. No cloud database contents were imported or deleted.
