export type NomineeKind = "gif" | "image";

export type Category = {
  id: string;
  slug: string;
  name: string;
  description: string;
  emoji: string;
  createdAt: string;
};

export type Nominee = {
  id: string;
  categoryId: string;
  title: string;
  author: string;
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
