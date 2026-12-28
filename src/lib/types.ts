export type NomineeKind = "gif" | "image";

/**
 * Limite de imagem, GIF ou figurinha WebP no UploadThing: 4 MB.
 */
export const MAX_NOMINEE_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024;

export type NomineeType = "text" | "image" | "person";

export type Category = {
  id: string;
  slug: string;
  cleanName: string;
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
  caption?: string;
  saidBy?: string;
  /** Vazio quando a indicação tem apenas texto. */
  imageUrl: string;
  kind: NomineeKind;
  votes: number;
  gold?: number;
  silver?: number;
  position?: number;
  createdAt: string;
};

export type Database = {
  categories: Category[];
  nominees: Nominee[];
};

/** Pódio pessoal: nomineeId -> pontos */
export type VoteMap = Record<string, number>;
