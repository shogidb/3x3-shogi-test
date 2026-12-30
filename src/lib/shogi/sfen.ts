/**
 * SFEN (USI) parse and serialize for 3x3 positions.
 *
 * Board field: ranks 1..3 top to bottom, files 3..1 left to right
 * (file 1 is the rightmost). Uppercase letters are sente pieces, lowercase
 * gote. `+` marks promoted pieces. Hands list pieces in the canonical
 * RBGSNLP order, sente first then gote. The canonical SFEN has no trailing
 * ply count; an optional ply field is accepted on input (e.g. pasted USI)
 * and ignored, so a URL carrying one redirects to the ply-free form.
 */

import {
  type Board,
  type Color,
  type Hand,
  type PieceType,
  type Position,
  FILES,
  RANKS,
} from "./types";
import { emptyBoard, emptyHand } from "./position";

const HAND_ORDER: Array<Exclude<PieceType, "K">> = ["R", "B", "G", "S", "N", "L", "P"];

export function serializeSfen(position: Position): string {
  const boardField = position.board
    .map((row) => {
      let field = "";
      let empty = 0;
      for (let file = FILES; file >= 1; file -= 1) {
        const piece = row[file - 1];
        if (!piece) {
          empty += 1;
          continue;
        }
        if (empty > 0) {
          field += String(empty);
          empty = 0;
        }
        const letter = piece.promoted ? `+${piece.type}` : piece.type;
        field += piece.color === "sente" ? letter : letter.toLowerCase();
      }
      if (empty > 0) field += String(empty);
      return field;
    })
    .join("/");

  const handParts =
    serializeHand(position.hands.sente, true) +
    serializeHand(position.hands.gote, false);
  const handField = handParts === "" ? "-" : handParts;
  const turnField = position.turn === "sente" ? "b" : "w";
  return `${boardField} ${turnField} ${handField}`;
}

function serializeHand(hand: Hand, upper: boolean): string {
  let result = "";
  for (const type of HAND_ORDER) {
    const count = hand[type];
    if (count > 0) {
      const letter = upper ? type : type.toLowerCase();
      result += (count > 1 ? String(count) : "") + letter;
    }
  }
  return result;
}

export interface ParsedSfen {
  position: Position;
}

export function parseSfen(sfen: string): ParsedSfen {
  const parts = sfen.trim().split(/\s+/);
  if (parts.length !== 3 && parts.length !== 4) {
    throw new Error(`invalid SFEN (expected 3 or 4 fields): ${sfen}`);
  }
  const [boardField, turnField, handField, countField] = parts;

  const board = emptyBoard();
  const rows = boardField.split("/");
  if (rows.length !== RANKS) {
    throw new Error(`invalid SFEN board (expected ${RANKS} ranks): ${boardField}`);
  }
  rows.forEach((rowField, rowIndex) => {
    let file = FILES;
    let promoteNext = false;
    for (const char of rowField) {
      if (char === "+") {
        promoteNext = true;
        continue;
      }
      if (/[1-9]/.test(char)) {
        file -= Number(char);
        continue;
      }
      const color: Color = char === char.toUpperCase() ? "sente" : "gote";
      const type = char.toUpperCase() as PieceType;
      if (!/^[KRBGSNLP]$/.test(type)) {
        throw new Error(`invalid SFEN piece: ${char}`);
      }
      if (file < 1) {
        throw new Error(`invalid SFEN board row: ${rowField}`);
      }
      board[rowIndex][file - 1] = { type, color, promoted: promoteNext };
      promoteNext = false;
      file -= 1;
    }
    if (promoteNext || file !== 0) {
      throw new Error(`invalid SFEN board row: ${rowField}`);
    }
  });

  if (turnField !== "b" && turnField !== "w") {
    throw new Error(`invalid SFEN turn: ${turnField}`);
  }
  const turn: Color = turnField === "b" ? "sente" : "gote";

  const hands: { sente: Hand; gote: Hand } = { sente: emptyHand(), gote: emptyHand() };
  let current: Color = "sente";
  let count = 1;
  for (const char of handField) {
    if (/[1-9]/.test(char)) {
      count = Number(char);
      continue;
    }
    if (char === "-") {
      continue;
    }
    const upper = char.toUpperCase();
    if (!(HAND_ORDER as string[]).includes(upper)) {
      throw new Error(`invalid SFEN hand piece: ${char}`);
    }
    current = char === upper ? "sente" : "gote";
    hands[current][upper as Exclude<PieceType, "K">] += count;
    count = 1;
  }

  if (countField !== undefined) {
    const moveCount = Number(countField);
    if (!Number.isInteger(moveCount) || moveCount < 1) {
      throw new Error(`invalid SFEN move count: ${countField}`);
    }
  }

  return { position: { board, hands, turn } };
}
