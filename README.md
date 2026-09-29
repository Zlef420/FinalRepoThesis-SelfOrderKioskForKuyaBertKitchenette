# Kuya Bert self-order kiosk

A self-hosted ordering system for a restaurant: customer ordering, cashier payments, order preparation, menu management, staff accounts, and receipts. React serves the screens; a local Node.js server stores the shared data in SQLite. There is no Supabase account, paid service, database subscription, or expiring hosted database requirement.

## Does it work without internet?

**Yes, while the local server is running and devices can reach it.** One computer runs the app and database. Kiosks and cashier devices open it in their browsers over the same router/Wi-Fi or Ethernet network (LAN). That router does not need an internet connection. A single computer can also run everything at `localhost` without a router.

Internet is needed initially to obtain Node.js and install the project dependencies, and later if you choose to download updates. Cash payments work offline. Online wallet and card providers require internet and are not included in this version.

If the server computer is turned off, or a device loses its LAN connection, that device cannot submit orders or record payments. A saved cart is not a submitted order. Keep the server powered on and prevent sleep during operating hours. SQLite runs on the server's local drive; do not put its database file on a shared network drive.

## First setup

1. Install **Node.js 24 LTS** (the app uses its built-in SQLite support).
2. Open a terminal in this project and install the dependencies once:

   ```sh
   npm install
   ```

3. Build and start the restaurant server:

   ```sh
   npm run build
   npm start
   ```

4. On that same computer, open **http://localhost:3001/setup**. Create your administrator using an email address and a password of at least 10 characters. There is no default password. Initial setup is allowed only from the server computer, and cannot be repeated after the first account exists.
5. Sign in and add the real menu, prices, and locally uploaded images. The database starts empty. Create cashier accounts from the administrator screen.
6. Leave the terminal running. On other devices, open **`http://SERVER-IP:3001`**, replacing `SERVER-IP` with the server computer's private IPv4 address. See [LAN operation](docs/OPERATIONS.md) for firewall and network instructions.

The default data directory is `data/`, including `kiosk.sqlite` and `uploads/`. It is excluded from Git. Updating or rebuilding the interface does not require deleting this folder. Never delete it to troubleshoot a connection problem.

On Windows, after installing the dependencies, you can double-click **Start-Kiosk.cmd** for daily use. It builds the website locally and starts the server without downloading anything. Keep its window open; press Ctrl+C to stop.

## Development and checks

```sh
npm run dev
npm run lint
npm test
npm run build
```

Development starts both the API and the Vite interface, restricted to this computer. Open the URL printed by Vite, normally `http://localhost:5173`. Frontend edits reload automatically; restart development after backend changes. Use `npm start` after a build for everyday LAN use. Tests create isolated temporary databases and do not alter restaurant data.

## Backups and migration

- [Operations, backup, and restore](docs/OPERATIONS.md): daily use, what to copy, and how to recover.
- [Move an existing Supabase menu](docs/MIGRATION.md): validate and import a product JSON export with a dry run first.
- [Local API contract](API-CONTRACT.md): routes, roles, and order/payment rules.

Existing Supabase data has **not** been migrated automatically. Preserve your original exports. The included importer handles menu products only; old accounts, order history, payment records, and hosted image files need separate handling described in the migration guide.
