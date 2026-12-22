/** Check the configured target before connecting. Queries also guard the live database. */
export function isDevDatabase() {
  if (process.env.NODE_ENV !== "development" || !process.env.DATABASE_URL) return false;
  const url = URL.parse(process.env.DATABASE_URL);
  return url?.pathname === "/testing" && (url.protocol === "postgres:" || url.protocol === "postgresql:");
}
