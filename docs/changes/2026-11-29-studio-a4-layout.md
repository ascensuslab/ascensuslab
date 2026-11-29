# SL1 · Studio layout A4: Image Studio + Video Studio (2026-11-29, agency agent)

**Claim:** `src/components/studio/play/StudioPlay.tsx`, `src/components/studio/play/CharacterMenu.tsx` (new),
`src/components/studio/play/PickSheet.tsx` (only `UploadTab` exported), `src/components/studio/play/play.css` (the SL1 block).

**Ask (Adam + Daniel):** reorganise `/studio/images` and `/studio/videos` to the approved mockup "A4": three numbered
steps on the left, the try at its true ratio with what it was sent with on the right.

**Left column**
- **1 · Engine and character.** The engine picker (unchanged) left the title row. Next to it, a Character card
  (her face, "Character", her name) opens a menu on the popup glass (AnchoredPop + `.bp-menu`, as the engine picker).
  The menu has a search, every character (face, name, ✓ on the current one) and "Nobody". It replaces the chips,
  and there is no native select.
- **2 · Pictures / Media.** First comes the tray, "Sent with the prompt · n of N · in this order". It keeps the numbered
  thumbnails, ×, the + slot and Clear; the + slot still opens the full sheet. Under it, "Add pictures" has the tabs
  Her photos · Templates · Trending · Upload over one grid. A tap adds the picture to the tray or takes it out. The whole
  step is still the drop zone.
- **3 · Prompt.** Pinned at the bottom of the column. It holds the Template menu (TE1/TE2, unchanged) in the step's header,
  the prompt box, the Settings (folded, with a one-line summary such as "1k · default · default"), then Tries and Generate.

**Video Studio sources (nothing removed)**
- **Her photos / Templates:** her reference pictures, in tabs.
- **Trending tab:** "For <agency>" (or Newest) reels. A tap opens the existing sheet on that reel to take a frame, or
  the reel itself as a video reference (trimmed to `REF_VIDEO_MAX_S`, as before). "Browse all" opens the sheet's
  Trending tab.
- **Upload tab:** the sheet's own Upload tab (pictures and videos, the library's references folder).
- **Saved, Characters, Library, My results:** in step 2, behind the tray's + slot (the full sheet, as before).
- Studio has no audio source.

**Right side**
- The try card's header, the "Next" row and the "Your tries" strip are unchanged.
- The media shows at its true ratio: a size container plus `aspect-ratio`, with no letterbox bars.
- A side panel shows, once the try has ended:
  - the prompt used (`@ImageN` in blue; it scrolls when long);
  - the numbered "Sent with it" thumbnails;
  - "Engine": the model · her name;
  - **Use again.**
- The panel reads the run's stamp with `getRun` once per try.
- **Use again** calls `openedDraft` (the same restore as the strip tap and `?open=`). It puts back the engine, the
  character (when the stamp has one), the tray, the prompt and the settings. For a run without a stamp, the try's model
  id is the fallback. Nothing is sent; a toast says so.

**Phone (390)**
- Stacked: the try first (the panel under the picture), then steps 1 and 2.
- Step 3 stays pinned and compact: the tray's thumbs sit in its header, the @ hint is hidden and the prompt box is shorter.

**Gates**
- `npx tsc --noEmit` 0 · `npm run lint` 0 errors (45 warnings; none new in these files).
- `wan:golden` 7/7 · `studio:play-golden` 40/40 · `edit:golden` 25/25 (no repin).
- `npm run build` clean (node 22).

**Walk**
- The real StudioPlay was mounted on a throwaway public page with stand-in answers for every read; writes were refused.
  The page was deleted afterwards and never committed.
- Checked at 1440 light + dark and at 390 light:
  - the character menu (open, search, pick, Nobody);
  - the 4 tabs, adding to the tray, Clear;
  - Settings open and folded;
  - Use again;
  - a Trending reel opening the sheet.
- No console errors and no horizontal scroll. Generate was never pressed.

**Not verified**
- The reel's frame / clip flow end to end (it needs the server).
- The toast host (no app shell on the walk page).
- A logged-in walk (no walk account on this Mac).

## SL1b · The try panel's order (2026-11-29, agency agent)

**Ask (Adam):** with a long prompt the panel had to be scrolled to reach the pictures, the engine and Use again.
**Now:** the panel reads, top down, **Use again** (full width, the panel's main button, still the quiet style), **Engine · character**
("Engine" when the try had no character), **Sent with it**, then **Prompt**. The first three never shrink; the prompt takes the
height left and scrolls inside its own box (a thin ring, `overscroll-behavior: contain`), with a **Copy** button beside its label
("Copied" for 1.4 s). The panel stays the picture's height; a short prompt keeps its box at its own size. Phone (≤ 700): the panel
sits under the picture in the same order, the prompt box capped at `min(220px, 32vh)`. Files: `StudioPlay.tsx` (the panel),
`play.css` (the SL1 block).
**Gates:** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · studio:play-golden 47/47 · edit:golden 25/25 (no repin) ·
build clean.
**Walk:** the real StudioPlay on a throwaway public page with stand-in reads (writes refused), a 2,100-character prompt and 3 sent
pictures, Image and Video Studio, 1440 light + dark and 390 light: Use again, Engine · character and the 3 thumbnails in view with no
panel scroll (panel 535 px = the picture area), the prompt box scrolls on its own, Copy → Copied; 0 console errors, no horizontal
scroll. The page was deleted afterwards and never committed. **Not verified:** a logged-in walk; the clipboard's content itself.

## SL1c · Step 3 taller by its top edge (2026-11-29, agency agent)

**Ask (Adam):** long prompts meant scrolling inside a small box. **Now:** step 3 has a grab bar on its top hairline (`role="separator"`,
"Resize the prompt", `cursor: ns-resize`). Dragging it up makes the step taller and the extra goes to the prompt box only; Settings,
Tries and Generate stay at the foot. Dragging down shrinks it back to today's size (the least). The most: the step's top at the middle
of the window (50 % of its height, Adam's correction), so step 1 always shows and step 2 scrolls behind. Double-click = the default;
with the bar focused, ↑ ↓ move 24 px. The chosen extra is kept per person (`useTeam().actor.id`) and per Studio in localStorage
(`studio-play:v1:<studio>:prompt-grow:<id>`, try/catch); the window's size and the step's own content (Settings opened) clamp what
shows, not what was chosen. The box's own corner grip is gone. Phone (≤ 700): no bar, today's compact step (still sticky). Files:
`usePromptGrow.ts` (new), `StudioPlay.tsx` (the bar), `play.css` (the SL1c rules).
**Gates:** tsc 0 · lint 0 errors (45 warnings, none new) · wan:golden 7/7 · studio:play-golden 47/47 · edit:golden 25/25 (no repin) ·
build clean.
**Walk:** the real StudioPlay on a throwaway public page with stand-in reads (writes refused), a 2,600-character prompt and 2 pictures,
Image and Video Studio, 1440 × 900 light + dark and 390 light, real mouse and key events: default top 636 px (prompt 98) → dragged to the
max, top 450 = 50 % (prompt 284) → down to the min (636 / 98) → double-click back to 636 → ↑ ×3 = +72, ↓ = +48 → reload keeps +48 →
window 700 high: top 350 (50 %), back to 900: 450 again. Generate stayed at 886 throughout. 0 console errors, no horizontal scroll;
390: no bar, the box 76 px, the step still sticky. The page was deleted afterwards and never committed. **Not verified:** a logged-in
walk (the person's id in the key; the walk had none, so the key ended in `me`); Safari / touch screens at desktop width.
