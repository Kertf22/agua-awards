"use client";

import { useEffect, useState } from "react";
import { reactionChannel, reactions } from "@/lib/reactions";
import styles from "./remote.module.css";

export default function Remote() {
  const [channel, setChannel] = useState<ReturnType<typeof reactionChannel>>(null);
  const [message, setMessage] = useState("Preparando controle…");
  const [pending, setPending] = useState("");

  useEffect(() => {
    function connect() {
      const next = reactionChannel(location.hash.slice(1));
      setChannel(next);
      setMessage(next ? "Toque para reagir no telão" : "Escaneie o QR da apresentação para entrar");
    }
    connect();
    window.addEventListener("hashchange", connect);
    return () => window.removeEventListener("hashchange", connect);
  }, []);

  useEffect(() => () => {
    if (channel) void channel.socket.removeChannel(channel);
  }, [channel]);

  async function send(id: string) {
    if (!channel || pending) return;
    setPending(id);
    const cooldown = new Promise(resolve => setTimeout(resolve, 1000));
    const result = await channel.httpSend("reaction", { id }, { timeout: 4000 }).catch(() => null);
    setMessage(result?.success ? "Reação enviada!" : "Falha no envio. Tente de novo.");
    await cooldown;
    setPending("");
  }

  return (
    <section className={styles.remote}>
      <header>
        <strong>ÁGUA AWARDS</strong>
        <h1>Reações</h1>
        <p role="status">{message}</p>
      </header>
      <div className={styles.pad}>
        {reactions.map(({ id, emoji, label }) => (
          <button key={id} disabled={!channel || !!pending} data-active={pending === id}
            onClick={() => send(id)}>
            <span aria-hidden>{emoji}</span>{label}
          </button>
        ))}
      </div>
    </section>
  );
}
