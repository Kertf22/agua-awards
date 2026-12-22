import pg from "pg";
import { loadDatabaseUrl } from "./database-url.mjs";

const pool = new pg.Pool({
  connectionString: loadDatabaseUrl(),
  max: 1,
});

try {
  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name IN ('categories', 'nominees')
     ORDER BY table_name`,
  );
  console.log("Tabelas:", tables.rows.map((r) => r.table_name).join(", ") || "(nenhuma)");

  if (tables.rowCount > 0) {
    const counts = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM categories) AS categories,
         (SELECT COUNT(*) FROM nominees) AS nominees,
         (SELECT COALESCE(SUM(votes),0) FROM nominees) AS votes`,
    );
    console.log("Contagens:", counts.rows[0]);

    const leader = await pool.query(
      `SELECT title, votes FROM nominees ORDER BY votes DESC, created_at ASC LIMIT 1`,
    );
    if (leader.rows[0]) console.log("Líder geral:", leader.rows[0]);
  }
} finally {
  await pool.end();
}
