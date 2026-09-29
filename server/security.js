import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);
const SESSION_SECONDS = 12 * 60 * 60;
const COOKIE = "kiosk_session";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const sha256 = (value) =>
  createHash("sha256").update(value).digest("hex");

export function accountEmail(value) {
  if (typeof value !== "string" || value.length > 254)
    throw new HttpError(400, "Enter a valid email address.");
  const email = value.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new HttpError(400, "Enter a valid email address.");
  return email;
}

export function validatePassword(value) {
  if (typeof value !== "string" || value.length < 10 || value.length > 200) {
    throw new HttpError(
      400,
      "Passwords must contain between 10 and 200 characters.",
    );
  }
  return value;
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return `scrypt$32768$${salt}$${key.toString("hex")}`;
}

export async function verifyPassword(password, encoded) {
  const [, cost, salt, hash] = encoded.split("$");
  const expected = Buffer.from(hash, "hex");
  const key = await deriveKey(password, salt, 64, {
    N: Number(cost),
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  return expected.length === key.length && timingSafeEqual(key, expected);
}

export function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

function sessionToken(req) {
  const token = String(req.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export function getUser(db, req) {
  const token = sessionToken(req);
  if (!token) return null;
  return (
    db
      .prepare(
        `SELECT users.* FROM users JOIN sessions ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?`,
      )
      .get(sha256(token), Date.now()) || null
  );
}

export function revokeCurrentSession(db, req) {
  const token = sessionToken(req);
  if (token)
    db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256(token));
}

export function setSession(db, req, res, userId) {
  revokeCurrentSession(db, req);
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
  const token = randomBytes(32).toString("hex");
  db.prepare(
    "INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)",
  ).run(sha256(token), userId, Date.now() + SESSION_SECONDS * 1000);
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_SECONDS}${req.socket.encrypted ? "; Secure" : ""}`,
  );
}

export function clearSession(res) {
  res.setHeader(
    "Set-Cookie",
    `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`,
  );
}

export function requireRole(db, req, role = "staff") {
  const user = getUser(db, req);
  if (!user) throw new HttpError(401, "Sign in to continue.");
  if (role === "admin" && user.role !== "admin")
    throw new HttpError(403, "An administrator account is required.");
  return user;
}

export function isLocalSetupRequest(req) {
  const address = req.socket.remoteAddress;
  const hostname = new URL(`http://${req.headers.host}`).hostname;
  return (
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(hostname)
  );
}

export function validateOrigin(req) {
  if (req.headers["sec-fetch-site"] === "cross-site")
    throw new HttpError(403, "Use the kiosk website to make this request.");
  if (req.headers.origin) {
    const origin = `${req.socket.encrypted ? "https" : "http"}://${req.headers.host}`;
    if (req.headers.origin !== origin)
      throw new HttpError(403, "Requests must come from this kiosk website.");
  }
}

export function createRateLimiter() {
  const attempts = new Map();
  return (key, limit, windowMs) => {
    const now = Date.now();
    if (attempts.size > 10000) {
      for (const [entry, value] of attempts)
        if (value.until <= now) attempts.delete(entry);
      if (attempts.size > 10000)
        throw new HttpError(429, "Too many requests. Please try again later.");
    }
    let record = attempts.get(key);
    if (!record || record.until <= now) {
      record = { count: 0, until: now + windowMs };
      attempts.set(key, record);
    }
    record.count += 1;
    if (record.count > limit)
      throw new HttpError(429, "Too many attempts. Please try again later.");
  };
}
