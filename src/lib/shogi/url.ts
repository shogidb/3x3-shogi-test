/**
 * Canonical URL query persistence.
 *
 * Canonical forms (top page `/` is left untouched, never redirected):
 * - `?sfen=<canonical sfen>`: a starting position, with no trailing ply.
 * - `?kifu=<canonical kifu>`: moves from the default initial position in
 *   compact natural notation, e.g. `?kifu=S%2A22+K12+K32`.
 * - `?sfen=<canonical sfen>&kifu=<canonical kifu>`: moves from a custom
 *   starting position.
 *
 * Non-canonical spellings (trailing ply, `kif`/`moves` aliases, USI
 * coordinates, rank letters, hyphens/`=`, `%20` separators, extra
 * parameters) are accepted and replaced with the canonical query.
 */

import type { Position } from "./types";
import { Game } from "./game";
import { generateMoves } from "./moves";
import { encodeQueryValue, selectMove, urlKifuToken } from "./notation";
import { initialPosition } from "./position";
import { parseSfen, serializeSfen } from "./sfen";

export interface QueryState {
  initial: Position;
  includeSfen: boolean;
  /** Raw accepted tokens, to be replayed through the legal move generator. */
  kifu: string[];
}

function splitTokens(raw: string | null): string[] {
  return raw ? raw.trim().split(/[\s,、_/]+/).filter(Boolean) : [];
}

/** Build the canonical query string (without the leading `?`). */
export function stateToQuery(
  baseSfen: string,
  kifu: string[],
  includeSfen = false,
): string {
  const parts: string[] = [];
  if (includeSfen) parts.push(`sfen=${encodeQueryValue(baseSfen)}`);
  if (kifu.length > 0) {
    parts.push(`kifu=${encodeQueryValue(kifu.map(urlKifuToken).join(" "))}`);
  }
  return parts.join("&");
}

export function stateFromQuery(query: string): QueryState {
  const params = new URLSearchParams(query);
  const sfen = params.get("sfen");
  const rawKifu = params.get("kifu") ?? params.get("kif") ?? params.get("moves");
  return {
    initial: sfen === null ? initialPosition() : parseSfen(sfen).position,
    includeSfen: sfen !== null,
    kifu: splitTokens(rawKifu),
  };
}

/** Rebuild a Game (including its undo history) and its canonical base SFEN. */
export function gameFromQuery(
  query: string,
  hasKings: (position: Position) => boolean,
): { game: Game; baseSfen: string; includeSfen: boolean } {
  let state: QueryState | null = null;
  try {
    state = stateFromQuery(query);
  } catch {
    state = null;
  }
  if (!state || !hasKings(state.initial)) {
    const position = initialPosition();
    return {
      game: new Game(position),
      baseSfen: serializeSfen(position),
      includeSfen: false,
    };
  }
  // Capture the starting SFEN before Game mutates `position` in place.
  const baseSfen = serializeSfen(state.initial);
  const game = new Game(state.initial);
  for (const token of state.kifu) {
    if (game.outcome.result !== "in-progress") break;
    const move = selectMove(game.position, token, generateMoves(game.position));
    if (!move) continue;
    game.play(move);
  }
  return { game, baseSfen, includeSfen: state.includeSfen };
}
