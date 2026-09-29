import { access } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { openDatabase, transaction } from "./database.js";
import { accountEmail, hashPassword, validatePassword } from "./security.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function resetAdminPassword({
  email,
  password,
  dataDir = process.env.KIOSK_DATA_DIR || join(ROOT, "data"),
}) {
  const directory = resolve(dataDir);
  try {
    await access(join(directory, "kiosk.sqlite"));
  } catch {
    throw new Error(
      "No kiosk database was found. Check KIOSK_DATA_DIR or complete initial setup first.",
    );
  }
  const normalizedEmail = accountEmail(email);
  const db = openDatabase(directory);
  try {
    const admin = db
      .prepare("SELECT id FROM users WHERE email = ? AND role = 'admin'")
      .get(normalizedEmail);
    if (!admin)
      throw new Error("No existing administrator account matches that email.");
    const passwordHash = await hashPassword(validatePassword(password));
    transaction(db, () => {
      const result = db
        .prepare(
          "UPDATE users SET password_hash = ? WHERE id = ? AND role = 'admin'",
        )
        .run(passwordHash, admin.id);
      if (!result.changes)
        throw new Error(
          "The administrator account was removed. Nothing was reset.",
        );
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(admin.id);
    });
  } finally {
    db.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help")) {
    console.log("Usage: npm run reset:admin -- owner@example.com");
    console.log(
      "Enter a new password when prompted. KIOSK_DATA_DIR selects the existing database.",
    );
    console.log(
      "For a noninteractive reset, set KIOSK_RESET_PASSWORD in the process environment.",
    );
    return;
  }
  if (args.length > 1)
    throw new Error(
      "Pass only the administrator email. Passwords must not be passed on the command line.",
    );
  let email = args[0];
  let password = process.env.KIOSK_RESET_PASSWORD;
  // Remove the inherited secret once copied; never print it or write it to disk.
  delete process.env.KIOSK_RESET_PASSWORD;
  if (!email || !password) {
    if (!process.stdin.isTTY || !process.stdout.isTTY)
      throw new Error(
        "An interactive terminal is required, or provide an email argument and KIOSK_RESET_PASSWORD.",
      );
    let muted = false;
    const output = new Writable({
      write(chunk, encoding, callback) {
        if (!muted) process.stdout.write(chunk, encoding);
        callback();
      },
    });
    const prompt = createInterface({
      input: process.stdin,
      output,
      terminal: true,
    });
    try {
      if (!email) email = await prompt.question("Administrator email: ");
      if (!password) {
        muted = true;
        process.stdout.write(
          "New password (at least 10 characters; input hidden): ",
        );
        password = await prompt.question("");
        process.stdout.write("\nConfirm new password: ");
        const confirmation = await prompt.question("");
        process.stdout.write("\n");
        if (password !== confirmation)
          throw new Error("The passwords do not match. Nothing was reset.");
      }
    } finally {
      muted = false;
      prompt.close();
    }
  }
  await resetAdminPassword({ email, password });
  console.log(
    "Administrator password reset. Existing sessions were signed out; sign in with the new password.",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
