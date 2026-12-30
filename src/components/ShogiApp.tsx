"use client";

/**
 * The 3x3 shogi GUI: board, hands, move input with legal-target
 * highlights, promotion choice, undo/mirror, position editing, and full
 * position + kifu persistence through the URL query.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Game } from "@/lib/shogi/game";
import { generateMoves } from "@/lib/shogi/moves";
import {
  cloneBoard,
  emptyBoard,
  emptyHand,
  handOf,
  initialPosition,
  isSanSanSetup,
} from "@/lib/shogi/position";
import { kanjiOf, pieceImage } from "@/lib/shogi/pieces";
import { canAddToHand, canPlaceOnBoard, editorUsed, pieceLimit } from "@/lib/shogi/editor";
import { parseSfen, serializeSfen } from "@/lib/shogi/sfen";
import { type Lang, gameFromQuery, pageTitle, stateToQuery } from "@/lib/shogi/url";
import type {
  Board,
  Color,
  Hands,
  Move,
  PieceType,
  Position,
  Square,
} from "@/lib/shogi/types";

function cloneHands(hands: Hands): Hands {
  return { sente: { ...hands.sente }, gote: { ...hands.gote } };
}

function sameSquare(a: Square, b: Square): boolean {
  return a.file === b.file && a.rank === b.rank;
}

type Selection =
  | { kind: "board"; square: Square }
  | { kind: "hand"; pieceType: Exclude<PieceType, "K"> }
  | null;

const HAND_ORDER: Array<Exclude<PieceType, "K">> = ["R", "B", "G", "S", "N", "L", "P"];
const EDITOR_TYPES: Array<Exclude<PieceType, "K">> = ["R", "B", "G", "S", "N", "L", "P"];
const PROMOTABLE_EDITOR_TYPES: ReadonlyArray<PieceType> = ["R", "B", "S", "N", "L", "P"];

function hasKings(position: Position): boolean {
  const count = (color: Color) =>
    position.board
      .flat()
      .filter((piece) => piece && piece.type === "K" && piece.color === color).length;
  return count("sente") === 1 && count("gote") === 1;
}

export default function ShogiApp() {
  const restoredRef = useRef<{
    game: Game;
    baseSfen: string;
    includeSfen: boolean;
    lang: Lang;
    includeLang: boolean;
  } | null>(null);
  if (restoredRef.current === null) {
    restoredRef.current =
      typeof window === "undefined"
        ? {
            game: new Game(),
            baseSfen: serializeSfen(initialPosition()),
            includeSfen: false,
            lang: "en",
            includeLang: false,
          }
        : gameFromQuery(window.location.search, hasKings);
  }
  const gameRef = useRef<Game>(restoredRef.current.game);
  const baseSfenRef = useRef<string>(restoredRef.current.baseSfen);
  const includeSfenRef = useRef<boolean>(restoredRef.current.includeSfen);
  const includeLangRef = useRef<boolean>(restoredRef.current.includeLang);
  const game = gameRef.current;
  const [lang, setLang] = useState<Lang>(restoredRef.current.lang);
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const [selected, setSelected] = useState<Selection>(null);
  const [promotion, setPromotion] = useState<[Move, Move] | null>(null);
  const [mirrored, setMirrored] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editorBoard, setEditorBoard] = useState<Board>(() => cloneDefaultBoard());
  const [editorHands, setEditorHands] = useState<Hands>(() => ({
    sente: emptyHand(),
    gote: emptyHand(),
  }));
  const [editorColor, setEditorColor] = useState<Color>("sente");
  const [editorPiece, setEditorPiece] = useState<PieceType | null>(null);
  const [editorPromoted, setEditorPromoted] = useState(false);
  const [editorMoving, setEditorMoving] = useState<Square | null>(null);
  const [editorHandPick, setEditorHandPick] = useState<{
    color: Color;
    type: Exclude<PieceType, "K">;
  } | null>(null);
  const [editorError, setEditorError] = useState("");
  const [sfenInput, setSfenInput] = useState("");
  const [sfenError, setSfenError] = useState("");
  const boardRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuTick, setMenuTick] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  // Recompute the board size from the remaining viewport height whenever
  // the menu (or any other chrome) changes size, so expanding the menu
  // shrinks the board and hand stands instead of causing scrolling.
  useEffect(() => {
    const app = appRef.current;
    if (!app) return;
    const update = () => {
      const styles = getComputedStyle(app);
      const padV = parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
      const padH = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
      const gap = parseFloat(styles.rowGap) || 0;
      const children = [...app.children] as HTMLElement[];
      let chrome = 0;
      for (const child of children) {
        if (child.classList.contains("board") || child.classList.contains("hand")) {
          continue;
        }
        chrome += child.getBoundingClientRect().height;
      }
      const gaps = Math.max(0, children.length - 1) * gap;
      // Two hand stands together are roughly 0.6 board widths tall.
      const available = (app.clientHeight - padV - gaps - chrome) / 1.6;
      const size = Math.max(110, Math.min(app.clientWidth - padH, available));
      app.style.setProperty("--board-size", `${size}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(app);
    if (menuRef.current) observer.observe(menuRef.current);
    window.addEventListener("resize", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [editing, menuTick]);

  // Match hand piece images to the actual rendered board piece size.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const update = () => {
      const image = board.querySelector(".cell .piece-image");
      if (!image) return;
      const size = image.getBoundingClientRect().width;
      if (size > 0) {
        document.documentElement.style.setProperty("--piece-size", `${size}px`);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(board);
    return () => observer.disconnect();
  }, [editing]);

  const position = game.position;
  const turn = position.turn;

  // Canonicalise the URL on load and persist the starting position, the full
  // kifu, and the explicit language as moves or language change. The top
  // page (no query) stays untouched; every other accepted spelling
  // redirects to the canonical query. The Game is mutated in place, so the
  // version counter drives the effect.
  useEffect(() => {
    if (typeof window === "undefined" || version < 0) return;
    const kifu = game.moveRecords();
    const query = stateToQuery(
      baseSfenRef.current,
      kifu,
      includeSfenRef.current,
      lang,
      includeLangRef.current,
    );
    const target = query === "" ? "" : `?${query}`;
    if (window.location.search !== target) {
      window.history.replaceState(null, "", `${window.location.pathname}${target}`);
    }
    document.title = pageTitle(
      kifu,
      game.japaneseRecords(),
      lang,
      isSanSanSetup(game.position),
    );
    document.documentElement.lang = lang;
  }, [version, game, lang]);

  // Align hand pieces toward each side's own left with a small margin; only
  // when they cannot all fit do they spread evenly with a slight overlap.
  useEffect(() => {
    const update = () => {
      for (const hand of document.querySelectorAll<HTMLElement>(
        ".hand:not(.editor-hand)",
      )) {
        const style = getComputedStyle(hand);
        const avail =
          hand.clientWidth -
          parseFloat(style.paddingLeft) -
          parseFloat(style.paddingRight);
        const pieces = [...hand.querySelectorAll<HTMLElement>(":scope > .hand-piece")];
        const total = pieces.reduce((sum, el) => sum + el.offsetWidth, 0);
        const overflow = total > avail + 0.5;
        hand.classList.toggle("overflow", overflow);
        const overlap =
          overflow && pieces.length > 1
            ? Math.ceil((total - avail) / (pieces.length - 1) + 2)
            : 0;
        hand.style.setProperty("--hand-overlap", `${overlap}px`);
      }
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [version, editing, game, mirrored]);

  const legalMoves = editing ? [] : game.legalMoves();

  const playMove = useCallback(
    (move: Move) => {
      game.play(move);
      setSelected(null);
      setPromotion(null);
      bump();
    },
    [game, bump],
  );

  /** Handle a tap on a board square during play. */
  const tapSquare = (square: Square) => {
    if (game.outcome.result !== "in-progress") {
      setSelected(null);
      return;
    }
    // Tapping the selected piece on its own square deselects it.
    if (
      selected?.kind === "board" &&
      sameSquare(selected.square, square)
    ) {
      setSelected(null);
      return;
    }
    // Destination of the current selection?
    if (selected) {
      const candidates: Move[] = [];
      for (const move of legalMoves) {
        if (selected.kind === "board") {
          if (
            move.kind === "move" &&
            sameSquare(move.from, selected.square) &&
            sameSquare(move.to, square)
          ) {
            candidates.push(move);
          }
        } else if (
          move.kind === "drop" &&
          move.pieceType === selected.pieceType &&
          sameSquare(move.to, square)
        ) {
          candidates.push(move);
        }
      }
      if (candidates.length === 1) {
        playMove(candidates[0]);
        return;
      }
      if (candidates.length === 2) {
        const nonPromote = candidates.find((m) => m.kind === "move" && !m.promote);
        const promote = candidates.find((m) => m.kind === "move" && m.promote);
        if (nonPromote && promote) {
          setPromotion([nonPromote, promote]);
          return;
        }
      }
    }
    // Select a piece of the side to move?
    const piece = position.board[square.rank - 1][square.file - 1];
    if (piece && piece.color === turn) {
      setSelected({ kind: "board", square });
      return;
    }
    setSelected(null);
  };

  /** Handle a tap on a hand piece during play. */
  const tapHand = (color: Color, pieceType: Exclude<PieceType, "K">) => {
    if (editing || game.outcome.result !== "in-progress") return;
    if (color !== turn) return;
    setSelected(
      selected?.kind === "hand" && selected.pieceType === pieceType
        ? null
        : { kind: "hand", pieceType },
    );
  };

  const undo = () => {
    if (game.undo()) {
      setSelected(null);
      setPromotion(null);
      bump();
    }
  };

  const forward = () => {
    if (game.forward()) {
      setSelected(null);
      setPromotion(null);
      bump();
    }
  };

  const startFromEditor = () => {
    const kings = (color: Color) =>
      editorBoard
        .flat()
        .filter((piece) => piece && piece.type === "K" && piece.color === color).length;
    if (kings("sente") !== 1 || kings("gote") !== 1) {
      setEditorError("Each side needs exactly one king.");
      return;
    }
    setEditorError("");
    const position: Position = {
      board: editorBoard.map((row) => row.map((p) => (p ? { ...p } : null))),
      hands: cloneHands(editorHands),
      turn: "sente",
    };
    baseSfenRef.current = serializeSfen(position);
    includeSfenRef.current = true;
    gameRef.current = new Game(position);
    setEditing(false);
    setSelected(null);
    bump();
  };

  const loadSfen = () => {
    try {
      const parsed = parseSfen(sfenInput.trim());
      if (!hasKings(parsed.position)) {
        setSfenError("The position needs exactly one king per side.");
        return;
      }
      baseSfenRef.current = serializeSfen(parsed.position);
      includeSfenRef.current = true;
      gameRef.current = new Game(parsed.position);
      setSfenError("");
      setSelected(null);
      bump();
    } catch (error) {
      setSfenError(error instanceof Error ? error.message : "Invalid SFEN.");
    }
  };

  const tapEditorSquare = (square: Square) => {
    setEditorError("");
    // A hand piece has been picked up: place it on the board. Any displaced
    // board piece is removed from the position (returns to the unused pool).
    if (editorHandPick !== null) {
      const target = editorBoard[square.rank - 1][square.file - 1];
      if (target && target.type === "K") {
        setEditorHandPick(null);
        return;
      }
      const { color, type } = editorHandPick;
      if (editorHands[color][type] === 0) {
        setEditorHandPick(null);
        return;
      }
      const nextBoard = editorBoard.map((row) => [...row]);
      const nextHands = cloneHands(editorHands);
      nextHands[color][type] -= 1;
      nextBoard[square.rank - 1][square.file - 1] = {
        type,
        color,
        promoted: false,
      };
      setEditorBoard(nextBoard);
      setEditorHands(nextHands);
      setEditorHandPick(null);
      return;
    }
    // With no piece type selected, tap a piece to pick it up and tap another
    // square to move it; a captured piece goes to the mover's hand.
    if (editorPiece === null) {
      if (editorMoving === null) {
        if (editorBoard[square.rank - 1][square.file - 1]) {
          setEditorMoving(square);
        }
        return;
      }
      if (sameSquare(editorMoving, square)) {
        setEditorMoving(null);
        return;
      }
      const nextBoard = editorBoard.map((row) => [...row]);
      const moving = nextBoard[editorMoving.rank - 1][editorMoving.file - 1];
      const target = nextBoard[square.rank - 1][square.file - 1];
      if (!moving) {
        setEditorMoving(null);
        return;
      }
      if (target && target.type === "K") {
        setEditorError("A king cannot be captured.");
        return;
      }
      const nextHands = cloneHands(editorHands);
      if (target && target.type !== "K") {
        nextHands[moving.color][target.type] += 1;
      }
      nextBoard[square.rank - 1][square.file - 1] = moving;
      nextBoard[editorMoving.rank - 1][editorMoving.file - 1] = null;
      setEditorBoard(nextBoard);
      setEditorHands(nextHands);
      setEditorMoving(null);
      return;
    }

    const existing = editorBoard[square.rank - 1][square.file - 1];
    if (
      existing &&
      existing.type === editorPiece &&
      existing.color === editorColor &&
      existing.promoted === editorPromoted
    ) {
      const next = editorBoard.map((row) => row.map((p) => (p === existing ? null : p)));
      setEditorBoard(next);
      return;
    }
    const error = canPlaceOnBoard(
      editorBoard,
      editorHands,
      editorColor,
      editorPiece,
      square,
    );
    if (existing && existing.type === "K") {
      setEditorError("A king cannot be captured.");
      return;
    }
    if (error) {
      setEditorError(error);
      return;
    }
    const next = editorBoard.map((row) => [...row]);
    const nextHands = cloneHands(editorHands);
    if (existing && existing.type !== "K") {
      nextHands[editorColor][existing.type] += 1;
    }
    next[square.rank - 1][square.file - 1] = {
      type: editorPiece,
      color: editorColor,
      promoted: editorPromoted,
    };
    setEditorBoard(next);
    setEditorHands(nextHands);
  };

  const addEditorHand = (color: Color) => {
    setEditorError("");
    if (editorPiece === null) return;
    if (editorPromoted) {
      setEditorError("Promoted pieces cannot be placed in hand.");
      return;
    }
    if (editorPiece === "K") {
      setEditorError("Kings cannot be placed in hand.");
      return;
    }
    const error = canAddToHand(editorBoard, editorHands, editorPiece);
    if (error) {
      setEditorError(error);
      return;
    }
    const type = editorPiece as Exclude<PieceType, "K">;
    const next = cloneHands(editorHands);
    next[color][type] += 1;
    setEditorHands(next);
  };

  const removeEditorHand = (color: Color, type: Exclude<PieceType, "K">) => {
    if (editorHands[color][type] === 0) return;
    setEditorError("");
    setEditorHands({
      sente: { ...editorHands.sente },
      gote: { ...editorHands.gote },
      [color]: { ...editorHands[color], [type]: editorHands[color][type] - 1 },
    });
  };

  // Legal destinations for the current selection.
  const destinations = new Set<string>();
  if (selected) {
    for (const move of legalMoves) {
      if (
        (selected.kind === "board" &&
          move.kind === "move" &&
          move.from.file === selected.square.file &&
          move.from.rank === selected.square.rank) ||
        (selected.kind === "hand" &&
          move.kind === "drop" &&
          move.pieceType === selected.pieceType)
      ) {
        destinations.add(`${move.to.file}-${move.to.rank}`);
      }
    }
  }

  const inGame = !editing;
  // Standard shogi/SFEN orientation: file 1 is rightmost from Sente's side.
  // The mirror button reverses columns only (left-right flip), keeping ranks
  // and hand stands in place.
  const viewRows = [0, 1, 2];
  const viewCols = mirrored ? [0, 1, 2] : [2, 1, 0];

  const renderHand = (color: Color) => {
    const hand = handOf(position, color);
    const mine = inGame && color === turn;
    return (
      <div className={`hand${color === "gote" ? " gote" : ""}`}>
        {HAND_ORDER.flatMap((type) => {
          const count = hand[type];
          const isSelected =
            mine && selected?.kind === "hand" && selected.pieceType === type;
          const sample = { type, color, promoted: false };
          return Array.from({ length: count }, (_, index) => (
            <button
              key={`${type}-${index}`}
              type="button"
              className={`hand-piece${mine ? " selectable" : ""}${isSelected ? " selected" : ""}`}
              onClick={() => tapHand(color, type)}
            >
              <img
                className="piece-image"
                src={pieceImage(sample)}
                alt={kanjiOf(sample)}
              />
            </button>
          ));
        })}
      </div>
    );
  };

  const renderEditorHand = (color: Color) => (
    // Tapping empty space adds the selected piece; tapping a hand piece picks
    // it up to place on the board, or deletes one if tapped again.
    <div
      className="hand editor-hand"
      onClick={() => {
        setEditorHandPick(null);
        if (editorMoving !== null) {
          const piece = editorBoard[editorMoving.rank - 1][editorMoving.file - 1];
          if (piece) {
            if (piece.type === "K") {
              setEditorError("Kings cannot be placed in hand.");
              return;
            }
            setEditorError("");
            const nextBoard = editorBoard.map((row) => [...row]);
            nextBoard[editorMoving.rank - 1][editorMoving.file - 1] = null;
            const nextHands = cloneHands(editorHands);
            nextHands[color][piece.type] += 1;
            setEditorBoard(nextBoard);
            setEditorHands(nextHands);
            setEditorMoving(null);
            return;
          }
        }
        addEditorHand(color);
      }}
    >
      {HAND_ORDER.flatMap((type) => {
        const count = editorHands[color][type];
        const pieceSample = { type, color, promoted: false };
        const picked =
          editorHandPick !== null &&
          editorHandPick.color === color &&
          editorHandPick.type === type;
        return Array.from({ length: count }, (_, index) => (
          <button
            key={`${type}-${index}`}
            type="button"
            className={`hand-piece${picked ? " selected" : ""}`}
            onClick={(event) => {
              event.stopPropagation();
              setEditorError("");
              if (picked) {
                removeEditorHand(color, type);
                setEditorHandPick(null);
                return;
              }
              setEditorHandPick({ color, type });
              setEditorPiece(null);
              setEditorMoving(null);
            }}
          >
            <img
              className="piece-image"
              src={pieceImage(pieceSample)}
              alt={kanjiOf(pieceSample)}
            />
          </button>
        ));
      })}
    </div>
  );

  const renderBoard = (board: Board, onSquare?: (square: Square) => void) => (
    <div className="board" role="grid" ref={boardRef}>
      {viewRows.map((rankIndex) => (
        <div className="board-row" key={rankIndex}>
          {viewCols.map((fileIndex) => {
            const file = fileIndex + 1;
            const rank = rankIndex + 1;
            const square = { file, rank };
            const piece = board[rankIndex][fileIndex];
            const isDestination = destinations.has(`${file}-${rank}`);
            const isSelectedSquare =
              (selected?.kind === "board" &&
                selected.square.file === file &&
                selected.square.rank === rank) ||
              (editorMoving !== null &&
                editorMoving.file === file &&
                editorMoving.rank === rank);
            return (
              <button
                key={file}
                type="button"
                className={[
                  "cell",
                  isDestination ? "destination" : "",
                  isSelectedSquare ? "selected" : "",
                ].join(" ")}
                onClick={() => (onSquare ? onSquare(square) : tapSquare(square))}
              >
                {piece ? (
                  <img
                    className="piece-image"
                    src={pieceImage(piece)}
                    alt={kanjiOf(piece)}
                  />
                ) : null}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <main
      ref={appRef}
      className="app"
      onClick={(event) => {
        // Tapping outside the menu closes it; tapping outside the board
        // cells and hand pieces clears the selection.
        const target = event.target as HTMLElement;
        if (menuOpen && !target.closest(".menu")) setMenuOpen(false);
        if (target.closest(".cell, .hand-piece, .menu, .dialog")) return;
        setSelected(null);
      }}
    >
      {inGame ? (
        <>
          {renderHand("gote")}
          {renderBoard(position.board)}
          {renderHand("sente")}

          <div className="bottom-bar">
            <div className="icon-group">
              <button
                type="button"
                className="icon-button"
                aria-label="Undo"
                title="Undo"
                disabled={game.moveCount <= 1}
                onClick={undo}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 5 4 10l5 5" />
                  <path d="M4 10h10a6 6 0 0 1 0 12h-2" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Forward"
                title="Forward"
                disabled={!game.canForward()}
                onClick={forward}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M15 5l5 5-5 5" />
                  <path d="M20 10H10a6 6 0 0 0 0 12h2" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Mirror board horizontally"
                title="Mirror board horizontally"
                onClick={() => setMirrored((m) => !m)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 8h18M17 4l4 4-4 4" />
                  <path d="M21 16H3M7 12l-4 4 4 4" />
                </svg>
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Edit position"
                title="Edit position"
                onClick={() => {
                  setEditorBoard(cloneBoard(game.position.board));
                  setEditorHands(cloneHands(game.position.hands));
                  setEditorPiece(null);
                  setEditorPromoted(false);
                  setEditorMoving(null);
                  setEditorHandPick(null);
                  setEditorError("");
                  setEditing(true);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 20h4l11-11-4-4L4 16v4Z" />
                  <path d="M13 7l4 4" />
                </svg>
              </button>
            </div>
            <div className="menu" ref={menuRef}>
              <button
                type="button"
                className="menu-toggle"
                aria-label="Menu"
                aria-expanded={menuOpen}
                onClick={() => {
                  setMenuOpen((open) => !open);
                  setMenuTick((t) => t + 1);
                }}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 6h18M3 12h18M3 18h18" />
                </svg>
              </button>
              {menuOpen && (
                <div className="menu-body">
                  <select
                    className="lang-select"
                    aria-label="Language"
                    value={lang}
                    onChange={(event) => {
                      setLang(event.target.value === "ja" ? "ja" : "en");
                      includeLangRef.current = true;
                    }}
                  >
                    <option value="en">English</option>
                    <option value="ja">日本語</option>
                  </select>
                  <div className="sfen-row">
                    <input
                      type="text"
                      value={sfenInput}
                      placeholder="Paste SFEN here"
                      onChange={(event) => setSfenInput(event.target.value)}
                    />
                    <button type="button" onClick={loadSfen}>Load SFEN</button>
                  </div>
                  {sfenError && <p className="error">{sfenError}</p>}
                </div>
              )}
            </div>
          </div>

          {promotion && (() => {
            const from = promotion[0].kind === "move" ? promotion[0].from : null;
            const source = from
              ? position.board[from.rank - 1][from.file - 1]
              : null;
            const promoted = source ? { ...source, promoted: true } : null;
            return (
              <div className="dialog-backdrop">
                <div className="dialog">
                  <p>Promote?</p>
                  <div className="dialog-actions">
                    {promoted && (
                      <button type="button" onClick={() => playMove(promotion[1])}>
                        <img
                          className="piece-image"
                          src={pieceImage(promoted)}
                          alt="Promote"
                        />
                      </button>
                    )}
                    {source && (
                      <button type="button" onClick={() => playMove(promotion[0])}>
                        <img
                          className="piece-image"
                          src={pieceImage(source)}
                          alt="Do not promote"
                        />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}

        </>
      ) : (
        <>
          <div className="editor-color">
            <button
              type="button"
              className={editorColor === "sente" ? "selected" : ""}
              onClick={() => setEditorColor("sente")}
            >
              Sente
            </button>
            <button
              type="button"
              className={editorColor === "gote" ? "selected" : ""}
              onClick={() => setEditorColor("gote")}
            >
              Gote
            </button>
            <button
              type="button"
              className={`editor-promote${editorPromoted ? " selected" : ""}`}
              disabled={
                editorPiece === null || !PROMOTABLE_EDITOR_TYPES.includes(editorPiece)
              }
              onClick={() => setEditorPromoted((p) => !p)}
            >
              Promote
            </button>
          </div>
          <div className="editor-pieces">
            {EDITOR_TYPES.map((type) => {
              const used = editorUsed(editorBoard, editorHands, type);
              const promoted = editorPromoted && PROMOTABLE_EDITOR_TYPES.includes(type);
              const sample = { type, color: editorColor, promoted };
              return (
                <button
                  key={type}
                  type="button"
                  className={`hand-piece${editorPiece === type ? " selected" : ""}`}
                  onClick={() => {
                    if (editorPiece === type && !editorPromoted) {
                      setEditorPiece(null);
                      setEditorMoving(null);
                      return;
                    }
                    setEditorPiece(type);
                    setEditorPromoted(false);
                    setEditorMoving(null);
                    setEditorHandPick(null);
                  }}
                >
                  <img
                    className="piece-image"
                    src={pieceImage(sample)}
                    alt={kanjiOf(sample)}
                  />
                  <span className="count">{used}/{pieceLimit(type)}</span>
                </button>
              );
            })}
          </div>
          {renderEditorHand("gote")}
          {renderBoard(editorBoard, tapEditorSquare)}
          {renderEditorHand("sente")}
          {editorError && <p className="error">{editorError}</p>}
          <div className="editor-actions">
            <button
              type="button"
              onClick={() => {
                // Keep the two kings so the position stays valid.
                const board = emptyBoard();
                for (const row of editorBoard) {
                  for (const piece of row) {
                    if (piece && piece.type === "K") {
                      board[piece.color === "sente" ? 2 : 0][piece.color === "sente" ? 2 : 0] = { ...piece };
                    }
                  }
                }
                setEditorBoard(board);
                setEditorHands({ sente: emptyHand(), gote: emptyHand() });
                setEditorError("");
              }}
            >
              Clear
            </button>
            <button type="button" onClick={startFromEditor}>Play from here</button>
            <button type="button" onClick={() => { setEditing(false); setEditorError(""); }}>Cancel</button>
          </div>
        </>
      )}
    </main>
  );
}

function cloneDefaultBoard(): Board {
  return initialPosition().board.map((row) => row.map((piece) => (piece ? { ...piece } : null)));
}
