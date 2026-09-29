import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const field = (row, current, older) => row[current] ?? row[older];

export function pesosToCentavos(value) {
  const text = String(value ?? "").trim();
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) {
    throw new Error(
      "Price must be a nonnegative peso amount with at most two decimal places.",
    );
  }
  const [pesos, fraction = ""] = text.split(".");
  const amount = Number(pesos) * 100 + Number(fraction.padEnd(2, "0"));
  if (amount > 1000000000)
    throw new Error("Price is outside the supported range.");
  return amount;
}

function textField(value, label, max, required = false) {
  if (value != null && typeof value !== "string")
    throw new Error(`${label} must be text.`);
  const result = (value ?? "").trim();
  if ((required && !result) || result.length > max)
    throw new Error(
      `${label} must contain ${required ? "1" : "0"}–${max} characters.`,
    );
  return result;
}

export function normalizeExport(rows) {
  if (!Array.isArray(rows))
    throw new Error("Expected a JSON array exported from product_details.");
  if (rows.length > 10000)
    throw new Error("Import at most 10,000 products at a time.");
  const warnings = [];
  const names = new Set();
  const products = rows.map((row, index) => {
    try {
      if (!row || typeof row !== "object" || Array.isArray(row))
        throw new Error("Expected a product object.");
      const name = textField(
        field(row, "prdct_name", "prod_name"),
        "Name",
        120,
        true,
      );
      const key = name.toLocaleLowerCase("en-US");
      if (names.has(key))
        throw new Error(
          `Duplicate product name: ${name}. Rename duplicates before importing.`,
        );
      names.add(key);
      let image = textField(
        field(row, "prdct_imgurl", "prod_img"),
        "Image",
        2000,
      );
      if (
        image &&
        (image.length > 300 ||
          !/^\/(?:images|uploads)\/[a-zA-Z0-9_/-]+\.(?:png|jpe?g|webp)$/i.test(
            image,
          ) ||
          image
            .slice(1)
            .split("/")
            .some((part) => !part))
      ) {
        warnings.push(
          `Row ${index + 1}: image omitted; upload its saved image through the local admin page.`,
        );
        image = "";
      }
      if (row.is_available != null && typeof row.is_available !== "boolean")
        throw new Error("is_available must be true or false.");
      return {
        name,
        description: textField(
          field(row, "prdct_dscrpt", "prod_description"),
          "Description",
          1000,
        ),
        category:
          textField(
            field(row, "prdct_categ", "prod_category"),
            "Category",
            80,
          ) || "Other",
        price: pesosToCentavos(field(row, "prdct_price", "prod_price")),
        image,
        available: row.is_available ?? false,
      };
    } catch (error) {
      throw new Error(`Row ${index + 1}: ${error.message}`);
    }
  });
  return { products, warnings };
}

export function localServerUrl(input) {
  const url = new URL(input);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error(
      "Server must be a loopback origin such as http://127.0.0.1:3001. Run this importer on the server computer.",
    );
  }
  return url.origin;
}

function sameProduct(left, right) {
  return [
    "name",
    "description",
    "category",
    "price",
    "image",
    "available",
  ].every((key) => left[key] === right[key]);
}

export async function importProducts({
  products,
  server,
  email,
  password,
  log = console.log,
}) {
  const origin = localServerUrl(server);
  let cookie;
  let created = 0;
  let skipped = 0;
  async function request(path, body) {
    const response = await fetch(`${origin}/api${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        ...(cookie ? { Cookie: cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error || `Request failed (${response.status}).`);
    if (response.headers.get("set-cookie"))
      cookie = response.headers.get("set-cookie").split(";")[0];
    return data;
  }
  try {
    const { user } = await request("/auth/login", { email, password });
    if (user.role !== "admin")
      throw new Error("Use an administrator account to import products.");
    const existing = await request("/products");
    // Validate all collisions before writing the first product.
    const pending = products.filter((product) => {
      const matches = existing.filter(
        (item) =>
          item.name.toLocaleLowerCase("en-US") ===
          product.name.toLocaleLowerCase("en-US"),
      );
      if (!matches.length) return true;
      if (matches.length === 1 && sameProduct(matches[0], product)) {
        skipped++;
        return false;
      }
      throw new Error(
        `Existing product conflicts with "${product.name}". Resolve it in the admin page before importing.`,
      );
    });
    for (const product of pending) {
      await request("/products", product);
      created++;
      log(`Imported ${created}/${pending.length}: ${product.name}`);
    }
    return { created, skipped };
  } catch (error) {
    throw new Error(
      `${error.message} Created ${created} product(s) before stopping. Rerunning skips exact existing matches.`,
    );
  } finally {
    if (cookie) await request("/auth/logout", {}).catch(() => {});
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes("--help")) {
    console.log(
      "Usage: npm run import:menu -- export.json [--apply --email admin@example.com] [--server http://127.0.0.1:3001]",
    );
    console.log(
      "Default: validate and preview only. For --apply, set KIOSK_IMPORT_PASSWORD in this terminal. Legacy prices are pesos.",
    );
    return;
  }
  const filename = args.shift();
  const options = { apply: false, server: "http://127.0.0.1:3001" };
  while (args.length) {
    const arg = args.shift();
    if (arg === "--apply") options.apply = true;
    else if (
      ["--server", "--email"].includes(arg) &&
      args[0] &&
      !args[0].startsWith("--")
    )
      options[arg.slice(2)] = args.shift();
    else throw new Error(`Unknown or incomplete argument: ${arg}`);
  }
  localServerUrl(options.server);
  const { products, warnings } = normalizeExport(
    JSON.parse(
      (await readFile(resolve(filename), "utf8")).replace(/^\uFEFF/, ""),
    ),
  );
  for (const warning of warnings) console.warn(warning);
  console.table(
    products.map(({ name, category, price, available }) => ({
      name,
      category,
      pesos: (price / 100).toFixed(2),
      available,
    })),
  );
  if (!options.apply) {
    console.log(
      `Dry run: ${products.length} valid product(s). No database was changed.`,
    );
    return;
  }
  if (!options.email || !process.env.KIOSK_IMPORT_PASSWORD)
    throw new Error(
      "--apply requires --email and the KIOSK_IMPORT_PASSWORD environment variable.",
    );
  const result = await importProducts({
    products,
    server: options.server,
    email: options.email,
    password: process.env.KIOSK_IMPORT_PASSWORD,
  });
  console.log(
    `Done: ${result.created} imported; ${result.skipped} exact existing match(es) skipped.`,
  );
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
