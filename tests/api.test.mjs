import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { businessDate, createApp } from "../server/app.js";
import { isLocalSetupRequest } from "../server/security.js";
import { resetAdminPassword } from "../server/reset-password.js";
import { importProducts } from "../scripts/import-menu.mjs";

const password = "Test-only-password-934";
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";

test("business dates use Manila midnight, independent of the machine timezone", () => {
  assert.equal(businessDate(new Date("2026-09-26T15:59:59Z")), "2026-09-26");
  assert.equal(businessDate(new Date("2026-09-26T16:00:00Z")), "2026-09-27");
});

test("initial setup requires both a loopback connection and loopback hostname", () => {
  const req = (remoteAddress, host, extra = {}) => ({
    socket: { remoteAddress },
    headers: { host, ...extra },
  });
  assert.equal(isLocalSetupRequest(req("127.0.0.1", "localhost:3001")), true);
  assert.equal(
    isLocalSetupRequest(req("::ffff:127.0.0.1", "127.0.0.1:3001")),
    true,
  );
  assert.equal(
    isLocalSetupRequest(
      req("192.168.1.4", "localhost:3001", { "x-forwarded-for": "127.0.0.1" }),
    ),
    false,
  );
  assert.equal(
    isLocalSetupRequest(req("127.0.0.1", "evil.example:3001")),
    false,
  );
});

test("local API protects accounts and preserves transactional orders, payments, and backups", async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), "kiosk-test-"));
  const errors = [];
  let app;
  let origin;
  let adminCookie;
  let cashierCookie;
  let admin;
  let cashier;
  let dish;
  let rice;
  let soldOut;
  let initialOrder;
  let initialPayload;
  let uploadUrl;

  async function start() {
    app = createApp({
      dataDir,
      logger: { error: (...args) => errors.push(args) },
    });
    app.server.listen(0, "127.0.0.1");
    await once(app.server, "listening");
    origin = `http://127.0.0.1:${app.server.address().port}`;
  }
  async function request(
    path,
    { method = "GET", body, cookie, headers = {}, status } = {},
  ) {
    const response = await fetch(`${origin}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined
          ? { "Content-Type": "application/json", Origin: origin }
          : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json();
    if (status !== undefined)
      assert.equal(
        response.status,
        status,
        `${method} ${path}: ${JSON.stringify(data)}`,
      );
    return {
      response,
      data,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
    };
  }
  const post = (path, body, cookie, status) =>
    request(path, { method: "POST", body, cookie, status });
  const patch = (path, body, cookie, status) =>
    request(path, { method: "PATCH", body, cookie, status });
  const count = (table) =>
    app.db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count;
  const makeOrder = (
    items = [{ productId: dish.id, quantity: 1 }],
    total = dish.price,
  ) => ({
    requestId: randomUUID(),
    diningOption: "Dine In",
    notes: "",
    items,
    expectedTotal: total,
  });

  await start();
  try {
    await t.test(
      "new installation is empty, setup validates credentials and runs once",
      async () => {
        assert.deepEqual((await request("/health", { status: 200 })).data, {
          ok: true,
        });
        assert.deepEqual(
          (await request("/products", { status: 200 })).data,
          [],
        );
        assert.deepEqual((await request("/setup", { status: 200 })).data, {
          required: true,
        });
        await post(
          "/setup",
          { email: "owner@example.test", password: "short" },
          null,
          400,
        );
        await request("/setup", {
          method: "POST",
          body: { email: "owner@example.test", password },
          headers: { Host: "evil.example", Origin: "http://evil.example" },
          status: 403,
        });
        const results = await Promise.all([
          post("/setup", { email: "owner@example.test", password }),
          post("/setup", { email: "racing-owner@example.test", password }),
        ]);
        assert.deepEqual(
          results.map(({ response }) => response.status).sort(),
          [201, 409],
        );
        const created = results.find(({ response }) => response.status === 201);
        admin = created.data.user;
        adminCookie = created.cookie;
        assert.equal(admin.role, "admin");
        assert.match(created.response.headers.get("set-cookie"), /HttpOnly/);
        assert.match(
          created.response.headers.get("set-cookie"),
          /SameSite=Strict/,
        );
        assert.equal(count("users"), 1);
        await post(
          "/setup",
          { email: "another@example.test", password },
          null,
          409,
        );
        assert.equal((await request("/setup")).data.required, false);
        const row = app.db
          .prepare("SELECT * FROM users WHERE id = ?")
          .get(admin.id);
        assert.match(row.password_hash, /^scrypt\$/);
        assert.ok(!row.password_hash.includes(password));
        assert.ok(!JSON.stringify(created.data).includes("password"));
      },
    );

    await t.test(
      "server permissions ignore forged browser roles and cross-origin writes",
      async () => {
        for (const path of ["/orders", "/accounts", "/backup"])
          await request(path, { status: 401 });
        await request("/accounts", {
          cookie: "role=admin; isAuthenticated=true; kiosk_session=forged",
          headers: { Authorization: "Bearer admin", "X-Role": "admin" },
          status: 401,
        });
        await post("/products", { name: "Tampered" }, null, 401);
        await request("/products", {
          method: "POST",
          body: {},
          cookie: adminCookie,
          headers: { Origin: "http://malicious.example" },
          status: 403,
        });
        await request("/products", {
          method: "POST",
          body: {},
          cookie: adminCookie,
          headers: { "Sec-Fetch-Site": "cross-site" },
          status: 403,
        });
        await request("/products", {
          method: "POST",
          body: {},
          cookie: adminCookie,
          headers: { "Content-Type": "text/plain" },
          status: 415,
        });
        await post(
          "/auth/login",
          { email: admin.email, password: "wrong-password" },
          null,
          401,
        );
        cashier = (
          await post(
            "/accounts",
            { email: "cashier@example.test", password, role: "cashier" },
            adminCookie,
            201,
          )
        ).data;
        cashierCookie = (
          await post(
            "/auth/login",
            { email: cashier.email, password },
            null,
            200,
          )
        ).cookie;
        for (const path of ["/accounts", "/backup"])
          await request(path, { cookie: cashierCookie, status: 403 });
        await post("/products", {}, cashierCookie, 403);
        const hashes = app.db
          .prepare("SELECT password_hash FROM users")
          .all()
          .map((row) => row.password_hash);
        assert.notEqual(
          hashes[0],
          hashes[1],
          "equal passwords must have different salts",
        );
      },
    );

    await t.test(
      "products validate money, availability, and local image paths",
      async () => {
        const base = {
          name: "Adobo",
          description: "Test meal",
          category: "Meals",
          price: 1001,
          image: "",
          available: true,
        };
        for (const price of [-1, 10.01, "1001", Number.MAX_SAFE_INTEGER])
          await post("/products", { ...base, price }, adminCookie, 400);
        for (const image of [
          "https://example.test/food.jpg",
          "/uploads/../../secret.png",
          "javascript:alert(1)",
          "/images/%2e%2e/private.jpg",
        ])
          await post("/products", { ...base, image }, adminCookie, 400);
        await post(
          "/products",
          { ...base, available: "true" },
          adminCookie,
          400,
        );
        dish = (await post("/products", base, adminCookie, 201)).data;
        rice = (
          await post(
            "/products",
            { ...base, name: "Rice", price: 29 },
            adminCookie,
            201,
          )
        ).data;
        soldOut = (
          await post(
            "/products",
            { ...base, name: "Unavailable meal", available: false },
            adminCookie,
            201,
          )
        ).data;
        const products = (await request("/products", { status: 200 })).data;
        assert.equal(products.length, 3);
        assert.equal(
          products.find((item) => item.id === soldOut.id).available,
          false,
        );
      },
    );

    await t.test(
      "invalid carts and changed prices leave no partial orders or numbering gaps",
      async () => {
        const before = count("orders");
        await post(
          "/orders",
          makeOrder([{ productId: dish.id, quantity: 0 }]),
          null,
          400,
        );
        await post(
          "/orders",
          makeOrder([{ productId: dish.id, quantity: 1.5 }]),
          null,
          400,
        );
        await post(
          "/orders",
          makeOrder([{ productId: dish.id, quantity: 101 }]),
          null,
          400,
        );
        await post(
          "/orders",
          makeOrder(
            [
              { productId: dish.id, quantity: 1 },
              { productId: soldOut.id, quantity: 1 },
            ],
            2002,
          ),
          null,
          409,
        );
        await post(
          "/orders",
          makeOrder([{ productId: randomUUID(), quantity: 1 }]),
          null,
          409,
        );
        await post("/orders", makeOrder([], 0), null, 400);
        await post(
          "/orders",
          { ...makeOrder(), requestId: "not-a-uuid" },
          null,
          400,
        );
        await post(
          "/orders",
          { ...makeOrder(), diningOption: "Delivery" },
          null,
          400,
        );
        await post(
          "/orders",
          { ...makeOrder(), expectedTotal: 1, total: 1, price: 1 },
          null,
          409,
        );
        assert.equal(count("orders"), before);
        assert.equal(count("order_items"), 0);
        assert.equal(count("daily_sequences"), 0);
      },
    );

    await t.test(
      "concurrent identical submissions create one exact-centavo sale",
      async () => {
        initialPayload = makeOrder(
          [
            { productId: dish.id, quantity: 2 },
            { productId: rice.id, quantity: 3 },
          ],
          2089,
        );
        const results = await Promise.all(
          Array.from({ length: 8 }, () => post("/orders", initialPayload)),
        );
        assert.equal(
          results.filter((result) => result.response.status === 201).length,
          1,
        );
        assert.ok(
          results.every((result) =>
            [200, 201].includes(result.response.status),
          ),
        );
        assert.equal(new Set(results.map((result) => result.data.id)).size, 1);
        initialOrder = results[0].data;
        assert.equal(initialOrder.number, 1);
        assert.equal(initialOrder.total, 2089);
        assert.equal(initialOrder.paymentStatus, "Pending");
        assert.equal(initialOrder.payment, null);
        assert.equal(
          initialOrder.items.reduce((sum, item) => sum + item.subtotal, 0),
          2089,
        );
        assert.equal(count("orders"), 1);
        await post(
          "/orders",
          { ...initialPayload, notes: "Changed after submission" },
          null,
          409,
        );
        await request(`/orders/${initialOrder.id}`, { status: 403 });
        await request(`/orders/${initialOrder.id}?token=wrong`, {
          status: 403,
        });
        assert.equal(
          (
            await request(
              `/orders/${initialOrder.id}?token=${initialOrder.receiptToken}`,
              { status: 200 },
            )
          ).data.id,
          initialOrder.id,
        );
      },
    );

    await t.test(
      "concurrent separate orders receive unique consecutive numbers",
      async () => {
        const results = await Promise.all(
          Array.from({ length: 10 }, () =>
            post("/orders", makeOrder(), null, 201),
          ),
        );
        assert.deepEqual(
          results.map((result) => result.data.number).sort((a, b) => a - b),
          Array.from({ length: 10 }, (_, index) => index + 2),
        );
        const orders = (
          await request(`/orders?date=${initialOrder.businessDate}`, {
            cookie: cashierCookie,
            status: 200,
          })
        ).data;
        assert.equal(orders.length, 11);
        await request("/orders?date=2026-02-31", {
          cookie: cashierCookie,
          status: 400,
        });
      },
    );

    await t.test(
      "database errors roll back the sale, items, and daily sequence together",
      async () => {
        const orderCount = count("orders");
        const itemCount = count("order_items");
        const sequence = app.db
          .prepare("SELECT last_number FROM daily_sequences")
          .get().last_number;
        app.db.exec(
          "CREATE TEMP TRIGGER simulated_disk_error BEFORE INSERT ON order_items BEGIN SELECT RAISE(ABORT, 'simulated write failure'); END;",
        );
        try {
          await post("/orders", makeOrder(), null, 500);
        } finally {
          app.db.exec("DROP TRIGGER simulated_disk_error");
        }
        assert.equal(count("orders"), orderCount);
        assert.equal(count("order_items"), itemCount);
        assert.equal(
          app.db.prepare("SELECT last_number FROM daily_sequences").get()
            .last_number,
          sequence,
        );
      },
    );

    await t.test(
      "cash payment is authorized, exact, atomic, and safe to replay",
      async () => {
        await post(
          `/orders/${initialOrder.id}/pay`,
          { tendered: 2100 },
          null,
          401,
        );
        await post(
          `/orders/${initialOrder.id}/pay`,
          { tendered: 2088 },
          cashierCookie,
          400,
        );
        await post(
          `/orders/${initialOrder.id}/pay`,
          { tendered: 2089.5 },
          cashierCookie,
          400,
        );
        await post(
          `/orders/${initialOrder.id}/pay`,
          { tendered: 5000, expectedTotal: 1000 },
          cashierCookie,
          409,
        );
        assert.equal(
          count("payments"),
          0,
          "a stale cashier total must not collect payment",
        );
        await patch(
          `/orders/${initialOrder.id}/status`,
          { status: "Done" },
          cashierCookie,
          409,
        );
        assert.equal(count("payments"), 0);
        const results = await Promise.all(
          Array.from({ length: 5 }, () =>
            post(
              `/orders/${initialOrder.id}/pay`,
              { tendered: 2100 },
              cashierCookie,
              200,
            ),
          ),
        );
        assert.equal(
          new Set(results.map((result) => result.data.payment.id)).size,
          1,
        );
        const paid = results[0].data;
        assert.equal(paid.paymentStatus, "Paid");
        assert.equal(paid.payment.amount, 2089);
        assert.equal(paid.payment.change, 11);
        assert.equal(paid.payment.method, "Cash");
        assert.equal(count("payments"), 1);
        await post(
          `/orders/${initialOrder.id}/pay`,
          { tendered: 3000 },
          cashierCookie,
          409,
        );
        await post(
          `/orders/${initialOrder.id}/items`,
          { items: [{ productId: rice.id, quantity: 1 }] },
          cashierCookie,
          409,
        );
        await patch(
          `/orders/${initialOrder.id}/status`,
          { status: "Cancelled" },
          adminCookie,
          409,
        );
        await patch(
          `/orders/${initialOrder.id}/status`,
          { status: "In Progress" },
          cashierCookie,
          200,
        );
        await patch(
          `/orders/${initialOrder.id}/items/${initialOrder.items[0].id}`,
          { prepared: true },
          cashierCookie,
          200,
        );
        await patch(
          `/orders/${initialOrder.id}/status`,
          { status: "Done" },
          cashierCookie,
          200,
        );
      },
    );

    await t.test(
      "payment database failure leaves the order unpaid",
      async () => {
        const order = (await post("/orders", makeOrder(), null, 201)).data;
        const before = count("payments");
        app.db.exec(
          "CREATE TEMP TRIGGER simulated_payment_error BEFORE UPDATE OF payment_status ON orders BEGIN SELECT RAISE(ABORT, 'simulated payment failure'); END;",
        );
        try {
          await post(
            `/orders/${order.id}/pay`,
            { tendered: dish.price },
            cashierCookie,
            500,
          );
        } finally {
          app.db.exec("DROP TRIGGER simulated_payment_error");
        }
        assert.equal(count("payments"), before);
        const unchanged = (
          await request(`/orders/${order.id}`, {
            cookie: cashierCookie,
            status: 200,
          })
        ).data;
        assert.equal(unchanged.paymentStatus, "Pending");
        assert.equal(unchanged.payment, null);
      },
    );

    await t.test(
      "cancellation and reactivation require admin and cannot invent payment",
      async () => {
        const order = (await post("/orders", makeOrder(), null, 201)).data;
        await patch(
          `/orders/${order.id}/status`,
          { status: "Cancelled" },
          cashierCookie,
          403,
        );
        const cancelled = (
          await patch(
            `/orders/${order.id}/status`,
            { status: "Cancelled" },
            adminCookie,
            200,
          )
        ).data;
        assert.equal(cancelled.paymentStatus, "Cancelled");
        await post(
          `/orders/${order.id}/pay`,
          { tendered: dish.price },
          cashierCookie,
          409,
        );
        await post(
          `/orders/${order.id}/items`,
          { items: [{ productId: rice.id, quantity: 1 }] },
          cashierCookie,
          409,
        );
        await patch(
          `/orders/${order.id}/status`,
          { status: "Waiting" },
          cashierCookie,
          403,
        );
        const active = (
          await patch(
            `/orders/${order.id}/status`,
            { status: "Waiting" },
            adminCookie,
            200,
          )
        ).data;
        assert.equal(active.paymentStatus, "Pending");
        assert.equal(active.payment, null);
        await patch(
          `/orders/${order.id}/status`,
          { status: "Refunded" },
          adminCookie,
          400,
        );
      },
    );

    await t.test(
      "adding unavailable items is atomic; menu edits preserve receipt snapshots",
      async () => {
        const order = (await post("/orders", makeOrder(), null, 201)).data;
        await post(
          `/orders/${order.id}/items`,
          {
            items: [
              { productId: rice.id, quantity: 2 },
              { productId: soldOut.id, quantity: 1 },
            ],
          },
          cashierCookie,
          409,
        );
        assert.equal(
          (await request(`/orders/${order.id}`, { cookie: cashierCookie })).data
            .total,
          dish.price,
        );
        const changed = (
          await post(
            `/orders/${order.id}/items`,
            { items: [{ productId: rice.id, quantity: 2 }] },
            cashierCookie,
            200,
          )
        ).data;
        assert.equal(changed.total, dish.price + 58);
        const addition = {
          requestId: randomUUID(),
          items: [{ productId: rice.id, quantity: 3 }],
        };
        const replays = await Promise.all(
          Array.from({ length: 5 }, () =>
            post(`/orders/${order.id}/items`, addition, cashierCookie, 200),
          ),
        );
        assert.ok(
          replays.every((result) => result.data.total === dish.price + 145),
        );
        await post(
          `/orders/${order.id}/items`,
          { ...addition, items: [{ productId: rice.id, quantity: 1 }] },
          cashierCookie,
          409,
        );
        await post(
          `/orders/${order.id}/items`,
          { items: [{ productId: rice.id, quantity: 100 }] },
          cashierCookie,
          400,
        );
        await patch(
          `/products/${dish.id}`,
          { price: 2001, name: "Renamed meal" },
          adminCookie,
          200,
        );
        await post("/orders", makeOrder(), null, 409);
        const oldReceipt = (
          await request(`/orders/${initialOrder.id}`, { cookie: cashierCookie })
        ).data;
        assert.equal(oldReceipt.total, 2089);
        assert.ok(
          oldReceipt.items.some(
            (item) => item.name === "Adobo" && item.price === 1001,
          ),
        );
        await request(`/products/${dish.id}`, {
          method: "DELETE",
          body: {},
          cookie: adminCookie,
          status: 200,
        });
        assert.ok(
          !(await request("/products")).data.some(
            (item) => item.id === dish.id,
          ),
        );
        await post("/orders", makeOrder(), null, 409);
        assert.equal(
          (await post("/orders", initialPayload, null, 200)).data.id,
          initialOrder.id,
          "retry must succeed after a product is retired",
        );
      },
    );

    await t.test(
      "uploads validate content and cannot expose database or traverse paths",
      async () => {
        await post(
          "/uploads",
          { data: `data:image/png;base64,${png}` },
          cashierCookie,
          403,
        );
        await post(
          "/uploads",
          { data: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" },
          adminCookie,
          400,
        );
        await post(
          "/uploads",
          {
            data: `data:image/png;base64,${Buffer.from("<script>alert(1)</script>").toString("base64")}`,
          },
          adminCookie,
          400,
        );
        await post(
          "/uploads",
          {
            data: `data:image/png;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64")}`,
          },
          adminCookie,
          413,
        );
        const uploaded = (
          await post(
            "/uploads",
            { data: `data:image/png;base64,${png}` },
            adminCookie,
            201,
          )
        ).data;
        uploadUrl = uploaded.url;
        const response = await fetch(`${origin}${uploadUrl}`);
        assert.equal(response.status, 200);
        assert.equal(response.headers.get("content-type"), "image/png");
        assert.deepEqual(
          Buffer.from(await response.arrayBuffer()),
          Buffer.from(png, "base64"),
        );
        for (const path of [
          "/data/kiosk.sqlite",
          "/.env",
          "/uploads/%2e%2e%2fkiosk.sqlite",
          "/uploads/%2e%2e%5ckiosk.sqlite",
          "/server/security.js",
        ]) {
          const hidden = await fetch(`${origin}${path}`);
          assert.equal(hidden.status, 404, path);
          assert.ok(!(await hidden.text()).startsWith("SQLite format 3"));
        }
        const ad = (
          await post(
            "/ads",
            { title: "Local ad", image: uploadUrl },
            adminCookie,
            201,
          )
        ).data;
        assert.equal((await request("/ads")).data[0].id, ad.id);
        await request(`/ads/${ad.id}`, {
          method: "DELETE",
          body: {},
          cookie: adminCookie,
          status: 200,
        });
      },
    );

    await t.test(
      "menu import uses authenticated API, skips exact repeats, and rejects conflicts before writes",
      async () => {
        const imported = {
          name: "Imported meal",
          category: "Meals",
          description: "",
          price: 15000,
          available: false,
          image: "",
        };
        const args = {
          products: [imported],
          server: origin,
          email: admin.email,
          password,
          log: () => {},
        };
        assert.deepEqual(await importProducts(args), {
          created: 1,
          skipped: 0,
        });
        assert.deepEqual(await importProducts(args), {
          created: 0,
          skipped: 1,
        });
        const before = count("products");
        await assert.rejects(
          () =>
            importProducts({
              ...args,
              products: [
                { ...imported, name: "Should never import" },
                { ...imported, price: 16000 },
              ],
            }),
          /conflicts/,
        );
        assert.equal(count("products"), before);
        await assert.rejects(
          () => importProducts({ ...args, email: cashier.email }),
          /administrator/,
        );
      },
    );

    await t.test(
      "password resets revoke sessions and accounts do not expose hashes",
      async () => {
        const accounts = (
          await request("/accounts", { cookie: adminCookie, status: 200 })
        ).data;
        assert.ok(
          accounts.every(
            (account) =>
              Object.keys(account).sort().join(",") === "email,id,role",
          ),
        );
        await request(`/accounts/${admin.id}`, {
          method: "DELETE",
          body: {},
          cookie: adminCookie,
          status: 409,
        });
        await patch(
          `/accounts/${cashier.id}`,
          { password: "Changed-test-password-821" },
          adminCookie,
          200,
        );
        await request("/orders", { cookie: cashierCookie, status: 401 });
        await post(
          "/auth/login",
          { email: cashier.email, password },
          null,
          401,
        );
        cashierCookie = (
          await post(
            "/auth/login",
            { email: cashier.email, password: "Changed-test-password-821" },
            null,
            200,
          )
        ).cookie;
        await request("/orders", { cookie: cashierCookie, status: 200 });
      },
    );

    await t.test(
      "downloaded snapshot is a consistent, usable database",
      async () => {
        const response = await fetch(`${origin}/api/backup`, {
          headers: { Cookie: adminCookie },
        });
        assert.equal(response.status, 200);
        assert.match(response.headers.get("content-type"), /sqlite/);
        const bytes = Buffer.from(await response.arrayBuffer());
        assert.equal(bytes.subarray(0, 15).toString(), "SQLite format 3");
        const snapshotPath = join(dataDir, "test-snapshot.sqlite");
        await writeFile(snapshotPath, bytes);
        const snapshot = new DatabaseSync(snapshotPath, { readOnly: true });
        try {
          assert.equal(
            snapshot.prepare("PRAGMA integrity_check").get().integrity_check,
            "ok",
          );
          assert.equal(
            snapshot.prepare("SELECT COUNT(*) AS count FROM orders").get()
              .count,
            count("orders"),
          );
          assert.equal(
            snapshot.prepare("SELECT COUNT(*) AS count FROM payments").get()
              .count,
            1,
          );
          assert.equal(
            snapshot
              .prepare("SELECT total FROM orders WHERE id = ?")
              .get(initialOrder.id).total,
            2089,
          );
        } finally {
          snapshot.close();
        }
        const restoreDir = join(dataDir, "restore-check");
        await mkdir(restoreDir);
        await writeFile(join(restoreDir, "kiosk.sqlite"), bytes);
        await cp(join(dataDir, "uploads"), join(restoreDir, "uploads"), {
          recursive: true,
        });
        const restored = createApp({ dataDir: restoreDir });
        try {
          restored.server.listen(0, "127.0.0.1");
          await once(restored.server, "listening");
          const restoredOrigin = `http://127.0.0.1:${restored.server.address().port}`;
          const orderResponse = await fetch(
            `${restoredOrigin}/api/orders/${initialOrder.id}?token=${initialOrder.receiptToken}`,
          );
          assert.equal(orderResponse.status, 200);
          assert.equal((await orderResponse.json()).payment.amount, 2089);
          assert.equal(
            (await fetch(`${restoredOrigin}${uploadUrl}`)).status,
            200,
          );
        } finally {
          await restored.close();
        }
      },
    );

    await t.test(
      "restart persists sales, accounts, uploaded images, and safe order retries",
      async () => {
        const before = count("orders");
        await app.close();
        await start();
        assert.equal(count("orders"), before);
        assert.equal((await request("/setup")).data.required, false);
        const order = (
          await request(
            `/orders/${initialOrder.id}?token=${initialOrder.receiptToken}`,
            { status: 200 },
          )
        ).data;
        assert.equal(order.payment.amount, 2089);
        assert.equal(order.status, "Done");
        assert.equal(
          (await post("/orders", initialPayload, null, 200)).data.id,
          initialOrder.id,
        );
        assert.equal((await fetch(`${origin}${uploadUrl}`)).status, 200);
        assert.deepEqual(
          await readFile(resolve(dataDir, `.${uploadUrl}`)),
          Buffer.from(png, "base64"),
        );
        const login = await post(
          "/auth/login",
          { email: admin.email, password },
          null,
          200,
        );
        await post("/auth/logout", {}, login.cookie, 200);
        assert.equal(
          (await request("/auth/me", { cookie: login.cookie })).data.user,
          null,
        );
      },
    );

    await t.test(
      "local administrator recovery resets only an existing admin and revokes sessions",
      async () => {
        const newPassword = "Recovered-password-418";
        await assert.rejects(
          () =>
            resetAdminPassword({
              email: cashier.email,
              password: newPassword,
              dataDir,
            }),
          /administrator/,
        );
        await assert.rejects(
          () =>
            resetAdminPassword({
              email: "missing@example.test",
              password: newPassword,
              dataDir,
            }),
          /administrator/,
        );
        await assert.rejects(
          () =>
            resetAdminPassword({
              email: admin.email,
              password: "short",
              dataDir,
            }),
          /10/,
        );
        await request("/accounts", { cookie: adminCookie, status: 200 });
        await resetAdminPassword({
          email: admin.email,
          password: newPassword,
          dataDir,
        });
        await request("/accounts", { cookie: adminCookie, status: 401 });
        await post("/auth/login", { email: admin.email, password }, null, 401);
        const login = await post(
          "/auth/login",
          { email: admin.email, password: newPassword },
          null,
          200,
        );
        assert.equal(login.data.user.id, admin.id);
      },
    );

    assert.equal(
      errors.length,
      2,
      `Unexpected server errors: ${errors.map((error) => error.join(" ")).join("\n")}`,
    );
  } finally {
    await app?.close();
    assert.ok(
      resolve(dataDir).startsWith(`${resolve(tmpdir())}`) &&
        dataDir.includes("kiosk-test-"),
    );
    await rm(dataDir, { recursive: true, force: true });
  }
});
