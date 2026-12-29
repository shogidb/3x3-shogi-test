/**
 * URL query persistence: `sfen` stores the starting position (including its
 * ply count), and `kifu` stores the USI move list played from there. Reloading
 * replays the kifu through the legal move generator, restoring the full
 * undo history, repetition state, and outcome.
 */

import type { Move, Position } from "./types";
import { Game, usiMove } from "./game";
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
    params.set("kifu", kifu.join(","));
  }
  return params.toString();
}

export function stateFromQuery(query: string): QueryState | null {
  const params = new URLSearchParams(query);
  const sfen = params.get("sfen");
  if (!sfen) return null;
  const raw = params.get("kifu");
  const kifu = raw ? raw.split(",").map((entry) => entry.trim()).filter(Boolean) : [];
  return { initial: parseSfen(sfen), kifu };
}

/** Find the legal move matching a USI string in `position`. */
export function moveFromUsi(position: Position, usi: string): Move | null {
  for (const move of generateMoves(position)) {
    if (usiMove(move) === usi) return move;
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
    const move = moveFromUsi(game.position, usi);
    if (!move) continue;
    game.play(move);
  }
  return { game, baseSfen };
}
