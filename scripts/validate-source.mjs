import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const htmlFiles = ["index.html", "pod.html", "customise.html", "account.html", "admin.html", "about.html", "services.html", "contact.html"];
const checks = ["worker-next.js"];
let failures = 0;

function checkJavaScript(label, source, module = false) {
  let result;
  if (module) {
    result = spawnSync(process.execPath, ["--check", "--input-type=module"], { input: source, encoding: "utf8" });
  } else {
    const file = join(tmpdir(), "primeconnect-check-" + process.pid + "-" + Math.random().toString(16).slice(2) + ".js");
    writeFileSync(file, source, "utf8");
    result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    unlinkSync(file);
  }
  if (result.status !== 0) {
    failures++;
    console.error("\nFAIL JavaScript syntax: " + label);
    console.error(result.stderr || result.stdout);
  } else console.log("PASS JavaScript syntax: " + label);
}

for (const file of checks) checkJavaScript(file, readFileSync(file, "utf8"), true);
const workerSource = readFileSync("worker-next.js", "utf8");
const workerSafetyChecks = [
  ["public order rate limit", workerSource.includes('sha256("public-order|"')],
  ["public order payload size limit", workerSource.includes("rawBody.length > 20000")],
  ["public order server-side zero pricing", workerSource.includes("const unitPrice = 0")],
  ["public order mobile validation", workerSource.includes("/^\\d{10}$/")]
];
for (const [label, passed] of workerSafetyChecks) {
  if (passed) console.log("PASS Worker safety invariant: " + label);
  else { failures++; console.error("FAIL Worker safety invariant: " + label); }
}

for (const file of htmlFiles) {
  const html = readFileSync(file, "utf8");
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  let inlineIndex = 0;
  for (const match of scripts) {
    if (/\bsrc\s*=/.test(match[1]) || !match[2].trim()) continue;
    inlineIndex++;
    checkJavaScript(file + " inline script " + inlineIndex, match[2]);
  }
  console.log("Scanned " + inlineIndex + " inline script(s) in " + file);
}

for (const file of ["migrations/001_customer_accounts_cart.sql", "migrations/002_admin_product_records.sql", "migrations/003_payment_verification_audit.sql", "migrations/004_login_rate_limits.sql", "migrations/005_order_price_quotes.sql"]) {
  try { readFileSync(file, "utf8"); console.log("PASS migration present: " + file); }
  catch { failures++; console.error("FAIL migration missing: " + file); }
}

if (failures) { console.error("\nSource validation failed: " + failures + " check(s)."); process.exit(1); }
console.log("\nAll PrimeConnect source syntax and migration-presence checks passed.");
