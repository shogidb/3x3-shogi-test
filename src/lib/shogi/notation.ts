/**
 * Compact kifu notation for 3x3 shogi and its canonical URL form.
 *
 * Canonical token (space-separated display form):
 *   [+]<piece>[<origin>]<mark><dest>[+|(=)]
 * - `+` before the piece marks a promoted source piece (PLNSBR only).
 * - `<origin>` (two digits) is written only when another legal move could
 *   otherwise be described by the same token.
 * - `<mark>` is `-` for a quiet board move, `x` for a capture, `*` for a
 *   drop; `<dest>` is file+rank digits (e.g. `22`).
 * - A trailing `+` means promotion; `=` means declining an available
 *   promotion.
 *
 * Canonical URL form drops `-` and `=` (`S*22 K12 P22`), so the example
 * `?kifu=S%2A22+K12+K32` is canonical: spaces are `+`, literal `*` is
 * `%2A`, promotion `+` is `%2B`. USI-style coordinates, rank letters,
 * redundant origins, explicit hyphens, and legacy `kif` parameters are
 * accepted on input and redirect to the canonical form.
 */

import { type Move, type PieceType, type Position, type Square, inBoard, sameSquare } from "./types";
import { pieceAt } from "./position";

const PIECES = "PLNSGBRK";
const PROMOTABLE = "PLNSBR";

/** Query-string value encoding: spaces as `+`, `*` as `%2A`, literal `+` as `%2B`. */
export function encodeQueryValue(value: string): string {
  return encodeURIComponent(value).replaceAll("%20", "+").replaceAll("*", "%2A");
}

/** Square in two-digit file+rank notation (e.g. file 2, rank 2 -> "22"). */
export function squareNotation(square: Square): string {
  return `${square.file}${square.rank}`;
}

function parseSquare(text: string): Square | null {
  if (text.length !== 2) return null;
  const file = Number(text[0]);
  const rankChar = text[1]!;
  const rank =
    rankChar >= "a" && rankChar <= "c"
      ? rankChar.charCodeAt(0) - 96
      : Number(rankChar);
  return inBoard(file, rank) ? { file, rank } : null;
}

/** Was declining promotion a real choice for this move? */
export function promotionChoice(
  position: Position,
  move: Move,
  legal: readonly Move[],
): boolean {
  return (
    move.kind === "move" &&
    !move.promote &&
    legal.some(
      (candidate) =>
        candidate.kind === "move" &&
        candidate.promote &&
        sameSquare(candidate.from, move.from) &&
        sameSquare(candidate.to, move.to),
    )
  );
}

/** Could another piece have made the same origin-free token? */
function ambiguousOrigin(
  position: Position,
  move: Move,
  legal: readonly Move[],
): boolean {
  if (move.kind !== "move") return false;
  const source = pieceAt(position, move.from);
  if (!source) return false;
  return legal.some((candidate) => {
    if (candidate.kind !== "move" || sameSquare(candidate.from, move.from)) return false;
    if (!sameSquare(candidate.to, move.to)) return false;
    const other = pieceAt(position, candidate.from);
    return (
      other !== null &&
      other.type === source.type &&
      other.promoted === source.promoted &&
      candidate.promote === move.promote
    );
  });
}

/** Canonical display-form token for a move played from `position`. */
export function canonicalKifuToken(
  position: Position,
  move: Move,
  legal: readonly Move[],
): string {
  const source = move.kind === "move" ? pieceAt(position, move.from) : null;
  const pieceType = move.kind === "drop" ? move.pieceType : source?.type;
  if (!pieceType) throw new Error("cannot name a move without a piece");
  const promotedPrefix =
    source?.promoted && PROMOTABLE.includes(source.type) ? "+" : "";
  const origin =
    ambiguousOrigin(position, move, legal) && move.kind === "move"
      ? squareNotation(move.from)
      : "";
  const target = pieceAt(position, move.to);
  const mark = move.kind === "drop" ? "*" : target ? "x" : "-";
  const suffix = move.kind === "move" && move.promote
    ? "+"
    : promotionChoice(position, move, legal)
      ? "="
      : "";
  return `${promotedPrefix}${pieceType}${origin}${mark}${squareNotation(move.to)}${suffix}`;
}

/** URL form of a canonical token: hyphens and promotion-decline "=" dropped. */
export function urlKifuToken(token: string): string {
  return token.replaceAll("-", "").replaceAll("=", "");
}

interface MoveSpec {
  coordinate: boolean;
  promoted: boolean;
  pieceType: PieceType | null;
  origin: Square | null;
  to: Square;
  drop: boolean | null;
  capture: boolean | null;
  promote: boolean;
  declineMark: boolean;
}

/** Parse any accepted spelling, canonical or non-canonical. */
export function parseMoveToken(token: string): MoveSpec | null {
  // USI-style board move: "2b3a", "1122+" (rank letters or digits).
  const usiBoard = token.match(/^([1-3][a-c1-3])([1-3][a-c1-3])(\+?)$/);
  if (usiBoard) {
    const from = parseSquare(usiBoard[1]!);
    const to = parseSquare(usiBoard[2]!);
    if (!from || !to) return null;
    return {
      coordinate: true,
      promoted: false,
      pieceType: null,
      origin: from,
      to,
      drop: false,
      capture: null,
      promote: usiBoard[3] === "+",
      declineMark: false,
    };
  }
  // USI-style drop with leading zeros: "002bS", "0022P".
  const usiZeroDrop = token.match(/^00([1-3][a-c1-3])([PLNSGBR])$/);
  if (usiZeroDrop) {
    const to = parseSquare(usiZeroDrop[1]!);
    if (!to) return null;
    return {
      coordinate: true,
      promoted: false,
      pieceType: usiZeroDrop[2] as PieceType,
      origin: null,
      to,
      drop: true,
      capture: null,
      promote: false,
      declineMark: false,
    };
  }
  // USI-style drop: "S*2b", "P*22".
  const usiDrop = token.match(/^([PLNSGBR])\*([1-3][a-c1-3])$/);
  if (usiDrop) {
    const to = parseSquare(usiDrop[2]!);
    if (!to) return null;
    return {
      coordinate: true,
      promoted: false,
      pieceType: usiDrop[1] as PieceType,
      origin: null,
      to,
      drop: true,
      capture: null,
      promote: false,
      declineMark: false,
    };
  }
  // Compact natural form: "S*22", "K12", "K12-22", "Bx22+", "P-22=".
  const compact = token.match(
    /^(\+)?([PLNSGBRK])([1-3][1-3a-c])?([x*-])?([1-3][1-3a-c])([+=])?$/,
  );
  if (!compact) return null;
  const [, promotedMark, piece, originText, mark, destText, suffix] = compact;
  const to = parseSquare(destText!);
  if (!to) return null;
  const origin = originText ? parseSquare(originText) : null;
  if (originText && !origin) return null;
  const promoted = promotedMark === "+";
  if (promoted && !PROMOTABLE.includes(piece!)) return null;
  if (mark === "*" && (promoted || origin)) return null;
  if (suffix === "=" && (promoted || mark === "*")) return null;
  return {
    coordinate: false,
    promoted,
    pieceType: piece as PieceType,
    origin,
    to,
    drop: mark === "*",
    capture: mark === "x" ? true : mark === "-" ? false : null,
    promote: suffix === "+",
    declineMark: suffix === "=",
  };
}

/** Resolve one token to exactly one legal move in `position`. */
export function selectMove(
  position: Position,
  token: string,
  legal: readonly Move[],
): Move | null {
  const spec = parseMoveToken(token);
  if (!spec) return null;
  const candidates = legal.filter((move) => {
    if (!sameSquare(move.to, spec.to)) return false;
    const source = move.kind === "move" ? pieceAt(position, move.from) : null;
    if (spec.drop !== null && (move.kind === "drop") !== spec.drop) return false;
    if (spec.pieceType !== null) {
      const pieceType = move.kind === "drop" ? move.pieceType : source?.type;
      if (pieceType !== spec.pieceType) return false;
    }
    if (move.kind === "move") {
      if (!source || source.color !== position.turn) return false;
      if (!spec.coordinate && source.promoted !== spec.promoted) return false;
      if (spec.origin && !sameSquare(move.from, spec.origin)) return false;
      const capture = pieceAt(position, move.to) !== null;
      if (spec.capture !== null && capture !== spec.capture) return false;
    }
    const promotes = move.kind === "move" && move.promote;
    if (promotes !== spec.promote) return false;
    if (spec.declineMark && !promotionChoice(position, move, legal)) return false;
    return true;
  });
  return candidates.length === 1 ? candidates[0]! : null;
}
