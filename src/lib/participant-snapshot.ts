import { z } from "zod";

/** Only masked profiles may cross from the local sandbox to the DEV admin view. */
export const participantSnapshot = z.array(z.strictObject({
  name: z.string().min(1).max(120).refine(value => value.replace(/\D/g, "").length < 8),
  suffix: z.string().regex(/^\d{4}$/),
  status: z.enum(["Titular", "Envios liberados", "Só prévias", "Sem cadastro"]),
}));
