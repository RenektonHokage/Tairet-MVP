/**
 * Private administrative preflight for events.metadata.publicProfileV1.
 * Reads JSON from stdin. Prints field paths only and never contacts the database.
 */
import { readFileSync } from "node:fs";
import { eventProfileEditorialInput } from "../src/schemas/eventPublicProfile";

function check(): void {
  let input: unknown;
  try {
    input = JSON.parse(readFileSync(0, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    throw new Error("Se requiere un objeto JSON válido por entrada estándar.");
  }
  const result = eventProfileEditorialInput.safeParse(input);
  if (!result.success) {
    for (const issue of result.error.issues) {
      process.stderr.write((issue.path.join(".") || "publicProfileV1") + " · " + issue.code + "\n");
    }
    process.exitCode = 1;
    return;
  }
  process.stdout.write("publicProfileV1 válido\n");
}
try { check(); }
catch (err) {
  process.stderr.write((err instanceof Error ? err.message : "JSON inválido") + "\n");
  process.exitCode = 1;
}
