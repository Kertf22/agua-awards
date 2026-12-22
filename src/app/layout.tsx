import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Droplet } from "@/components/Droplet";
import { RealtimeUpdates } from "@/components/RealtimeUpdates";
import "./globals.css";
import { currentProfile } from "@/lib/user";
import { isDevDatabase } from "@/lib/dev-database";
import { ParticipantForm } from "@/components/ParticipantForm";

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
        <RealtimeUpdates />
        <Suspense fallback={<p className="m-auto p-6" role="status">Carregando…</p>}>
          <SessionLayout>{children}</SessionLayout>
        </Suspense>
      </body>
    </html>
  );
}

async function SessionLayout({ children }: { children: ReactNode }) {
  const user = await currentProfile();
  if (!user?.registered) return <ParticipantForm name={user?.name} phoneOnly={isDevDatabase()} />;
  return (
    <>
      <header className="sticky top-0 z-40 bg-foam">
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
              <span className="ml-auto max-w-[45%] truncate rounded-full bg-white px-3 py-2 text-xs font-medium text-faded sm:ml-0 sm:max-w-48" title="Usuário conectado">Conectado: <strong className="text-ink">{user.name}</strong></span>
            <nav aria-label="Navegação principal" className="-mx-2 flex w-full items-center gap-1 overflow-x-auto text-[13px] font-medium sm:mx-0 sm:w-auto sm:gap-1.5 sm:text-sm">
              <Link
                href="/"
                className="flex min-h-11 shrink-0 items-center px-3 text-faded transition hover:bg-white hover:text-ink"
              >
                Categorias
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
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-foam">
              Temporada 01
            </p>
          </div>
        </footer>
    </>
  );
}
