/**
 * Game state: position history, undo, repetition (sennichite), and
 * perpetual-check (continuous-check sennichite) detection.
 */

import type { Color, Move } from "./types";
import { other } from "./types";
import {
  type UndoInfo,
  applyMove,
  initialPosition,
  isInCheck,
  repetitionKey,
  undoMove,
} from "./position";
import { generateMoves, isCheckmate, isStalemate } from "./moves";

export type Outcome =
  | { result: "in-progress" }
  /** The side to move is checkmated. */
  | { result: "checkmate"; winner: Color }
  /** The side to move has no legal move without being in check (loss). */
  | { result: "stalemate"; winner: Color }
  /** The same position occurred four times. */
  | { result: "sennichite" }
  /** One side gave check through a fourfold repetition and loses. */
  | { result: "perpetual-check"; winner: Color };

interface HistoryEntry {
  undo: UndoInfo;
  /** Key of the position after the move. */
  key: string;
  /** Did this move give check to the opponent? */
  givesCheck: boolean;
  /** Color that made the move. */
  mover: Color;
}

/** How many occurrences of one position trigger sennichite. */
const SENNICHITE_COUNT = 4;

export class Game {
  position: ReturnType<typeof initialPosition>;
  outcome: Outcome = { result: "in-progress" };
  private history: HistoryEntry[] = [];
  /** Moves undone by the user, available to replay with `forward()`. */
  private redoStack: Move[] = [];
  /** Repetition key of the starting position, captured before any move. */
  private readonly startKey: string;
  /** Ply count carried over from a shared position (URL restore). */
  private readonly startPly: number;

  constructor(position = initialPosition(), startPly = 1) {
    this.position = position;
    this.startKey = repetitionKey(position);
    this.startPly = startPly;
  }

  private keys(): string[] {
    return [this.startKey, ...this.history.map((entry) => entry.key)];
  }

  legalMoves(): Move[] {
    if (this.outcome.result !== "in-progress") return [];
    return generateMoves(this.position);
  }

  /** Apply a legal move and update the outcome. */
  play(move: Move): void {
    if (this.outcome.result !== "in-progress") {
      throw new Error("game is over");
    }
    this.redoStack = [];
    const mover = this.position.turn;
    const undo = applyMove(this.position, move);
    const givesCheck = isInCheck(this.position, this.position.turn);
    const key = repetitionKey(this.position);

    const keys = this.keys();
    const occurrences = keys.filter((k) => k === key).length;
    this.history.push({ undo, key, givesCheck, mover });

    if (isCheckmate(this.position)) {
      this.outcome = { result: "checkmate", winner: mover };
      return;
    }
    if (isStalemate(this.position)) {
      this.outcome = { result: "stalemate", winner: mover };
      return;
    }
    if (occurrences + 1 >= SENNICHITE_COUNT) {
      this.outcome = this.repetitionOutcome(keys.indexOf(key));
    }
  }

  /**
   * Judge a fourfold repetition. If one side checked the opponent after
   * every one of its moves since the first occurrence, that side loses
   * (perpetual check); otherwise the game is a draw.
   */
  private repetitionOutcome(firstIndex: number): Outcome {
    const segment = this.history.slice(firstIndex);
    const allChecks = (color: Color): boolean => {
      const moves = segment.filter((entry) => entry.mover === color);
      return moves.length > 0 && moves.every((entry) => entry.givesCheck);
    };
    if (allChecks("sente")) return { result: "perpetual-check", winner: "gote" };
    if (allChecks("gote")) return { result: "perpetual-check", winner: "sente" };
    return { result: "sennichite" };
  }

  /** Revert the last move; playable again even after a game-over result. */
  undo(): boolean {
    const entry = this.history.pop();
    if (!entry) return false;
    this.redoStack.push(entry.undo.move);
    undoMove(this.position, entry.undo);
    this.outcome = { result: "in-progress" };
    return true;
  }

  /** Is a move available to replay with `forward()`? */
  canForward(): boolean {
    return this.redoStack.length > 0;
  }

  /** Replay a move undone by `undo()`. */
  forward(): boolean {
    const move = this.redoStack.pop();
    if (!move) return false;
    const remaining = [...this.redoStack];
    const legal = generateMoves(this.position).some(
      (candidate) => kifMove(candidate) === kifMove(move),
    );
    if (!legal) {
      this.redoStack = [];
      return false;
    }
    // `play` clears the redo stack for new moves; keep the remaining stack.
    this.play(move);
    this.redoStack = remaining;
    return true;
  }

  /** Number of moves played, including any plies from a shared position. */
  get moveCount(): number {
    return this.startPly + this.history.length;
  }

  /** KIF-style move records for the kifu display and URL `kif` parameter. */
  moveRecords(): string[] {
    return this.history.map((entry) => kifMove(entry.undo.move));
  }
}

/** USI-style coordinate: files 1-3, ranks a-c (rank 1 = "a"). */
function usiSquare(square: { file: number; rank: number }): string {
  return `${square.file}${String.fromCharCode(96 + square.rank)}`;
}

/** USI-style move string (drops as `00<to><piece>`). */
export function usiMove(move: Move): string {
  if (move.kind === "drop") {
    return `00${usiSquare(move.to)}${move.pieceType}`;
  }
  return `${usiSquare(move.from)}${usiSquare(move.to)}${move.promote ? "+" : ""}`;
}

/** KIF-style move string (drops as `<piece>*<to>`). */
export function kifMove(move: Move): string {
  if (move.kind === "drop") {
    return `${move.pieceType}*${usiSquare(move.to)}`;
  }
  return `${usiSquare(move.from)}${usiSquare(move.to)}${move.promote ? "+" : ""}`;
}
