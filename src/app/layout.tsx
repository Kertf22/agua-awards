import type { Metadata } from "next";
import { Archivo, Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const display = Bricolage_Grotesque({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "700", "800"],
});

const body = Archivo({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Água Awards — Premiação de Figurinhas",
  description:
    "Categorias, figurinhas, GIFs e votação. Escolha as melhores e monte o ranking.",
};

function Bubbles() {
  const bubbles = [
    { left: "6%", size: 14, delay: "0s", duration: "16s" },
    { left: "18%", size: 8, delay: "4s", duration: "12s" },
    { left: "34%", size: 20, delay: "8s", duration: "19s" },
    { left: "57%", size: 10, delay: "2s", duration: "14s" },
    { left: "71%", size: 16, delay: "6s", duration: "17s" },
    { left: "86%", size: 9, delay: "10s", duration: "13s" },
    { left: "94%", size: 22, delay: "1s", duration: "21s" },
  ];
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {bubbles.map((b, i) => (
        <span
          key={i}
          className="bubble absolute -bottom-10 rounded-full border border-aqua/30 bg-aqua/10"
          style={{
            left: b.left,
            width: b.size,
            height: b.size,
            animationDelay: b.delay,
            animationDuration: b.duration,
          }}
        />
      ))}
    </div>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${display.variable} ${body.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-ink text-cream">
        <Bubbles />
        <header className="sticky top-0 z-40 border-b border-white/10 bg-ink/90 backdrop-blur">
          <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6">
            <Link href="/" className="flex items-center gap-2">
              <span className="grid size-9 place-items-center rounded-full bg-gold text-lg">
                💧
              </span>
              <span className="font-display text-xl font-extrabold tracking-tight text-cream">
                ÁGUA <span className="text-gold">AWARDS</span>
              </span>
            </Link>
            <nav className="ml-auto flex items-center gap-1 text-sm font-semibold">
              <Link
                href="/"
                className="rounded-full px-3 py-1.5 hover:bg-white/10"
              >
                Categorias
              </Link>
              <Link
                href="/ranking"
                className="rounded-full px-3 py-1.5 hover:bg-white/10"
              >
                Ranking geral
              </Link>
              <Link
                href="/enviar"
                className="ml-1 rounded-full bg-gold px-4 py-1.5 text-ink transition hover:bg-aqua"
              >
                + Enviar figurinha
              </Link>
            </nav>
          </div>
        </header>

        <main className="relative z-10 flex-1">{children}</main>

        <footer className="relative z-10 border-t border-white/10 py-8">
          <p className="mx-auto max-w-6xl px-4 text-sm text-cream/60 sm:px-6">
            Água Awards — premiação de figurinhas decidida por voto. 1 voto por
            categoria (pode trocar). Banco: Neon Postgres via{" "}
            <code className="rounded bg-white/10 px-1">DATABASE_URL</code>.
          </p>
        </footer>
      </body>
    </html>
  );
}
