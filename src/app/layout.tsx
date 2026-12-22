import type { Metadata } from "next";
import { Instrument_Sans } from "next/font/google";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Droplet } from "@/components/Droplet";
import { RealtimeUpdates } from "@/components/RealtimeUpdates";
import "./globals.css";
import { currentProfile } from "@/lib/user";
import { isDevParticipantDatabase } from "@/lib/dev-database";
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
  if (!user?.registered) return <ParticipantForm name={user?.name} phoneOnly={isDevParticipantDatabase()} />;
  return (
    <>
      <header className="sticky top-0 z-40 bg-foam">
          <div className="mx-auto flex w-full max-w-6xl items-center gap-2 px-3 py-2 sm:gap-6 sm:px-6 sm:py-3">
            <Link href="/" className="flex shrink-0 items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-full bg-abyss">
                <Droplet className="size-5 text-aqua" />
              </span>
              <span className="font-display text-[17px] font-semibold tracking-tight">
                Água Awards
              </span>
            </Link>
            <span className="ml-auto max-w-[45%] truncate rounded-full bg-white px-3 py-2 text-xs font-medium text-faded sm:max-w-48" title="Usuário conectado">
              <span className="max-sm:sr-only">Conectado: </span><strong className="text-ink">{user.name}</strong>
            </span>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        <footer className="flex items-center justify-center gap-2 px-4 pb-6 pt-3 text-xs text-faded">
          <Droplet className="size-4 text-coral" />
          <span className="font-semibold text-ink">Água Awards</span>
          <span aria-hidden>·</span>
          <span>Temporada 01</span>
        </footer>
    </>
  );
}
