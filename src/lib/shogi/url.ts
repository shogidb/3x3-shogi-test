/**
 * URL query persistence: the full game state is encoded as a single
 * `sfen` query parameter so that a URL reproduces the exact position.
 */

import { type Position } from "./types";
import { type ParsedSfen, parseSfen, serializeSfen } from "./sfen";

export function stateToQuery(position: Position, moveCount: number): string {
  const params = new URLSearchParams();
  params.set("sfen", serializeSfen(position, moveCount));
  return params.toString();
}

export function stateFromQuery(
  query: string,
): ParsedSfen | null {
  const params = new URLSearchParams(query);
  const sfen = params.get("sfen");
  if (!sfen) return null;
  return parseSfen(sfen);
}
