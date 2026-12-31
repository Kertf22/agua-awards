import { ensureDatabase, getPool } from "@/lib/db";
import { createSeason, updateSeasonResults } from "./actions";
import { AdminDialog } from "./AdminDialog";
import styles from "./admin.module.css";

type Season = {
  id: string; name: string; active: boolean; categories: number; nominees: number;
  votes: number | null; results_at_local: string | null;
};

function ResultsField({ date }: { date?: string | null }) {
  return <label>Encerramento da votação e divulgação dos resultados <small>Horário de Maceió</small>
    <input type="datetime-local" name="resultsAt" defaultValue={date ?? ""} required />
  </label>;
}

function displayDate(value: string | null) {
  if (!value) return "Sem data definida";
  const [date, time] = value.split("T");
  return `${date.split("-").reverse().join("/")} às ${time}`;
}

export async function Seasons() {
  await ensureDatabase();
  const { rows } = await getPool().query<Season>(`
    SELECT s.id, s.name, s.active, count(DISTINCT c.id)::int AS categories, count(n.id)::int AS nominees,
      CASE WHEN s.results_at <= now() THEN COALESCE(sum(r.points), 0)::int END AS votes,
      to_char(s.results_at AT TIME ZONE 'America/Maceio', 'YYYY-MM-DD"T"HH24:MI') AS results_at_local
    FROM seasons s LEFT JOIN categories c ON c.season_id=s.id LEFT JOIN nominees n ON n.category_id=c.id LEFT JOIN nominee_scores r ON r.id=n.id
    GROUP BY s.id ORDER BY s.active DESC, s.created_at DESC`);
  return (
    <section aria-label="Temporadas">
      <div className={styles.toolbar}>
        <div className={styles.grow}><h2>Encerramento e divulgação</h2><small>Horário de Maceió</small></div>
        <AdminDialog variant="add" title="Nova temporada" label="Nova temporada" action={createSeason} confirm="Iniciar temporada" success="Temporada iniciada.">
          <label>Nome da temporada<input name="name" maxLength={80} required placeholder="Ex.: 2027" /></label>
          <ResultsField />
          <p>A nova temporada começa vazia. A atual será arquivada com suas categorias, indicações e votos.</p>
        </AdminDialog>
      </div>
      <ul className={`${styles.sheet} ${styles.list}`}>
        {rows.map(season => (
          <li key={season.id} className={styles.season}>
            <div className={styles.grow}>
              <strong>{season.name}</strong> <span className={styles.badge} data-active={season.active}>{season.active ? "Ativa" : "Arquivada"}</span>
              <small>{season.categories} {season.categories === 1 ? "categoria" : "categorias"} · {season.nominees} {season.nominees === 1 ? "indicação" : "indicações"}{season.votes !== null && ` · ${season.votes} pontos`}</small>
            </div>
            <div className={styles.date}><small>{season.votes === null ? "Divulgação" : "Divulgado"}</small>{displayDate(season.results_at_local)}</div>
            <AdminDialog variant="calendar" title="Encerramento e divulgação" label={`Alterar horário de ${season.name}`}
              action={updateSeasonResults} confirm="Alterar horário" success="Horário atualizado.">
              <input type="hidden" name="id" value={season.id} />
              <p>Temporada: <strong>{season.name}</strong></p>
              <ResultsField date={season.results_at_local} />
            </AdminDialog>
          </li>
        ))}
      </ul>
    </section>
  );
}
