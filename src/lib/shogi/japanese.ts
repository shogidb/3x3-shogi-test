/**
 * Japanese kifu notation for 3x3 shogi, used in the document title under
 * `lang=ja`. Follows the shogigod conventions: ☗/☖ markers, file digits
 * 1-3 and rank kanji 一二三, 同 for a repeat destination, natural
 * disambiguation (右/左/直/上/寄/引), and 成/不成/打 where required.
 * The URL `kifu` parameter stays in English compact notation.
 */

import {
  type Color,
  type Move,
  type PieceType,
  type Position,
  type Square,
  sameSquare,
} from "./types";
import { pieceAt } from "./position";
import { promotionChoice } from "./notation";

const RANK_KANJI = ["一", "二", "三"] as const;

const GLYPHS: Readonly<Record<PieceType, string>> = {
  K: "玉",
  R: "飛",
  B: "角",
  G: "金",
  S: "銀",
  N: "桂",
  L: "香",
  P: "歩",
};
const PROMOTED_GLYPHS: Readonly<Record<string, string>> = {
  R: "竜",
  B: "馬",
  S: "全",
  N: "圭",
  L: "杏",
  P: "と",
};

function glyph(type: PieceType, promoted: boolean): string {
  return promoted ? (PROMOTED_GLYPHS[type] ?? GLYPHS[type]) : GLYPHS[type];
}

/** Movement mark from the mover's side: 上, 寄, or 引. */
function movementMark(move: Move, sente: boolean): string {
  const from = move.kind === "move" ? move.from : null;
  if (!from || from.rank === move.to.rank) return "寄";
  return sente
    ? from.rank > move.to.rank
      ? "上"
      : "引"
    : from.rank < move.to.rank
      ? "上"
      : "引";
}

/** Relative-position mark when several pieces can make the same move. */
function relativeMark(
  position: Position,
  move: Move,
  candidates: readonly Move[],
  sente: boolean,
): string | null {
  if (move.kind !== "move") return null;
  const source = pieceAt(position, move.from);
  if (!source) return null;
  const fromFile = move.from.file;
  const toFile = move.to.file;
  const goldLike =
    source.type === "G" ||
    source.type === "S" ||
    (source.promoted && "PLNS".includes(source.type));
  if (goldLike && fromFile === toFile) {
    return movementMark(move, sente) === "上" ? "直" : null;
  }
  if (source.type === "B" || source.type === "R") {
    const files = candidates
      .filter((c): c is Extract<Move, { kind: "move" }> => c.kind === "move")
      .map((c) => c.from.file);
    if (files.every((file) => file === fromFile)) return null;
    const leftmost = sente ? Math.max(...files) : Math.min(...files);
    return fromFile === leftmost ? "左" : "右";
  }
  if (fromFile === toFile) return null;
  return (sente ? fromFile > toFile : fromFile < toFile) ? "左" : "右";
}

/** Natural disambiguation: movement alone, else relative alone, else both. */
function disambiguation(
  position: Position,
  move: Move,
  legal: readonly Move[],
  sente: boolean,
): string {
  if (move.kind !== "move") return "";
  const source = pieceAt(position, move.from);
  if (!source) return "";
  const candidates = legal.filter((candidate) => {
    if (candidate.kind !== "move" || !sameSquare(candidate.to, move.to)) return false;
    const other = pieceAt(position, candidate.from);
    return (
      other !== null &&
      other.type === source.type &&
      other.promoted === source.promoted &&
      candidate.promote === move.promote
    );
  });
  if (candidates.length <= 1) return "";
  const movement = movementMark(move, sente);
  if (
    candidates.filter((candidate) => movementMark(candidate, sente) === movement)
      .length === 1
  ) {
    return movement;
  }
  const relative = relativeMark(position, move, candidates, sente);
  if (
    relative !== null &&
    candidates.filter(
      (candidate) => relativeMark(position, candidate, candidates, sente) === relative,
    ).length === 1
  ) {
    return relative;
  }
  if (relative !== null && relative !== "直") return `${relative}${movement}`;
  return relative ?? movement;
}

/** Full Japanese suffix after the piece glyph. */
function suffix(
  position: Position,
  move: Move,
  legal: readonly Move[],
  sente: boolean,
): string {
  const dropMark =
    move.kind === "drop" &&
    legal.some((candidate) => {
      if (candidate.kind !== "move" || !sameSquare(candidate.to, move.to)) return false;
      const source = pieceAt(position, candidate.from);
      return source !== null && source.type === move.pieceType && !source.promoted;
    })
      ? "打"
      : "";
  const final = move.kind === "move" && move.promote
    ? "成"
    : promotionChoice(position, move, legal)
      ? "不成"
      : dropMark;
  return `${disambiguation(position, move, legal, sente)}${final}`;
}

/** One move in Japanese kifu notation, e.g. `☗2二銀` or `☖同玉`. */
export function japaneseNotation(
  position: Position,
  move: Move,
  legal: readonly Move[],
  mover: Color,
  previousTo: Square | null,
): string {
  const marker = mover === "sente" ? "☗" : "☖";
  const dest =
    move.kind === "move" && previousTo && sameSquare(move.to, previousTo)
      ? "同"
      : `${move.to.file}${RANK_KANJI[move.to.rank - 1]}`;
  const source = move.kind === "move" ? pieceAt(position, move.from) : null;
  const pieceType = move.kind === "drop" ? move.pieceType : source?.type;
  if (!pieceType) throw new Error("cannot name a move without a piece");
  return `${marker}${dest}${glyph(pieceType, source?.promoted ?? false)}${suffix(position, move, legal, mover === "sente")}`;
}
