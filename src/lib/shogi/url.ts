/**
 * URL query persistence: `sfen` stores the starting position (including its
 * ply count), and `kif` stores the space-separated KIF move list played from
 * there. Reloading replays the moves through the legal move generator,
 * restoring the full undo history, repetition state, and outcome.
 */

import type { Move, Position } from "./types";
import { Game, kifMove } from "./game";
import { generateMoves } from "./moves";
import { parseSfen, serializeSfen } from "./sfen";
import { initialPosition } from "./position";

export interface QueryState {
  initial: { position: Position; moveCount: number };
  kifu: string[];
}

export function stateToQuery(baseSfen: string, kifu: string[]): string {
  const params = new URLSearchParams();
  params.set("sfen", baseSfen);
  if (kifu.length > 0) {
    params.set("kif", kifu.join(" "));
  }
  return params.toString();
}

export function stateFromQuery(query: string): QueryState | null {
  const params = new URLSearchParams(query);
  const sfen = params.get("sfen");
  if (!sfen) return null;
  const raw = params.get("kif");
  const kifu = raw ? raw.trim().split(/\s+/).filter(Boolean) : [];
  return { initial: parseSfen(sfen), kifu };
}

/** Find the legal move matching a KIF string in `position`. */
export function moveFromKif(position: Position, kif: string): Move | null {
  for (const move of generateMoves(position)) {
    if (kifMove(move) === kif) return move;
  }
  return null;
}

/** Rebuild a Game (including its undo history) from the URL query. */
export function gameFromQuery(
  query: string,
  hasKings: (position: Position) => boolean,
): { game: Game; baseSfen: string } {
  let state: QueryState | null = null;
  try {
    state = stateFromQuery(query);
  } catch {
    state = null;
  }
  if (!state || !hasKings(state.initial.position)) {
    const position = initialPosition();
    return { game: new Game(position, 1), baseSfen: serializeSfen(position, 1) };
  }
  // Capture the starting SFEN before Game mutates `position` in place.
  const baseSfen = serializeSfen(state.initial.position, state.initial.moveCount);
  const game = new Game(state.initial.position, state.initial.moveCount);
  for (const usi of state.kifu) {
    if (game.outcome.result !== "in-progress") break;
    const move = moveFromKif(game.position, usi);
    if (!move) continue;
    game.play(move);
  }
  return { game, baseSfen };
}
