# Local and LAN operation

## Choose the server computer

Use one reliable restaurant computer with Node.js 24, the app, and the database on its local disk. Every kiosk and cashier browser connects to this same server. Running a separate server and database on each device creates separate businesses' data; it does not synchronize them.

For daily operation, run `npm run build` after a code update and `npm start` to start serving the built application. Keep the terminal and computer running. The default address on that computer is `http://localhost:3001`. Enable automatic startup using your operating system's task scheduler only after you have tested a normal launch and a restore. Configure the task's working directory to this project and its command to `npm start`.

The application, database engine, and tools have no required subscription. You still provide the computer, router, power, storage, and any receipt printer. Windows browser printing uses the normal print dialog and installed printer driver; a print button does not guarantee a silent hardware print.

## Connect the cashier and kiosks

1. Connect the server and devices to the same trusted private network. Ethernet is preferable for the server when available.
2. On Windows, run `ipconfig` and find the server's active adapter's IPv4 address, for example `192.168.1.20`.
3. In each client browser, open `http://192.168.1.20:3001` using the actual server address. `localhost` on a phone or another computer refers to that device, not the restaurant server.
4. If Windows asks about firewall access, permit Node.js on the **private** network only. If necessary, configure a private-network inbound rule for TCP port 3001. Do not disable the firewall.
5. Reserve the server's address in the router's DHCP settings so bookmarks continue working after a restart.

Guest Wi-Fi often isolates devices from one another. Use a staff/device network where the kiosk can reach the server. Do not forward port 3001 from the internet. The default LAN deployment uses HTTP; use it on a trusted restaurant network. If untrusted devices share the network, isolate the restaurant devices or arrange a local HTTPS reverse proxy before entering staff credentials there.

`HOST`, `PORT`, and `KIOSK_DATA_DIR` configure the server. For example, in PowerShell:

```powershell
$env:PORT = '3001'
$env:HOST = '0.0.0.0'
$env:KIOSK_DATA_DIR = 'D:\RestaurantData'
npm start
```

Set a custom data directory consistently for every launch and backup. Changing it to an empty folder creates a separate empty database. To restrict the server to one computer, set `HOST` to `127.0.0.1`.

## Ordering and cash handling

Customers choose items and submit an unpaid order. A successful confirmation includes the server's order number. If a submission times out, retry from the same checkout; the request identifier protects that submission against duplicate orders. Do not assume a network error means the order definitely failed: the server may have saved it before the connection dropped.

The cashier records the amount of cash actually received. The server calculates the total and change in integer centavos. The browser cannot set its own prices, authorize a payment, or grant itself an admin role. Payment must be recorded before an order can be marked Done. Paid orders cannot have their purchased items changed. Only an admin can cancel an unpaid order or reactivate a cancelled order; reactivation does not create a payment.

Order numbers are assigned by the server within each business date in **Asia/Manila**. Use the date as well as the number to identify an older order. Keep the server's clock correct.

## Back up every day

Keep backups on another physical device. A copy on the same disk cannot protect against disk failure.

**Full backup, recommended:** stop the server with Ctrl+C, wait for it to exit, then copy the entire `data` folder (or your custom `KIOSK_DATA_DIR`) to a dated backup directory. This includes `kiosk.sqlite`, `uploads`, and any SQLite sidecar files that remain. Start the server again after copying. Do not manually copy just a live SQLite database file while orders are being written.

**Database snapshot while running:** the administrator's backup download produces a consistent SQLite snapshot. It includes orders, payments, accounts, and menu records, but **does not include uploaded image files**. Save a separate copy of `data/uploads` too. A full stopped-server copy is the easiest way to keep both together.

Backups contain business information and password hashes. Keep them private and away from public web folders. Regularly test restoration into a separate data directory before you depend on a backup.

## Restore a full backup

1. Stop the server and confirm no other copy of it is running.
2. Preserve the current data folder under a different name in case you need it later.
3. Copy the backed-up **entire data folder**, including uploads, into the configured data location. Do not merge old database sidecar files with a different snapshot.
4. Start the server, sign in using an account from that backup, and verify the menu and recent order totals.

For a downloaded database snapshot, create a fresh data directory, place the snapshot there as `kiosk.sqlite`, restore its corresponding `uploads` folder, and launch with `KIOSK_DATA_DIR` pointing to that directory. Do not overlay a snapshot onto a running database. Orders created after the backup are not present in the restored copy.

## Troubleshooting

If the administrator password is lost, open a terminal on the server computer, select the same `KIOSK_DATA_DIR` if customized, and run:

```sh
npm run reset:admin -- owner@example.com
```

Use the existing administrator's email. The command prompts twice for a new password with hidden input and revokes that administrator's current sessions. It does not create accounts or reset the menu. Anyone with access to the server's files can access its database, so protect the server computer's Windows account.

- **Page does not open on any device:** check the server is running, its terminal has no errors, and `http://localhost:3001/api/health` works on the server.
- **Works on server, not another device:** check the IP address, port, private firewall rule, Wi-Fi isolation, and whether `HOST` is restricted to loopback.
- **Menu suddenly empty:** check the configured data directory and launch working directory before making any changes. Do not run setup against a new empty database if you meant to use the old one.
- **Orders stop updating:** check the connection indicator, server terminal, and LAN. Refresh after the connection is restored. The app uses periodic local polling; there is no cloud real-time service.
- **Image missing after migration/restore:** database records contain image paths, not the image contents. Restore uploads or upload the image again.
- **Wallet payment needed:** this installation accepts cash. Do not mark a payment paid merely because a wallet QR code was displayed or scanned. A future wallet integration needs a real provider and verified payment confirmation.
