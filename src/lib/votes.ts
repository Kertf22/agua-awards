import { cookies } from "next/headers";
import type { VoteMap } from "./types";

export const VOTE_COOKIE = "agua-awards-votes";

export async function readVoteMap(): Promise<VoteMap> {
  const store = await cookies();
  const raw = store.get(VOTE_COOKIE)?.value;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as VoteMap;
    }
  } catch {
    // cookie corrompido: ignora e começa do zero
  }
  return {};
}

export async function saveVoteMap(map: VoteMap): Promise<void> {
  const store = await cookies();
  store.set(VOTE_COOKIE, JSON.stringify(map), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}
