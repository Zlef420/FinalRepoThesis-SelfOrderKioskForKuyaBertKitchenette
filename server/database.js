import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

export function openDatabase(dataDir) {
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(join(dataDir, "uploads"), { recursive: true });
  const db = new DatabaseSync(join(dataDir, "kiosk.sqlite"));
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA busy_timeout = 5000;
  `);
  const version = db.prepare("PRAGMA user_version").get().user_version;
  if (version > 1) {
    db.close();
    throw new Error(
      "The database was created by a newer kiosk version. Update the application before opening it.",
    );
  }
  if (version === 0) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('admin', 'cashier')),
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX sessions_user ON sessions(user_id);
      CREATE INDEX sessions_expiry ON sessions(expires_at);
      CREATE TABLE products (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        price INTEGER NOT NULL CHECK(price >= 0),
        image TEXT NOT NULL DEFAULT '',
        available INTEGER NOT NULL DEFAULT 1 CHECK(available IN (0, 1)),
        deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0, 1)),
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE ads (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        image TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE daily_sequences (
        business_date TEXT PRIMARY KEY,
        last_number INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE orders (
        id TEXT PRIMARY KEY,
        request_id TEXT NOT NULL UNIQUE,
        request_hash TEXT NOT NULL,
        number INTEGER NOT NULL,
        business_date TEXT NOT NULL,
        created_at TEXT NOT NULL,
        dining_option TEXT NOT NULL CHECK(dining_option IN ('Dine In', 'Take Out')),
        notes TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Waiting' CHECK(status IN ('Waiting', 'In Progress', 'Done', 'Cancelled')),
        payment_status TEXT NOT NULL DEFAULT 'Pending' CHECK(payment_status IN ('Pending', 'Paid', 'Cancelled')),
        total INTEGER NOT NULL CHECK(total >= 0),
        receipt_token TEXT NOT NULL UNIQUE,
        UNIQUE(business_date, number)
      ) STRICT;
      CREATE INDEX orders_date ON orders(business_date, created_at);
      CREATE TABLE order_items (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id),
        product_id TEXT NOT NULL REFERENCES products(id),
        name TEXT NOT NULL,
        price INTEGER NOT NULL CHECK(price >= 0),
        quantity INTEGER NOT NULL CHECK(quantity > 0),
        subtotal INTEGER NOT NULL CHECK(subtotal = price * quantity),
        prepared INTEGER NOT NULL DEFAULT 0 CHECK(prepared IN (0, 1))
      ) STRICT;
      CREATE INDEX order_items_order ON order_items(order_id);
      CREATE TABLE item_requests (
        request_id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL REFERENCES orders(id),
        request_hash TEXT NOT NULL
      ) STRICT;
      CREATE TABLE payments (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL UNIQUE REFERENCES orders(id),
        amount INTEGER NOT NULL CHECK(amount >= 0),
        tendered INTEGER NOT NULL CHECK(tendered >= amount),
        change INTEGER NOT NULL CHECK(change = tendered - amount),
        method TEXT NOT NULL CHECK(method = 'Cash'),
        created_at TEXT NOT NULL,
        cashier_id TEXT NOT NULL
      ) STRICT;
      PRAGMA user_version = 1;
      COMMIT;
    `);
  }
  return db;
}

// Keep all transaction callbacks synchronous: no other request can enter halfway through a sale.
export function transaction(db, callback) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = callback();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
