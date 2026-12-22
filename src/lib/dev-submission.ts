import { z } from "zod";

const identity = {
  requestId: z.string().regex(/^[a-f0-9]{64}$/),
  phone: z.string().regex(/^\+[1-9]\d{7,14}$/),
  name: z.string().trim().min(1).max(60),
};
export const devCategoryInput = z.strictObject({
  ...identity,
  categoryName: z.string().trim().min(3).max(60),
  nomineeType: z.enum(["text", "image"]),
});
export const devNomineeInput = z.strictObject({
  ...identity,
  categoryId: z.string().min(1).max(200),
  title: z.string().trim().min(2).max(280),
  content: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("text"), saidBy: z.string().trim().min(1).max(60) }),
    z.strictObject({ type: z.literal("image"), base64: z.string().min(16).max(5592408).base64() }),
  ]),
});
export type DevSubmission =
  | { operation: "create_category"; input: z.infer<typeof devCategoryInput> }
  | { operation: "create_nominee"; input: z.infer<typeof devNomineeInput> };
export const devSubmissionResult = z.strictObject({
  status: z.enum(["created", "replayed", "rejected"]), message: z.string(),
});
export type DevSubmissionResult = z.infer<typeof devSubmissionResult>;
