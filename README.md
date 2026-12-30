# 3x3 Shogi GUI

A 3x3 shogi board app for mobile web (iPhone Safari first). Built with
Next.js (App Router), TypeScript, and a static export served from
GitHub Pages.

**Play: https://shogigod.github.io/3x3-shogi/**

## What it is

3x3 shogi has no official starting setup: any position within the piece
types and per-side counts of honshogi is allowed. This app ships a
default position (two kings on the diagonal corners, one silver and one
pawn in hand for each side — the classic "3san-shogi" subset) and lets
you edit the initial position freely within those limits.

The app is a board GUI, not a solver. It never suggests moves.

## Rules implemented

- Full legal move generation for all honshogi piece types on a 3x3
  board, including drops.
- No moves that leave the mover's king in check; only evasions are
  generated while in check.
- No double pawn (nifu).
- No pawn-drop mate (uchifuzume).
- No dead-piece drops: pawn and lance on the far rank, knight on the two
  far ranks.
- Promotion zone is the single far rank. Promotion is optional when a
  move starts or ends in the zone, and forced for a pawn, lance, or
  knight whose unpromoted form would be dead on the destination.
- Checkmate and stalemate (a side with no legal move loses).
- Sennichite: the same position (board, hands, side to move) occurring
  four times is a draw.
- Perpetual check: if one side checked after every one of its moves
  within that repetition, it loses instead.

## How to play

- Tap a piece on the board or in your hand: legal destinations are
  highlighted. Tap a highlighted square to move or drop.
- When both promoting and not promoting are legal, a dialog asks. Forced
  promotions are applied without asking.
- Undo, board flip, and reset are available under the board.
- "Edit position" opens an initial-position editor: pick a side and a
  piece type, then tap squares to place or remove pieces, or use the "+"
  empty area of either hand stand to add pieces to that hand. Piece counts are the
  full honshogi totals shared across both sides, the board, and both
  hands (2 kings, 2 rooks, 2 bishops, 4 golds, 4 silvers, 4 knights,
  4 lances, 18 pawns), so one side may use both rooks if the other uses
  none. Kings are limited to one per side and can only be placed on the
  board; each side needs exactly one king.
- The URL query stores a canonical `sfen` (starting position, no trailing
  ply) and/or a canonical `kifu` (compact natural notation), so copying
  the URL shares the whole game and reloading replays the moves to
  restore Undo and repetition history. Once any move is played, the
  canonical query is `kifu=...&sfen=...&lang=...` — `kifu` always comes
  first, and both `sfen` (even for the default initial position) and
  `lang` (default `en`) are always present. An `sfen`-only permalink
  likewise carries `lang` (`sfen=...&lang=en`). Non-canonical spellings
  (ply-bearing SFEN, legacy `kif`/`moves`, USI coordinates, rank letters,
  `%20` separators, bad `lang` values, wrong parameter order) redirect
  there. On the top page `/` there is no query and no redirect; an
  explicit `?lang=ja` or `?lang=en` there is kept as-is without
  redirecting. `lang` is reflected in the document title: compact
  English kifu with `3x3 Shogi` under `lang=en`, Japanese kifu under
  `lang=ja` (`☗2二銀☖1二玉☗3二玉 - 3三将棋` whenever the total piece
  inventory is the SSPP 3san-shogi set regardless of placement, `9マス将棋`
  otherwise); the URL `kifu`
  parameter stays in English compact notation. The menu holds a
  language switcher. A SFEN string can also be pasted directly into the menu's
  SFEN input.

Note: repetition counting starts from the position a URL or SFEN was
loaded with.

## Development

```sh
pnpm install
pnpm dev      # dev server
pnpm test     # unit + property tests
pnpm build    # static export into out/
```

## Testing

The engine is covered by 84 tests:

- Movement fixtures for every piece type (base and promoted) from all
  nine squares, for both colors, with blocking and capture cases.
- Filter fixtures: check evasions, nifu, uchifuzume, dead drops, forced
  and optional promotion.
- Perft regression values from the default position
  (depth 1–4: 14 / 135 / 936 / 5385).
- Mate, stalemate, sennichite, and perpetual-check fixtures.
- State transitions with exact undo restoration.
- Canonical kifu notation fixtures and SFEN / canonical URL-query
  roundtrip property tests (fast-check) over random legal playouts.

## Deployment

`.github/workflows/pages.yml` runs the tests, builds the static export,
and deploys `out/` to GitHub Pages with a `basePath` of
`/3x3-shogi`.

## Piece images

The piece images in `public/pieces/` come from `hitomoji` and are
dedicated to the public domain under CC0. The gote piece assets are
already drawn rotated 180 degrees, matching the viewing angle of Gote.

## License

MIT (code); CC0 (piece images)
