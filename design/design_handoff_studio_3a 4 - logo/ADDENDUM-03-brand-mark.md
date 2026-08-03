# Addendum 03 — brand mark

The founder picked the logo. This addendum adds it and updates the four files it touches. Nothing else in the spec changes.

## The mark

**Four corner registration ticks forming an implied frame** — crop marks from a contact sheet, and deliberately the same shape the selection outline already draws around a chosen tile. `RS` in JetBrains Mono 500 sits inside it at 24px and above.

**Wordmark**: `realstagram`, lowercase, JetBrains Mono 500, `letter-spacing: -0.05em`. Not Archivo — the founder chose the mono alternate, which matches the mono/sans split the rest of the system runs on.

There is no container, no fill and no hue. The mark inherits `currentColor`, so **dark mode needs no override and no second asset** — the rail mark themes for free.

## Files added

```
assets/mark.svg        frame only, no letters — favicon, app icon, ≤20px, any font-less context
assets/mark-rs.svg     frame + RS — ≥24px, requires JetBrains Mono to be loaded
assets/logo.svg        full horizontal lockup, viewBox 0 0 170 32 — same font caveat
foundations/brand.html sizes, clear space, misuse, and which file to use where
```

## Files changed

```
components/sheet.css           .rs-mark rewritten — see below
components/controls.html       mark markup updated in the rail group
screens/studio-3a-gallery.html
screens/studio-3a-dark.html    all three Studio screens now carry the new mark
screens/studio-3a-1280.html
```

`.rs-mark` is no longer a filled ink square. It is now:

```css
.rs-mark{position:relative;width:26px;height:26px;display:grid;place-items:center;
  color:var(--rs-text);font-family:var(--rs-font-mono);font-size:7.5px;font-weight:500}
.rs-mark i{position:absolute;width:27%;height:27%;border:1.5px solid currentColor}
/* + the four :nth-child corner rules */
```

```html
<span class="rs-mark"><i></i><i></i><i></i><i></i>RS</span>
```

Four empty `<i>` elements, one per corner. If that offends you, a single element with four `linear-gradient` backgrounds works identically — but keep `currentColor`, because that's what makes the theme flip free.

## Two rules worth honouring

1. **Below 20px the letters come out.** Use `mark.svg` (frame only) for the favicon and anything smaller than the rail mark. `RS` at 16px is mush.
2. **Prefer the CSS mark inside the app**, the SVGs only at the product's edges — favicon, OG image, email, anything outside the React tree. The CSS version inherits colour; an `<img>` doesn't.

Border weight steps 3 / 2 / 1.5 / 1px as the box shrinks rather than scaling linearly, so the frame stays crisp on the pixel grid. `brand.html` shows every size, the clear-space rule (= one tick length) and four misuses.

## Unchanged

Tokens, layout, components, the 1280 spec and the lightbox are all untouched. Ignore any earlier screenshot showing a black `RS` square in the rail — that's the old mark.
