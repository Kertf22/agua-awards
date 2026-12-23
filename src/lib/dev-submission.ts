import { z } from "zod";

const identity = {
  requestId: z.string().regex(/^[a-f0-9]{64}$/),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  name: z.string().trim().min(1).max(60),
};
const graphemes = new Intl.Segmenter("pt-BR", { granularity: "grapheme" });
export const devCategoryInput = z.strictObject({
  ...identity,
  categoryName: z.string().trim().min(3).max(60),
  emoji: z.emoji().max(32).refine(value => Array.from(graphemes.segment(value)).length === 1).optional(),
  nomineeType: z.enum(["text", "image", "person"]),
});
export const SOUND_STICKER_IMAGE_BYTES = 16 * 1024 * 1024;
export const STICKER_AUDIO_BYTES = 1_000_000;
const encoded = (bytes: number) => z.string().min(16).max(4 * Math.ceil(bytes / 3)).base64();
const photo = encoded(4 * 1024 * 1024);
export const devNomineeInput = z.strictObject({
  ...identity,
  categoryId: z.string().min(1).max(200),
  title: z.string().trim().min(2).max(280),
  caption: z.string().trim().min(1).max(280).optional(),
  content: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("text"), saidBy: z.string().trim().min(1).max(60) }),
    z.strictObject({ type: z.literal("image"), base64: encoded(SOUND_STICKER_IMAGE_BYTES), audio: encoded(STICKER_AUDIO_BYTES).optional() }),
    z.strictObject({ type: z.literal("person"), base64: photo.optional() }),
  ]),
});
export type DevSubmission =
  | { operation: "create_category"; input: z.infer<typeof devCategoryInput> }
  | { operation: "create_nominee"; input: z.infer<typeof devNomineeInput> };
export const devSubmissionResult = z.strictObject({
  status: z.enum(["created", "replayed", "rejected"]), message: z.string(),
});
export type DevSubmissionResult = z.infer<typeof devSubmissionResult>;
