"use client";

import { createContext, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { AdminIcon } from "./AdminIcon";
import styles from "./admin.module.css";

const Announce = createContext<(text: string) => void>(() => {});

export function AdminWorkspace({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<{ text: string }>();
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 3500);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <Announce.Provider value={text => setNotice({ text })}>
      {children}
      <div role="status" className={styles.notice}>{notice?.text}</div>
    </Announce.Provider>
  );
}

type DialogProps = {
  title: string;
  label: string;
  confirm: string;
  success: string;
  variant: "add" | "edit" | "remove" | "grant" | "revoke" | "calendar";
  action: (data: FormData) => Promise<string | void>;
  children: ReactNode;
};

export function AdminDialog({ title, label, confirm, success, variant, action, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const announce = useContext(Announce);
  const heading = useId();
  const destructive = variant === "remove" || variant === "revoke";
  const iconOnly = variant === "remove" || variant === "edit";
  const trigger = iconOnly ? styles.iconButton : variant === "add" ? styles.primary : styles.secondary;

  return (
    <>
      <button type="button" className={trigger} data-danger={destructive || undefined} title={label} aria-label={label}
        onClick={() => { setError(""); ref.current?.showModal(); }}>
        {variant !== "grant" && variant !== "revoke" && <AdminIcon name={variant} />}
        {!iconOnly && (variant === "add" ? title : confirm)}
      </button>
      <dialog ref={ref} className={styles.dialog} aria-labelledby={heading}
        onCancel={event => { if (pending) event.preventDefault(); }} onClose={() => ref.current?.querySelector("form")?.reset()}>
        <header>
          <h3 id={heading}>{title}</h3>
          <button className={styles.iconButton} type="button" aria-label="Fechar" disabled={pending} onClick={() => ref.current?.close()}><AdminIcon name="close" /></button>
        </header>
        <form onSubmit={event => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          setError("");
          startTransition(async () => {
            try {
              const message = await action(data);
              if (message) return setError(message);
              ref.current?.close();
              announce(success);
            } catch {
              setError("Não foi possível confirmar a alteração. Atualize a página e confira os dados.");
            }
          });
        }}>
          {children}
          {error && <p role="alert" className={styles.error}>{error}</p>}
          <footer>
            <button type="button" disabled={pending} className={styles.secondary} onClick={() => ref.current?.close()}>Cancelar</button>
            <button type="submit" disabled={pending} data-danger={destructive || undefined} className={styles.primary}>
              {pending ? "Salvando…" : confirm}
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
