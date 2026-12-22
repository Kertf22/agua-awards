export function loadDatabaseUrl() {
  const mode = process.env.NODE_ENV ?? "development";
  if (mode !== "development" && mode !== "production") {
    throw new Error("Use NODE_ENV=development ou NODE_ENV=production.");
  }
  const file = `.env.${mode}.local`;
  if (!process.env.DATABASE_URL) {
    throw new Error(`Defina DATABASE_URL no ambiente ou em ${file}.`);
  }
  return process.env.DATABASE_URL;
}
