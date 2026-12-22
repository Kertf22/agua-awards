/** Same key as PostgreSQL categories.clean_name: decomposed Latin letters and digits. */
export function cleanCategoryName(name: string) {
  return name.normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase();
}

/** Keep existing category URLs stable, then resolve a human-readable name. */
export function findCategory<T extends { slug: string; cleanName: string }>(categories: T[], lookup?: string) {
  if (!lookup) return undefined;
  const key = cleanCategoryName(lookup);
  return categories.find(category => category.slug === lookup)
    ?? categories.find(category => category.cleanName === key);
}

/** Return a private E.164 identifier. Brazilian local numbers must include the DDD. */
export function normalizeParticipantPhone(value: string) {
  const compact = value.trim().replace(/[\s().-]/g, "");
  if (!/^\+?[1-9]\d{7,14}$/.test(compact)) return null;
  if (compact.startsWith("+") && !compact.startsWith("+55")) return compact;
  const national = compact.replace(/^\+?55(?=\d{10,11}$)/, "");
  if (!/^[1-9]\d(?:[2-5]\d{7}|9\d{8})$/.test(national)) return null;
  return `+55${national}`;
}

/** Translate only known database constraints; unexpected failures must propagate. */
export function participationError(error: unknown) {
  if (!error || typeof error !== "object" || !("constraint" in error)) return null;
  switch (error.constraint) {
    case "categories_season_clean_name_idx":
    case "categories_season_slug_idx": return "Já existe uma categoria com esse nome nesta temporada.";
    case "category_clean_name_required": return "O nome deve conter letras ou números.";
    case "category_creator_limit": return "Você já criou 3 categorias nesta temporada.";
    case "nominee_creator_limit": return "Você já enviou 3 indicações nesta categoria.";
    case "participant_required": return "Complete seu cadastro com nome e telefone.";
    default: return null;
  }
}
