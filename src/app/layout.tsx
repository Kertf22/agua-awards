import type { Metadata } from "next";
import { Instrument_Sans, JetBrains_Mono, Unbounded } from "next/font/google";
import Link from "next/link";
import { Droplet } from "@/components/Droplet";
import "./globals.css";

const display = Unbounded({
  variable: "--font-unbounded",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const body = Instrument_Sans({
  variable: "--font-instrument",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const mono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: "Água Awards — Premiação de Figurinhas",
  description:
    "Categorias, figurinhas, GIFs e votação. Escolha as melhores e monte o ranking.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${display.variable} ${body.variable} ${mono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-foam text-ink">
        <header className="sticky top-0 z-40 border-b border-ink/10 bg-foam/85 backdrop-blur-md">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:gap-x-6 sm:px-6">
            <Link href="/" className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-2xl bg-abyss">
                <Droplet className="size-5 text-aqua" />
              </span>
              <span className="font-display text-[17px] font-semibold tracking-tight">
                Água Awards
              </span>
            </Link>
            <nav className="ml-auto flex items-center gap-1 text-[13px] font-medium sm:gap-1.5 sm:text-sm">
              <Link
                href="/"
                className="rounded-full px-3 py-2 text-ink/70 transition hover:bg-white hover:text-ink"
              >
                Categorias
              </Link>
              <Link
                href="/ranking"
                className="rounded-full px-3 py-2 text-ink/70 transition hover:bg-white hover:text-ink"
              >
                Ranking
              </Link>
              <Link
                href="/categorias/nova"
                className="rounded-full px-3 py-2 text-ink/70 transition hover:bg-white hover:text-ink"
              >
                Nova categoria
              </Link>
              <Link
                href="/enviar"
                className="ml-0.5 flex items-center gap-1.5 rounded-full bg-abyss px-4 py-2 font-semibold text-foam transition hover:bg-water-dark sm:ml-1"
              >
                <Droplet className="size-3.5 text-aqua" />
                Enviar figurinha
              </Link>
            </nav>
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
              <span className="text-foam/60">— decidido gota a gota.</span>
            </p>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-foam/50">
              1 voto por categoria · pode trocar
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
