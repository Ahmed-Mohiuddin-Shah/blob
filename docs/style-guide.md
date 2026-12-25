# BLOB UI style guide (canonical)

**Source of truth for all UI work on the website.** Tokens live in `app/globals.css`. The app follows the same design; its version is `DESIGN.md` in the app repo.

## The idea

Two voices.

- **Zune:** enormous, light, lowercase titles on the content margin.
- **Bloby:** soft organic shapes you want to press.

Stickers are the only decoration. Everything around them is ink on paper.

## Rules

1. **Liquid.** When two coloured blobs meet, split or change place, they stretch and merge like liquid. Only plain coloured blobs do this. Pictures and text stay sharp and sit on top.
2. **One shape per item.** `lib/blob-shape.ts` picks the blob from the item's id, so it never changes between visits. Hover and press morph it.
3. **The gradient means something.** It marks the main action, the current tab, a favourite and loading. The home page has one panel in it. Nothing else.
4. **Busy feedback.** Every control that waits must show it: `.btn-busy` or `BusyButton`. Disable the control and keep its label.
5. **Lucide icons** (`lucide-react`), 20px, stroke 1.75.

## Fonts

- **Selawik**, self-hosted in `public/fonts/` with its licence. It replaced Segoe UI, whose licence doesn't allow public hosting.
- `.zune-title`: page titles. Light, lowercase.
- `.name-title`: names that people typed. Keeps their capitals.
- `.section-title`: headings inside a page.
- Body `font-sans`. Labels `font-semibold`. Nothing smaller than 12px.
- Never clip titles: descenders must stay visible.

## Colours

| Token | Light | Dark |
|---|---|---|
| `background` | `#ffffff` | `#000000` |
| `surface` | see `globals.css` | see `globals.css` |
| `pink-text` | `#c81458` | `#ff6fa3` |

Both themes, taken from the logo:

- `accent-pink` `#ff2e7a`, `accent-coral` `#ff5f52`, `accent-orange` `#fdaf26` (gold)
- `bg-accent-gradient` runs through all three. Text on it is `on-accent` (`#250621`), never white: white fails contrast.
- Small pink text uses `pink-text`, never `accent-pink`.
- Errors use `danger`. Orange is brand, never a warning.

Every text and background pair is at least 4.5:1 in both themes (3:1 for titles).

## Shapes

- Buttons and pills: fully round. Cards: `rounded-card`. Fields: `rounded-field`. Pictures: `rounded-media`.
- Blobs: `.blob-a` to `.blob-d`, with `.blob-morph` for hover and `.blob-breathe` for the slow idle motion.
- Prints look like paper (`PrintPaper`): square corners and a paper edge.

## Shared pieces

| Piece | Use |
|---|---|
| `Logo` | The full logo, 48px or more, never redrawn. The browser tab and the Stickers tab show only the smiling sticker |
| `PageTitle`, `SectionHeading`, `BackLink` | Tops of pages and sections |
| `.btn` with `.btn-accent`, `.btn-solid`, `.btn-quiet` | Buttons. One accent button per view |
| `StickerWell`, `BlobWell` | A sticker or picture sitting on its blob |
| `LiquidTabs`, `LiquidMarker` | One choice out of a few; the blob pours to the new one |
| `LiquidSpinner`, `LiquidBurst` | Loading; a favourite throwing drops |
| `MetaBalls` | Large flowing blobs. One per page at most: home and sign-in. Stops when off screen |
| `EditorShell` | Frame and colours around the editor package |

Avatars are always [blobatar](https://blobatar.dev/) from `username`, never the Zitadel picture.

## Page changes

- `PageTransition` wraps every page. Going deeper slides forward, going back slides back, tabs crossfade. 400ms at most.
- `MorphSource` on a card and `MorphTarget` on its page make the picture grow into place. Use the same name on both.
- The card's picture is remembered, so `loading.tsx` can show it at once. A new detail page needs a loading page that does this.
- React doesn't animate the browser's own Back and Forward, so `page-transition.tsx` does.
- Browsers without view transitions change page at once.

## Layout and access

- `max-w-7xl` with `px-5 sm:px-8`. Phones get the tab bar at the bottom.
- Touch targets are at least 44px. Focus is always visible.
- Reduced motion turns every animation off.
- The current tab must be readable before JavaScript runs: `.liquid:not([data-on])` in `globals.css` handles it.

## Don't

- Small uppercase labels above titles, gradient text, glass or blur, glows, cards inside cards, side stripes
- White text on the gradient
- White or grey boxes around stickers
- Icon packs other than Lucide, or emoji as icons
- Async buttons without busy feedback
