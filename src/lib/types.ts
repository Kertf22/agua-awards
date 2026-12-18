export type NomineeKind = "gif" | "image";

/**
 * Tamanho máximo do upload de figurinha (arquivo -> banco): 4 MB.
 * Figurinha de WhatsApp (.webp 512x512) costuma ter < 300 KB; o teto
 * maior é folga para GIF animado. O arquivo vira data URL em
 * `nominees.image_url` (+~33% em base64), sem bucket/serviço novo.
 */
export const MAX_NOMINEE_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024;

export type NomineeType = "text" | "image";

export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string;
  emoji: string;
  nomineeType: NomineeType;
  createdAt: string;
};

export type Nominee = {
  id: string;
  categoryId: string;
  title: string;
  author: string;
  saidBy?: string;
  /** Vazio quando a indicação tem apenas texto. */
  imageUrl: string;
  kind: NomineeKind;
  votes: number;
  createdAt: string;
};

export type Database = {
  categories: Category[];
  nominees: Nominee[];
};

/** Voto guardado no cookie: categoriaId -> nomineeId */
export type VoteMap = Record<string, string>;
