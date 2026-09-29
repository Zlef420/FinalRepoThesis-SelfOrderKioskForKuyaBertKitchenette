import { createServer } from "node:http";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream } from "node:fs";
import {
  access,
  mkdtemp,
  realpath,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import {
  dirname,
  extname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { backup } from "node:sqlite";
import { openDatabase, transaction } from "./database.js";
import {
  HttpError,
  accountEmail,
  clearSession,
  createRateLimiter,
  getUser,
  hashPassword,
  isLocalSetupRequest,
  publicUser,
  requireRole,
  revokeCurrentSession,
  setSession,
  sha256,
  validateOrigin,
  validatePassword,
  verifyPassword,
} from "./security.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const MAX_MONEY = 100_000_000_000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".webmanifest": "application/manifest+json",
};
const manilaDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function businessDate(date = new Date()) {
  const parts = Object.fromEntries(
    manilaDate.formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function json(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
}

async function readBody(req, limit) {
  if (
    !/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] || "")
  ) {
    throw new HttpError(
      415,
      "Send JSON data with Content-Type: application/json.",
    );
  }
  if (Number(req.headers["content-length"]) > limit)
    throw new HttpError(413, "The request is too large.");
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw new HttpError(413, "The request is too large.");
    chunks.push(chunk);
  }
  let result;
  try {
    result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "The request contains invalid JSON.");
  }
  if (!result || typeof result !== "object" || Array.isArray(result))
    throw new HttpError(400, "Send a JSON object.");
  return result;
}

function string(value, label, maximum, required = false) {
  if (
    typeof value !== "string" ||
    value.length > maximum ||
    (required && !value.trim())
  ) {
    throw new HttpError(
      400,
      `${label} ${required ? "is required and " : ""}must contain at most ${maximum} characters.`,
    );
  }
  return value.trim();
}

function money(value, label = "Amount", maximum = MAX_MONEY) {
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum) {
    throw new HttpError(
      400,
      `${label} must be a nonnegative whole number of centavos.`,
    );
  }
  return value;
}

function imagePath(value, required = false) {
  if (value === "" && !required) return "";
  if (
    typeof value !== "string" ||
    value.length > 300 ||
    !/^\/(images|uploads)\/[a-zA-Z0-9_./-]+\.(png|jpe?g|webp)$/i.test(value)
  ) {
    throw new HttpError(400, "Choose a local PNG, JPEG, or WebP image.");
  }
  if (
    value
      .slice(1)
      .split("/")
      .some((part) => !part || part === "." || part === "..")
  ) {
    throw new HttpError(400, "The image path is invalid.");
  }
  return value;
}

function product(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    category: row.category,
    price: row.price,
    image: row.image,
    available: Boolean(row.available),
  };
}

function validateProduct(body, current) {
  const input = current ? { ...product(current), ...body } : body;
  if (typeof input.available !== "boolean")
    throw new HttpError(400, "Availability must be true or false.");
  return {
    name: string(input.name, "Product name", 120, true),
    description: string(input.description ?? "", "Description", 1000),
    category: string(input.category, "Category", 80, true),
    price: money(input.price, "Price", 1_000_000_000),
    image: imagePath(input.image ?? ""),
    available: input.available ? 1 : 0,
  };
}

function cartItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 100)
    throw new HttpError(400, "An order must contain between 1 and 100 items.");
  const combined = new Map();
  for (const item of items) {
    if (
      !item ||
      typeof item !== "object" ||
      !UUID.test(item.productId) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 100
    ) {
      throw new HttpError(
        400,
        "Each item needs a valid product and a quantity between 1 and 100.",
      );
    }
    const quantity = (combined.get(item.productId) || 0) + item.quantity;
    if (quantity > 100)
      throw new HttpError(400, "Each product is limited to 100 per order.");
    combined.set(item.productId, quantity);
  }
  if (
    [...combined.values()].reduce((sum, quantity) => sum + quantity, 0) > 1000
  )
    throw new HttpError(400, "An order is limited to 1,000 servings.");
  return [...combined]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([productId, quantity]) => ({ productId, quantity }));
}

function priceItems(db, items) {
  return items.map((item) => {
    const row = db
      .prepare("SELECT * FROM products WHERE id = ? AND deleted = 0")
      .get(item.productId);
    if (!row || !row.available)
      throw new HttpError(
        409,
        `${row?.name || "A selected product"} is no longer available. Please review your order.`,
      );
    return {
      ...item,
      name: row.name,
      price: row.price,
      subtotal: row.price * item.quantity,
    };
  });
}

function insertItems(db, orderId, items) {
  const statement = db.prepare(
    "INSERT INTO order_items(id, order_id, product_id, name, price, quantity, subtotal) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  for (const item of items)
    statement.run(
      randomUUID(),
      orderId,
      item.productId,
      item.name,
      item.price,
      item.quantity,
      item.subtotal,
    );
}

function readOrder(db, id) {
  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
  if (!row) throw new HttpError(404, "Order not found.");
  const paid = db.prepare("SELECT * FROM payments WHERE order_id = ?").get(id);
  const items = db
    .prepare("SELECT * FROM order_items WHERE order_id = ? ORDER BY rowid")
    .all(id)
    .map((item) => ({
      id: item.id,
      productId: item.product_id,
      name: item.name,
      price: item.price,
      quantity: item.quantity,
      subtotal: item.subtotal,
      prepared: Boolean(item.prepared),
    }));
  return {
    id: row.id,
    number: row.number,
    businessDate: row.business_date,
    createdAt: row.created_at,
    diningOption: row.dining_option,
    notes: row.notes,
    status: row.status,
    paymentStatus: row.payment_status,
    total: row.total,
    receiptToken: row.receipt_token,
    items,
    payment: paid
      ? {
          id: paid.id,
          amount: paid.amount,
          tendered: paid.tendered,
          change: paid.change,
          method: paid.method,
          createdAt: paid.created_at,
        }
      : null,
  };
}

function equalToken(actual, expected) {
  if (
    typeof actual !== "string" ||
    !/^[a-f0-9]{64}$/.test(actual) ||
    actual.length !== expected.length
  )
    return false;
  return timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function decodeImage(data) {
  if (typeof data !== "string")
    throw new HttpError(400, "Choose an image file.");
  const match =
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(data);
  if (!match)
    throw new HttpError(400, "Only PNG, JPEG, or WebP images are supported.");
  const image = Buffer.from(match[2], "base64");
  if (image.length > 5 * 1024 * 1024)
    throw new HttpError(413, "Images must be 5 MB or smaller.");
  if (!image.length || image.toString("base64") !== match[2])
    throw new HttpError(400, "The image data is invalid.");
  const type = match[1];
  const png =
    type === "png" &&
    image.length >= 45 &&
    image.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
    image.toString("ascii", 12, 16) === "IHDR" &&
    image.readUInt32BE(16) > 0 &&
    image.readUInt32BE(16) <= 10000 &&
    image.readUInt32BE(20) > 0 &&
    image.readUInt32BE(20) <= 10000 &&
    image.toString("ascii", image.length - 8, image.length - 4) === "IEND";
  const jpeg =
    type === "jpeg" &&
    image.length >= 12 &&
    image[0] === 0xff &&
    image[1] === 0xd8 &&
    image[2] === 0xff &&
    image[image.length - 2] === 0xff &&
    image[image.length - 1] === 0xd9;
  const webp =
    type === "webp" &&
    image.length >= 20 &&
    image.toString("ascii", 0, 4) === "RIFF" &&
    image.toString("ascii", 8, 12) === "WEBP" &&
    image.readUInt32LE(4) === image.length - 8 &&
    ["VP8 ", "VP8L", "VP8X"].includes(image.toString("ascii", 12, 16));
  if (!png && !jpeg && !webp)
    throw new HttpError(
      400,
      "The file contents do not match a supported image.",
    );
  return { image, extension: type === "jpeg" ? "jpg" : type };
}

function within(root, target) {
  const suffix = relative(root, target);
  return (
    suffix !== ".." && !suffix.startsWith(`..${sep}`) && !isAbsolute(suffix)
  );
}

async function sendFile(req, res, root, name, cache = "no-cache") {
  const candidate = resolve(root, name);
  if (!within(resolve(root), candidate)) return false;
  let file;
  let info;
  try {
    const realRoot = await realpath(root);
    file = await realpath(candidate);
    if (!within(realRoot, file)) return false;
    info = await stat(file);
    if (!info.isFile()) return false;
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes(error.code)) return false;
    throw error;
  }
  res.writeHead(200, {
    "Content-Type":
      MIME[extname(file).toLowerCase()] || "application/octet-stream",
    "Content-Length": info.size,
    "Cache-Control": cache,
  });
  if (req.method === "HEAD") res.end();
  else
    createReadStream(file)
      .on("error", () => res.destroy())
      .pipe(res);
  return true;
}

export function createApp(options = {}) {
  const dataDir = resolve(
    options.dataDir || process.env.KIOSK_DATA_DIR || join(ROOT, "data"),
  );
  const distDir = resolve(options.distDir || join(ROOT, "dist"));
  const publicDir = resolve(options.publicDir || join(ROOT, "public"));
  const db = openDatabase(dataDir);
  const logger = options.logger || console;
  const limit = createRateLimiter();
  let closed = false;
  // A fixed, invalid-account hash equalizes the work done by login attempts.
  const dummyHash = hashPassword(randomBytes(32).toString("hex"));

  async function api(req, res, url) {
    const path = url.pathname.replace(/\/$/, "");
    const method = req.method;
    const mutation = ["POST", "PATCH", "DELETE"].includes(method);
    if (mutation) validateOrigin(req);
    const body = mutation
      ? await readBody(
          req,
          path === "/api/uploads" ? 7 * 1024 * 1024 : 128 * 1024,
        )
      : null;
    const ip = req.socket.remoteAddress;

    if (method === "GET" && path === "/api/health")
      return json(res, 200, { ok: true });
    if (method === "GET" && path === "/api/setup")
      return json(res, 200, {
        required:
          db.prepare("SELECT COUNT(*) AS count FROM users").get().count === 0,
      });
    if (method === "POST" && path === "/api/setup") {
      if (!isLocalSetupRequest(req))
        throw new HttpError(
          403,
          "Create the first administrator on the server computer at http://localhost.",
        );
      limit(`setup:${ip}`, 10, 15 * 60 * 1000);
      if (db.prepare("SELECT COUNT(*) AS count FROM users").get().count)
        throw new HttpError(409, "Initial setup is already complete.");
      const email = accountEmail(body.email);
      const passwordHash = await hashPassword(validatePassword(body.password));
      const user = transaction(db, () => {
        if (db.prepare("SELECT COUNT(*) AS count FROM users").get().count)
          throw new HttpError(409, "Initial setup is already complete.");
        const id = randomUUID();
        db.prepare(
          "INSERT INTO users(id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
        ).run(id, email, passwordHash, "admin", new Date().toISOString());
        setSession(db, req, res, id);
        return { id, email, role: "admin" };
      });
      return json(res, 201, { user });
    }
    if (method === "POST" && path === "/api/auth/login") {
      limit(`login-ip:${ip}`, 60, 15 * 60 * 1000);
      const email = accountEmail(body.email);
      limit(`login:${ip}:${email}`, 10, 15 * 60 * 1000);
      if (typeof body.password !== "string" || body.password.length > 200)
        throw new HttpError(401, "Incorrect email or password.");
      const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
      const valid = await verifyPassword(
        body.password,
        user?.password_hash || (await dummyHash),
      );
      if (!user || !valid)
        throw new HttpError(401, "Incorrect email or password.");
      // A concurrent password reset or account deletion must invalidate an in-flight login.
      const current = db
        .prepare("SELECT * FROM users WHERE id = ? AND password_hash = ?")
        .get(user.id, user.password_hash);
      if (!current)
        throw new HttpError(401, "Account changed. Please sign in again.");
      setSession(db, req, res, user.id);
      return json(res, 200, { user: publicUser(user) });
    }
    if (method === "GET" && path === "/api/auth/me") {
      const user = getUser(db, req);
      return json(res, 200, { user: user ? publicUser(user) : null });
    }
    if (method === "POST" && path === "/api/auth/logout") {
      revokeCurrentSession(db, req);
      clearSession(res);
      return json(res, 200, { ok: true });
    }
    if (method === "GET" && path === "/api/products")
      return json(
        res,
        200,
        db
          .prepare(
            "SELECT * FROM products WHERE deleted = 0 ORDER BY category, name",
          )
          .all()
          .map(product),
      );
    if (method === "GET" && path === "/api/ads")
      return json(
        res,
        200,
        db
          .prepare("SELECT id, title, image FROM ads ORDER BY created_at, id")
          .all(),
      );

    if (method === "POST" && path === "/api/orders") {
      limit(`orders:${ip}`, 120, 60 * 1000);
      if (typeof body.requestId !== "string" || !UUID.test(body.requestId))
        throw new HttpError(400, "A valid request ID is required.");
      if (!["Dine In", "Take Out"].includes(body.diningOption))
        throw new HttpError(400, "Choose Dine In or Take Out.");
      const notes = string(body.notes ?? "", "Order notes", 1000);
      const items = cartItems(body.items);
      const expectedTotal = money(body.expectedTotal, "Expected total");
      const hash = sha256(
        JSON.stringify({
          diningOption: body.diningOption,
          notes,
          items,
          expectedTotal,
        }),
      );
      let replayed = false;
      const order = transaction(db, () => {
        const existing = db
          .prepare("SELECT id, request_hash FROM orders WHERE request_id = ?")
          .get(body.requestId);
        if (existing) {
          if (existing.request_hash !== hash)
            throw new HttpError(
              409,
              "This request ID has already been used for a different order.",
            );
          replayed = true;
          return readOrder(db, existing.id);
        }
        const priced = priceItems(db, items);
        const total = money(
          priced.reduce((sum, item) => sum + item.subtotal, 0),
          "Order total",
        );
        if (total !== expectedTotal)
          throw new HttpError(
            409,
            "Menu prices changed. Please review the current prices and submit again.",
          );
        const createdAt = new Date().toISOString();
        const date = businessDate(new Date(createdAt));
        const number = db
          .prepare(
            `INSERT INTO daily_sequences(business_date, last_number) VALUES (?, 1)
          ON CONFLICT(business_date) DO UPDATE SET last_number = last_number + 1 RETURNING last_number`,
          )
          .get(date).last_number;
        const id = randomUUID();
        db.prepare(
          `INSERT INTO orders(id, request_id, request_hash, number, business_date, created_at, dining_option, notes, total, receipt_token)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          body.requestId,
          hash,
          number,
          date,
          createdAt,
          body.diningOption,
          notes,
          total,
          randomBytes(32).toString("hex"),
        );
        insertItems(db, id, priced);
        return readOrder(db, id);
      });
      return json(res, replayed ? 200 : 201, order);
    }

    if (method === "GET" && path === "/api/orders") {
      requireRole(db, req);
      const date = url.searchParams.get("date");
      if (
        date &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(date) ||
          Number.isNaN(Date.parse(date)) ||
          new Date(date).toISOString().slice(0, 10) !== date)
      )
        throw new HttpError(400, "Choose a valid date in YYYY-MM-DD format.");
      const rows = date
        ? db
            .prepare(
              "SELECT id FROM orders WHERE business_date = ? ORDER BY created_at DESC, number DESC",
            )
            .all(date)
        : db
            .prepare(
              "SELECT id FROM orders ORDER BY created_at DESC, number DESC",
            )
            .all();
      return json(
        res,
        200,
        rows.map((row) => readOrder(db, row.id)),
      );
    }
    const orderMatch =
      /^\/api\/orders\/([^/]+)(?:\/(pay|status|items)(?:\/([^/]+))?)?$/.exec(
        path,
      );
    if (orderMatch) {
      const [, id, action, itemId] = orderMatch;
      if (method === "GET" && !action) {
        const order = readOrder(db, id);
        if (
          !getUser(db, req) &&
          !equalToken(url.searchParams.get("token"), order.receiptToken)
        )
          throw new HttpError(
            403,
            "A receipt link or staff sign-in is required.",
          );
        return json(res, 200, order);
      }
      const user = requireRole(db, req);
      if (method === "POST" && action === "pay" && !itemId) {
        const tendered = money(body.tendered, "Cash tendered");
        const expectedTotal =
          body.expectedTotal === undefined
            ? undefined
            : money(body.expectedTotal, "Expected total");
        const order = transaction(db, () => {
          const current = readOrder(db, id);
          if (current.paymentStatus === "Paid") {
            if (current.payment.tendered !== tendered)
              throw new HttpError(409, "This order has already been paid.");
            return current;
          }
          if (
            current.status === "Cancelled" ||
            current.paymentStatus === "Cancelled"
          )
            throw new HttpError(409, "Cancelled orders cannot be paid.");
          if (expectedTotal !== undefined && expectedTotal !== current.total)
            throw new HttpError(
              409,
              "The order changed on another device. Review the new total before collecting payment.",
            );
          if (tendered < current.total)
            throw new HttpError(
              400,
              "Cash tendered is less than the order total.",
            );
          db.prepare(
            "INSERT INTO payments(id, order_id, amount, tendered, change, method, created_at, cashier_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          ).run(
            randomUUID(),
            id,
            current.total,
            tendered,
            tendered - current.total,
            "Cash",
            new Date().toISOString(),
            user.id,
          );
          db.prepare(
            "UPDATE orders SET payment_status = 'Paid' WHERE id = ?",
          ).run(id);
          return readOrder(db, id);
        });
        return json(res, 200, order);
      }
      if (method === "PATCH" && action === "status" && !itemId) {
        if (
          !["Waiting", "In Progress", "Done", "Cancelled"].includes(body.status)
        )
          throw new HttpError(400, "Choose a valid order status.");
        const order = transaction(db, () => {
          const current = readOrder(db, id);
          if (
            (body.status === "Cancelled" || current.status === "Cancelled") &&
            user.role !== "admin"
          )
            throw new HttpError(
              403,
              "Only an administrator can cancel or reactivate orders.",
            );
          if (body.status === "Cancelled" && current.paymentStatus === "Paid")
            throw new HttpError(409, "Paid orders cannot be cancelled.");
          if (body.status === "Done" && current.paymentStatus !== "Paid")
            throw new HttpError(
              409,
              "Collect payment before completing this order.",
            );
          const paymentStatus =
            body.status === "Cancelled"
              ? "Cancelled"
              : current.paymentStatus === "Cancelled"
                ? "Pending"
                : current.paymentStatus;
          db.prepare(
            "UPDATE orders SET status = ?, payment_status = ? WHERE id = ?",
          ).run(body.status, paymentStatus, id);
          return readOrder(db, id);
        });
        return json(res, 200, order);
      }
      if (method === "PATCH" && action === "items" && itemId) {
        if (typeof body.prepared !== "boolean")
          throw new HttpError(400, "Prepared must be true or false.");
        const order = transaction(db, () => {
          const current = readOrder(db, id);
          if (["Done", "Cancelled"].includes(current.status))
            throw new HttpError(
              409,
              "Completed or cancelled orders cannot be changed.",
            );
          const result = db
            .prepare(
              "UPDATE order_items SET prepared = ? WHERE id = ? AND order_id = ?",
            )
            .run(body.prepared ? 1 : 0, itemId, id);
          if (!result.changes)
            throw new HttpError(404, "Order item not found.");
          return readOrder(db, id);
        });
        return json(res, 200, order);
      }
      if (method === "POST" && action === "items" && !itemId) {
        const items = cartItems(body.items);
        if (
          body.requestId !== undefined &&
          (typeof body.requestId !== "string" || !UUID.test(body.requestId))
        )
          throw new HttpError(400, "A valid request ID is required.");
        const requestHash = sha256(JSON.stringify(items));
        const order = transaction(db, () => {
          const current = readOrder(db, id);
          if (body.requestId) {
            const existing = db
              .prepare("SELECT * FROM item_requests WHERE request_id = ?")
              .get(body.requestId);
            if (existing) {
              if (
                existing.order_id !== id ||
                existing.request_hash !== requestHash
              )
                throw new HttpError(
                  409,
                  "This request ID has already been used for a different item addition.",
                );
              return current;
            }
          }
          if (
            current.paymentStatus !== "Pending" ||
            ["Done", "Cancelled"].includes(current.status)
          )
            throw new HttpError(
              409,
              "Only unpaid, active orders can accept more items.",
            );
          cartItems([...current.items, ...items]);
          const priced = priceItems(db, items);
          const total = money(
            current.total +
              priced.reduce((sum, item) => sum + item.subtotal, 0),
            "Order total",
          );
          insertItems(db, id, priced);
          db.prepare("UPDATE orders SET total = ? WHERE id = ?").run(total, id);
          if (body.requestId)
            db.prepare(
              "INSERT INTO item_requests(request_id, order_id, request_hash) VALUES (?, ?, ?)",
            ).run(body.requestId, id, requestHash);
          return readOrder(db, id);
        });
        return json(res, 200, order);
      }
    }

    const productMatch = /^\/api\/products(?:\/([^/]+))?$/.exec(path);
    if (productMatch) {
      requireRole(db, req, "admin");
      const id = productMatch[1];
      if (method === "POST" && !id) {
        const item = validateProduct(body);
        const productId = randomUUID();
        db.prepare(
          "INSERT INTO products(id, name, description, category, price, image, available, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        ).run(
          productId,
          item.name,
          item.description,
          item.category,
          item.price,
          item.image,
          item.available,
          new Date().toISOString(),
        );
        return json(
          res,
          201,
          product(
            db.prepare("SELECT * FROM products WHERE id = ?").get(productId),
          ),
        );
      }
      if ((method === "PATCH" || method === "DELETE") && id) {
        const current = db
          .prepare("SELECT * FROM products WHERE id = ? AND deleted = 0")
          .get(id);
        if (!current) throw new HttpError(404, "Product not found.");
        if (method === "DELETE") {
          db.prepare(
            "UPDATE products SET deleted = 1, available = 0 WHERE id = ?",
          ).run(id);
          return json(res, 200, { ok: true });
        }
        const item = validateProduct(body, current);
        db.prepare(
          "UPDATE products SET name = ?, description = ?, category = ?, price = ?, image = ?, available = ? WHERE id = ?",
        ).run(
          item.name,
          item.description,
          item.category,
          item.price,
          item.image,
          item.available,
          id,
        );
        return json(
          res,
          200,
          product(db.prepare("SELECT * FROM products WHERE id = ?").get(id)),
        );
      }
    }
    if (method === "POST" && path === "/api/uploads") {
      requireRole(db, req, "admin");
      const { image, extension } = decodeImage(body.data);
      const filename = `${randomUUID()}.${extension}`;
      await writeFile(join(dataDir, "uploads", filename), image, {
        flag: "wx",
      });
      return json(res, 201, { url: `/uploads/${filename}` });
    }

    const accountMatch = /^\/api\/accounts(?:\/([^/]+))?$/.exec(path);
    if (accountMatch) {
      const actor = requireRole(db, req, "admin");
      const id = accountMatch[1];
      if (method === "GET" && !id)
        return json(
          res,
          200,
          db
            .prepare("SELECT id, email, role FROM users ORDER BY role, email")
            .all(),
        );
      if (method === "POST" && !id) {
        const email = accountEmail(body.email);
        if (!["admin", "cashier"].includes(body.role))
          throw new HttpError(400, "Choose the admin or cashier role.");
        const passwordHash = await hashPassword(
          validatePassword(body.password),
        );
        requireRole(db, req, "admin");
        if (db.prepare("SELECT id FROM users WHERE email = ?").get(email))
          throw new HttpError(
            409,
            "An account with this email already exists.",
          );
        const accountId = randomUUID();
        db.prepare(
          "INSERT INTO users(id, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)",
        ).run(
          accountId,
          email,
          passwordHash,
          body.role,
          new Date().toISOString(),
        );
        return json(res, 201, { id: accountId, email, role: body.role });
      }
      if (method === "PATCH" && id) {
        const passwordHash = await hashPassword(
          validatePassword(body.password),
        );
        requireRole(db, req, "admin");
        const account = transaction(db, () => {
          const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
          if (!user) throw new HttpError(404, "Account not found.");
          db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
            passwordHash,
            id,
          );
          db.prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
          return publicUser(user);
        });
        if (actor.id === id) clearSession(res);
        return json(res, 200, account);
      }
      if (method === "DELETE" && id) {
        transaction(db, () => {
          const account = db
            .prepare("SELECT * FROM users WHERE id = ?")
            .get(id);
          if (!account) throw new HttpError(404, "Account not found.");
          if (account.id === actor.id)
            throw new HttpError(409, "You cannot delete your own account.");
          if (
            account.role === "admin" &&
            db
              .prepare(
                "SELECT COUNT(*) AS count FROM users WHERE role = 'admin'",
              )
              .get().count <= 1
          )
            throw new HttpError(
              409,
              "Keep at least one administrator account.",
            );
          db.prepare("DELETE FROM users WHERE id = ?").run(id);
        });
        return json(res, 200, { ok: true });
      }
    }
    const adMatch = /^\/api\/ads(?:\/([^/]+))?$/.exec(path);
    if (adMatch) {
      requireRole(db, req, "admin");
      const id = adMatch[1];
      if (method === "POST" && !id) {
        const ad = {
          id: randomUUID(),
          title: string(body.title, "Advertisement title", 120, true),
          image: imagePath(body.image, true),
        };
        db.prepare(
          "INSERT INTO ads(id, title, image, created_at) VALUES (?, ?, ?, ?)",
        ).run(ad.id, ad.title, ad.image, new Date().toISOString());
        return json(res, 201, ad);
      }
      if (method === "DELETE" && id) {
        if (!db.prepare("DELETE FROM ads WHERE id = ?").run(id).changes)
          throw new HttpError(404, "Advertisement not found.");
        return json(res, 200, { ok: true });
      }
    }
    if (method === "GET" && path === "/api/backup") {
      requireRole(db, req, "admin");
      limit(`backup:${ip}`, 5, 60 * 1000);
      const directory = await mkdtemp(join(tmpdir(), "kiosk-backup-"));
      const filename = join(directory, "kiosk.sqlite");
      try {
        await backup(db, filename);
        const info = await stat(filename);
        res.writeHead(200, {
          "Content-Type": "application/vnd.sqlite3",
          "Content-Length": info.size,
          "Content-Disposition": `attachment; filename="kiosk-${businessDate()}.sqlite"`,
        });
        const stream = createReadStream(filename);
        stream.on("close", () =>
          rm(directory, { recursive: true, force: true }).catch((error) =>
            logger.error("Could not remove temporary backup.", error),
          ),
        );
        res.on("close", () => stream.destroy());
        stream.on("error", () => res.destroy());
        stream.pipe(res);
      } catch (error) {
        await rm(directory, { recursive: true, force: true });
        throw error;
      }
      return;
    }
    throw new HttpError(404, "API endpoint not found.");
  }

  const server = createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; media-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
    );
    try {
      if (!req.headers.host)
        throw new HttpError(400, "A Host header is required.");
      const url = new URL(req.url, `http://${req.headers.host}`);
      if (url.pathname === "/api" || url.pathname.startsWith("/api/"))
        return await api(req, res, url);
      if (!["GET", "HEAD"].includes(req.method))
        throw new HttpError(405, "Method not allowed.");
      let path;
      try {
        path = decodeURIComponent(url.pathname);
      } catch {
        throw new HttpError(400, "Invalid URL.");
      }
      if (
        path.includes("\\") ||
        path.includes("\0") ||
        path.split("/").some((part) => part === ".." || part.startsWith("."))
      )
        throw new HttpError(404, "File not found.");
      if (path.startsWith("/uploads/")) {
        if (
          !(await sendFile(
            req,
            res,
            join(dataDir, "uploads"),
            path.slice("/uploads/".length),
            "public, max-age=31536000, immutable",
          ))
        )
          throw new HttpError(404, "Image not found.");
        return;
      }
      if (await sendFile(req, res, distDir, path.slice(1))) return;
      if (
        path.startsWith("/images/") &&
        (await sendFile(
          req,
          res,
          publicDir,
          path.slice(1),
          "public, max-age=3600",
        ))
      )
        return;
      if (extname(path)) throw new HttpError(404, "File not found.");
      if (await sendFile(req, res, distDir, "index.html")) return;
      throw new HttpError(
        503,
        "The local API is running. Build the website with npm run build, or use npm run dev for development.",
      );
    } catch (error) {
      if (res.headersSent || res.destroyed) return;
      if (error instanceof HttpError) {
        if (error.status === 429) res.setHeader("Retry-After", "60");
        return json(res, error.status, { error: error.message });
      }
      logger.error("Request failed:", error);
      return json(res, 500, {
        error: "The server could not complete the request. Please try again.",
      });
    }
  });
  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  server.keepAliveTimeout = 5_000;
  server.maxRequestsPerSocket = 1000;

  async function close() {
    if (closed) return;
    closed = true;
    if (server.listening)
      await new Promise((resolveClose, reject) =>
        server.close((error) => (error ? reject(error) : resolveClose())),
      );
    db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
    db.close();
  }
  return { server, db, close, dataDir };
}

export async function hasBuiltSite(distDir = join(ROOT, "dist")) {
  try {
    await access(join(distDir, "index.html"));
    return true;
  } catch {
    return false;
  }
}
