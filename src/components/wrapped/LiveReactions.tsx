"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useState, type CSSProperties } from "react";
import { reactionChannel, reactions } from "@/lib/reactions";
import styles from "./live.module.css";

type Effect = { key: number; emoji: string; tomato: boolean; style: CSSProperties };

export function LiveReactions({ started }: { started: boolean }) {
  const [invite, setInvite] = useState("");
  const [openFor, setOpenFor] = useState<boolean | null>(false);
  const expanded = openFor === started;
  const [effects, setEffects] = useState<Effect[]>([]);

  useEffect(() => {
    const room = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    const channel = reactionChannel(room);
    if (!channel) return;
    let active = true;
    let sequence = 0;
    channel.on("broadcast", { event: "reaction" }, ({ payload }) => {
      const reaction = reactions.find(item => item.id === payload?.id);
      if (!active || !reaction) return;
      const tomato = reaction.id === "tomate";
      const effect = {
        key: ++sequence, emoji: reaction.emoji, tomato,
        style: {
          left: `${tomato ? 15 + Math.random() * 70 : 6 + Math.random() * 88}%`,
          top: `${tomato ? 22 + Math.random() * 53 : 93}%`,
          "--from": Math.random() < .5 ? "-110vw" : "110vw",
          "--tilt": `${Math.random() * 50 - 25}deg`,
        },
      };
      setEffects(list => [...list.slice(-39), effect]);
    }).subscribe(status => {
      if (active) setInvite(status === "SUBSCRIBED" ? `${location.origin}/reacoes#${room}` : "");
    });
    return () => {
      active = false;
      void channel.socket.removeChannel(channel);
    };
  }, []);

  return (
    <>
      {invite && (
        <aside className={styles.invite}>
          <button type="button" aria-expanded={expanded} onClick={() => setOpenFor(expanded ? null : started)}>
            Reagir pelo celular
          </button>
          {expanded && <a href={invite} target="_blank" rel="noreferrer">
            <QRCodeSVG value={invite} size={176} marginSize={4} title="Abrir controle de reações" />
          </a>}
        </aside>
      )}
      <div aria-hidden className={styles.layer}>
        {effects.map(({ key, emoji, tomato, style }) => (
          <div key={key} className={tomato ? styles.throw : styles.float} style={style}
            onAnimationEnd={event => {
              if (event.target === event.currentTarget) setEffects(list => list.filter(item => item.key !== key));
            }}>
            <span>{emoji}</span>
            {tomato && <svg viewBox="0 0 200 200" fill="#d92715">
              <path d="M76 58Q93 72 102 16Q106 60 120 56L158 31Q126 75 149 77L190 70Q135 98 157 110L182 133Q139 116 131 141L126 181Q115 144 101 156Q88 178 85 136Q69 123 33 159Q66 115 47 112L8 96Q73 94 47 69L26 37Z"/>
              <circle cx="101" cy="101" r="44" fill="#ef4022"/>
              <circle cx="86" cy="85" r="17" fill="#ff6940"/>
              <path stroke="#ffcc68" strokeWidth="5" strokeLinecap="round" d="M76 88l4 3m15-14l3 5m16 32l4-3m-24 14l3-4"/>
              <circle cx="27" cy="66" r="6"/><circle cx="160" cy="154" r="8"/>
              <circle cx="139" cy="25" r="5"/><circle cx="50" cy="171" r="4"/>
            </svg>}
          </div>
        ))}
      </div>
    </>
  );
}
