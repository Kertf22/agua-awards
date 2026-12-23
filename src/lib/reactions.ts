import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const reactions = [
  { id: "palmas", emoji: "👏", label: "Palmas" },
  { id: "tomate", emoji: "🍅", label: "Jogar tomate" },
  { id: "risada", emoji: "😂", label: "Risada" },
  { id: "amei", emoji: "😍", label: "Amei" },
  { id: "fogo", emoji: "🔥", label: "Fogo" },
  { id: "choque", emoji: "😱", label: "Choque" },
] as const;

let client: SupabaseClient | undefined;

export function reactionChannel(room: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !/^[a-f0-9]{32}$/.test(room)) return null;
  try {
    client ??= createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    return client.channel(`wrapped-${room}`);
  } catch {
    return null;
  }
}
