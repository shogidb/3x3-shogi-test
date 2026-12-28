/**
 * Perft: count legal move sequences from a position to a given depth.
 * Used by the test suite as a regression fixture for move generation.
 */

import type { Position } from "./types";
import { applyMove, undoMove } from "./position";
import { generateMoves } from "./moves";

export function perft(position: Position, depth: number): number {
  if (depth === 0) return 1;
  const moves = generateMoves(position);
  if (depth === 1) return moves.length;
  let nodes = 0;
  for (const move of moves) {
    const undo = applyMove(position, move);
    nodes += perft(position, depth - 1);
    undoMove(position, undo);
  }
  return nodes;
}
