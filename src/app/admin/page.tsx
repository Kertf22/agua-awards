import { RefreshAtClose } from "@/components/RefreshAtClose";
import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import { isDevParticipantDatabase } from "@/lib/dev-database";
import { getPool, readDatabase } from "@/lib/db";
import { narrationStatus } from "@/lib/wrapped-server";
import { login, logout } from "./actions";
import { AdminWorkspace } from "./AdminDialog";
import { AdminIcon } from "./AdminIcon";
import { Categories } from "./Categories";
import { NarrationSync } from "./NarrationSync";
import { ParticipantSection } from "./ParticipantSection";
import { Seasons } from "./Seasons";
import styles from "./admin.module.css";

export const instant = false;

const sections = [
  { id: "categorias", label: "Categorias", icon: "categories", href: "/admin" },
  { id: "temporadas", label: "Temporadas", icon: "calendar", href: "/admin?secao=temporadas" },
  { id: "participantes", label: "Participantes", icon: "people", href: "/admin?secao=participantes" },
] as const;

async function ActiveCategories() {
  const db = await readDatabase();
  const { rows } = await getPool().query<{ name: string }>("SELECT name FROM seasons WHERE active");
  return <>
    {!db.resultsVisible && db.resultsAt && <RefreshAtClose deadline={db.resultsAt.getTime()} />}
    <Categories season={rows[0]?.name} categories={db.categories} nominees={db.nominees} resultsVisible={db.resultsVisible} />
  </>;
}

async function WrappedNarration() {
  const { total, missing } = await narrationStatus();
  return <NarrationSync total={total} missing={missing} configured={Boolean(process.env.ELEVENLABS_API_KEY)} />;
}

export default async function AdminPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const dev = isDevParticipantDatabase();
  const tabs = sections.filter(tab => dev || tab.id !== "participantes");
  const active = tabs.find(tab => tab.id === params.secao) ?? sections[0];
  if (!(await isAdmin())) {
    return (
      <div className={`${styles.admin} ${styles.login}`}>
        <div className={styles.eyebrow}>Água Awards{dev && " · DEV"}</div>
        <h1>Administração</h1>
        <form action={login}>
          <input type="hidden" name="secao" value={active.id} />
          <label>Usuário<input name="username" autoComplete="username" required /></label>
          <label>Senha<input name="password" type="password" autoComplete="current-password" required /></label>
          {params.erro === "login" && <p role="alert" className={styles.error}>Usuário ou senha inválidos.</p>}
          <button className={styles.primary}>Entrar</button>
        </form>
      </div>
    );
  }
  return (
    <div className={styles.admin}>
      <header className={styles.heading}>
        <h1>Administração</h1>
        {dev && <span className={styles.dev}>DEV</span>}
        <Link href="/admin/wrapped" className={styles.quiet}>▶ Assistir ao Wrapped</Link>
        <form action={logout}><button className={styles.quiet} title="Encerrar apenas a sessão administrativa">Sair do painel</button></form>
      </header>
      <WrappedNarration />
      <nav aria-label="Administração" className={styles.tabs}>
        {tabs.map(tab => (
          <Link key={tab.id} href={tab.href} aria-current={active.id === tab.id ? "page" : undefined}>
            <AdminIcon name={tab.icon} />{tab.label}
          </Link>
        ))}
      </nav>
      <AdminWorkspace key={active.id}>
        {active.id === "participantes" ? <ParticipantSection /> : active.id === "temporadas" ? <Seasons /> : <ActiveCategories />}
      </AdminWorkspace>
    </div>
  );
}
