"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { syncNarrations } from "./narration-actions";
import styles from "./admin.module.css";

/** Clips per request; the server already limits ElevenLabs to two at a time. */
const BATCH = 2;

/** Shows how much of the Wrapped narration is generated and generates the rest on demand. */
export function NarrationSync({ total, missing, configured }: { total: number; missing: string[]; configured: boolean }) {
  const router = useRouter();
  const [generated, setGenerated] = useState<number | null>(null);
  const [error, setError] = useState<string>();
  const running = generated !== null;
  const ready = total - missing.length + (generated ?? 0);

  async function sync() {
    setError(undefined);
    setGenerated(0);
    let count = 0;
    try {
      for (let i = 0; i < missing.length; i += BATCH) {
        const result = await syncNarrations(missing.slice(i, i + BATCH));
        count += result.done;
        setGenerated(count);
        if (result.error) {
          setError(result.error);
          break;
        }
      }
    } catch {
      setError("A sincronização foi interrompida. Tente de novo.");
    }
    setGenerated(null);
    router.refresh();
  }

  if (!total) return null;
  return (
    <section className={styles.narration} aria-live="polite">
      <div className={styles.grow}>
        <strong>Narração do Wrapped</strong>
        <small>
          {!configured
            ? "Configure ELEVENLABS_API_KEY para gerar a narração."
            : running
              ? `Gerando… ${ready} de ${total} áudios. Mantenha esta página aberta.`
              : missing.length
                ? `${ready} de ${total} áudios gerados. Os que faltam tocam só com legenda.`
                : `Todos os ${total} áudios estão gerados para as categorias e resultados atuais.`}
        </small>
        {running && <progress max={total} value={ready} />}
        {error && <p role="alert" className={styles.error}>{error}</p>}
      </div>
      {configured && missing.length > 0 && (
        <button type="button" className={styles.secondary} onClick={sync} disabled={running}>
          {running ? "Sincronizando…" : "Sincronizar áudios"}
        </button>
      )}
      {configured && !missing.length && <span className={styles.badge}>✓ Sincronizado</span>}
    </section>
  );
}
