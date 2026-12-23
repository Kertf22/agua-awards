import type { Category, Nominee, NomineeType } from "@/lib/types";

/** Fictional season for previewing the Wrapped without a database or login. */
const SEASON: { emoji: string; name: string; description: string; type: NomineeType; nominees: [title: string, votes: number, extra?: string][] }[] = [
  {
    emoji: "💩", name: "Bosta do Ano", description: "O maior vacilo da temporada. Ninguém esqueceu.", type: "text",
    nominees: [
      ["Mandou print da conversa pra própria pessoa", 61],
      ["Furou o amigo secreto e sumiu com o presente", 48],
      ["Esqueceu o aniversário da própria mãe", 44],
      ["Bateu o carro no estacionamento vazio", 27],
    ],
  },
  {
    emoji: "🤮", name: "Pior Figurinha", description: "Aquela que ninguém pediu e todo mundo recebeu.", type: "image",
    nominees: [
      ["Tapa na cara", 53, "/stickers/tapa-na-cara.svg"],
      ["Olhando", 47, "/stickers/olhando.svg"],
      ["Ops", 32, "/stickers/ops.svg"],
      ["Café às 3 da manhã", 21, "/stickers/cafe.svg"],
      ["Cachorro gritando", 49, "/stickers/cachorro-gritando.webp"],
      ["Oh la", 58, "/stickers/gato-desconfiado.webp"],
      ["Cachorro viado", 64, "/stickers/beagle-assustado.webp"],
      ["Laly e Querelets fuxicando", 44, "/stickers/macacas-discutindo.webp"],
    ],
  },
  {
    emoji: "🧢", name: "Mentira do Ano", description: "Falou com convicção. Era mentira.", type: "text",
    nominees: [
      ["Tô chegando, 5 minutinhos", 58, "Caio"],
      ["Amanhã eu te pago o Pix", 51, "Rafa"],
      ["Vou só dar uma passadinha", 39, "Bia"],
      ["Essa é a última cerveja", 30, "Léo"],
    ],
  },
  {
    emoji: "📉", name: "Pior Ideia do Ano", description: "Parecia genial às 2 da manhã.", type: "text",
    nominees: [
      ["Churrasco na chuva sem toldo", 42],
      ["Viagem de 12 horas de ônibus pra ficar um dia", 42],
      ["Karaokê às 4 da manhã com vizinho dormindo", 25],
    ],
  },
  {
    emoji: "🫣", name: "Vergonha Alheia do Ano", description: "Doeu em quem viu.", type: "text",
    nominees: [
      ["Áudio de 7 minutos no grupo errado", 55],
      ["Dancinha do TikTok no casamento", 38],
      ["Chamou a sogra de 'mãe' no primeiro encontro", 34],
    ],
  },
  {
    emoji: "🏃", name: "Furão do Ano", description: "Confirmou presença. Nunca apareceu.", type: "text",
    nominees: [["Léo", 49], ["Marina", 41], ["Duda", 23]],
  },
];

export function wrappedDemo(): { categories: Category[]; nominees: Nominee[] } {
  const createdAt = "2026-01-01T00:00:00.000Z";
  const categories: Category[] = [];
  const nominees: Nominee[] = [];
  SEASON.forEach((c, ci) => {
    const id = `demo-${ci}`;
    const slug = c.name.normalize("NFD").replace(/[^\w\s-]/g, "").trim().toLowerCase().replace(/\s+/g, "-");
    categories.push({ id, slug, cleanName: slug, name: c.name, description: c.description, emoji: c.emoji, nomineeType: c.type, createdAt });
    c.nominees.forEach(([title, votes, extra], ni) => {
      nominees.push({
        id: `${id}-${ni}`,
        categoryId: id,
        title,
        author: "Demo",
        saidBy: c.type === "text" ? extra : undefined,
        imageUrl: c.type === "image" ? extra ?? "" : "",
        kind: "image",
        votes,
        createdAt: `2026-01-01T00:00:${String(ni).padStart(2, "0")}.000Z`,
      });
    });
  });
  return { categories, nominees };
}
