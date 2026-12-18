import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Droplet } from "@/components/Droplet";
import "./globals.css";
import { currentUser } from "@/lib/user";
import { enter } from "./user-actions";

const body = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Água Awards — Premiação do Grupo",
  description:
    "Vote em frases, pessoas, figurinhas e outras indicações do grupo.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${body.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-foam text-ink">
        <Suspense fallback={<p className="m-auto p-6" role="status">Carregando…</p>}>
          <SessionLayout>{children}</SessionLayout>
        </Suspense>
      </body>
    </html>
  );
}

async function SessionLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  return (
    <>
      {!user ? <main className="m-auto w-full max-w-md px-6 py-16"><h1 className="font-display text-4xl font-semibold">Bem-vindo ao Água Awards</h1><p className="mt-3 text-ink/70">Digite seu nome para entrar e participar.</p><form action={enter} className="mt-8 flex flex-col gap-4"><label htmlFor="name" className="font-semibold">Seu nome</label><input id="name" name="name" required maxLength={60} autoComplete="name" className="rounded-xl border border-ink/20 bg-white px-4 py-3" /><button className="rounded-xl bg-abyss px-4 py-3 font-semibold text-foam">Entrar</button></form></main> : <><header className="sticky top-0 z-40 border-b border-ink/10 bg-foam">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:gap-x-6 sm:px-6 sm:py-3">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-abyss">
                <Droplet className="size-5 text-aqua" />
              </span>
              <span className="font-display text-[17px] font-semibold tracking-tight">
                Água Awards
              </span>
            </Link>
            <div className="contents sm:ml-auto sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:gap-2">
              <span className="ml-auto max-w-[45%] truncate rounded-full bg-white px-3 py-2 text-xs font-medium text-ink/70 sm:ml-0 sm:max-w-48" title="Usuário conectado">Conectado: <strong className="text-ink">{user.name}</strong></span>
            <nav aria-label="Navegação principal" className="-mx-2 flex w-full items-center gap-1 overflow-x-auto text-[13px] font-medium sm:mx-0 sm:w-auto sm:gap-1.5 sm:text-sm">
              <Link
                href="/"
                className="flex min-h-11 shrink-0 items-center rounded-full px-3 text-ink/70 transition hover:bg-white hover:text-ink"
              >
                Categorias
              </Link>
              <Link
                href="/ranking"
                className="flex min-h-11 shrink-0 items-center rounded-full px-3 text-ink/70 transition hover:bg-white hover:text-ink"
              >
                Ranking
              </Link>
              <Link
                href="/categorias/nova"
                className="flex min-h-11 shrink-0 items-center rounded-full px-3 text-ink/70 transition hover:bg-white hover:text-ink"
              >
                Nova categoria
              </Link>
            </nav>
            </div>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="bg-abyss text-foam">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-8 gap-y-2 px-4 py-8 sm:px-6">
            <p className="flex items-center gap-2.5 text-sm">
              <Droplet className="size-5 text-aqua" />
              <span className="font-display text-[13px] font-semibold tracking-tight">
                Água Awards
              </span>
              
            </p>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-foam/50">
              Temporada 01
            </p>
          </div>
        </footer></>}
    </>
  );
}
