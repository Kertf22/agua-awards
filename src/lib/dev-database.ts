function targetsTestingDatabase() {
  const url = URL.parse(process.env.DATABASE_URL ?? "");
  return url?.pathname === "/testing" && (url.protocol === "postgres:" || url.protocol === "postgresql:");
}

/** Keep WhatsApp writes and the SQLite access panel local. */
export function isDevDatabase() {
  return process.env.NODE_ENV === "development" && targetsTestingDatabase();
}

/** Only the protected dev branch may opt into the testing database on Vercel. */
export function isDevPreviewDatabase() {
  return process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "dev" &&
    process.env.DEV_PREVIEW_ENABLED === "1" && targetsTestingDatabase();
}

/** Phone login and session-protected media are available locally and in the dev Preview. */
export function isDevParticipantDatabase() {
  return isDevDatabase() || isDevPreviewDatabase();
}
