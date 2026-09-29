# Moving a Supabase menu to the local installation

The new database starts empty. No old cloud records have been copied, deleted, or modified by this change. Old Supabase configuration files, if retained in the repository, are historical material and are not required to run the app.

## Preserve the originals first

If your Supabase project is still accessible, export its tables and download the actual product/advertisement image files using your existing Supabase access. Keep those exports unchanged in a private backup. If the project is paused or inaccessible, the new local app cannot recover data it cannot access; you can start by entering the real menu manually.

The importer accepts a **JSON array from `product_details`** using either the `prdct_*` fields used by the old application or the older `prod_*` fields previously documented in this repository:

| Meaning      | Old application field | Older documented field |
| ------------ | --------------------- | ---------------------- |
| Name         | `prdct_name`          | `prod_name`            |
| Peso price   | `prdct_price`         | `prod_price`           |
| Description  | `prdct_dscrpt`        | `prod_description`     |
| Category     | `prdct_categ`         | `prod_category`        |
| Image        | `prdct_imgurl`        | `prod_img`             |
| Availability | `is_available`        | `is_available`         |

Prices in these exports are **pesos**, not centavos. For example, `"85.50"` becomes 8,550 centavos. More than two decimal places, invalid amounts, duplicate names, and malformed rows are rejected before importing. Products with no availability flag start unavailable so staff can review them. A missing category becomes `Other`.

## Preview without changing anything

From the project folder:

```powershell
npm run import:menu -- 'C:\Backups\product_details.json'
```

This validates the file and prints the products, converted prices, availability, and image warnings. It does not contact the server or change any database. Fix all reported validation errors in a **copy** of the export before proceeding.

Remote image URLs are omitted because they would fail without internet. The importer does not download URLs or connect to Supabase. Only local `/images/...` or `/uploads/...` JPG, PNG, and WebP paths are retained; you must ensure those files exist. For old hosted images, upload the saved files through the admin menu after import.

## Apply the reviewed menu

Start the local server, complete its first administrator setup, and run the importer **on the server computer**. It only accepts loopback server addresses. Do this before opening for service, without another administrator simultaneously editing the menu.

Use a password prompt so the password is not typed into your terminal history:

```powershell
$menuCredential = Get-Credential -Message 'Local kiosk administrator account'
$env:KIOSK_IMPORT_PASSWORD = $menuCredential.GetNetworkCredential().Password
try {
  npm run import:menu -- 'C:\Backups\product_details.json' --apply --email $menuCredential.UserName
} finally {
  Remove-Item Env:KIOSK_IMPORT_PASSWORD
  $menuCredential = $null
}
```

If the server uses another port, add `--server http://127.0.0.1:PORT`. The importer authenticates as the local administrator; no old Supabase password or key is used.

The importer creates products one at a time and stops on an error, reporting how many were created. It is **not an all-or-nothing batch transaction**. Rerunning the same reviewed file skips products whose name and all imported values already match exactly. A same-name product with different values stops the import before writes; resolve the conflict in the admin page. Do not edit the menu between a partial import and its retry unless you also resolve those differences.

Verify the imported menu, totals, availability, and image display on a kiosk. Place a real test order and check cashier handling before using the system for service. Take a full local backup afterward.

## What is not imported

- **Accounts:** create new staff accounts with new passwords. The old schema documented plaintext passwords; do not copy those passwords into the new system or store them in migration notes.
- **Orders and payments:** preserve old exports for your records. Their old table shapes and payment states need a separate reviewed conversion; this importer makes no claim to reconcile them.
- **Product IDs:** new local IDs are assigned. The menu importer does not preserve old foreign-key links.
- **Advertisements and hosted files:** add advertisements and upload locally saved images in the admin screen.

Do not delete the old Supabase project or its exports merely because the new menu appears. Retire it only after you have independently verified and backed up all records you need.
