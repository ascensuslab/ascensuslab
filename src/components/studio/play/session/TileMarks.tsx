// What Your tries adds on a tile (SS1e/SS1f; SS3, 2026-12-03 in the Feed's look): the tick box top left — hidden until
// hover, where a click on it starts picking with this try (`data-pick`); while picking, shown on every tile, black when
// picked — and the white tag bottom left: who made it, in team mode ("daniel"; TN1, Bartolic 12-14: "i dont see the point
// of having "try [number]" remove that part just display the name of who generated" — no tag without a name). `data-try`
// is how the strip's handlers find the tile's key. `picked` null = not picking.
// SV2 (2026-12-03): `saved` = the Saved folders holding the try's output — All generations' saved tag (the filled
// bookmark, the first folder · +N, every folder in the tooltip), top right; not a button here (the tile is one).
// UN1 (2026-12-17, Bartolic: "unsave content in sessions … one click to unsave"): `onUnsave` — on hover a saved try's
// corner wears the one-click Unsave (the white square, the bookmark with a minus; out of every folder, Undo in the
// toast); the tag steps left beside it. Not while picking (a tap there picks).
import TileTag from "@/components/ui/TileTag";
import { UnsaveMark } from "@/components/saved/unsave";
import { Glyph } from "@/components/saved/SavePicker";
import { savedTagOf } from "@/components/feed/useSavedMarks";
import "@/components/trending/trending.css"; // the tick box (.tr-chk) and the tags (.tr-sv) are Trending's parts

export function TileMarks({ k, maker, picked, saved = [], onUnsave }: { k: string; maker: string | null; picked: boolean | null; saved?: readonly string[]; onUnsave?: () => void }) {
  return (
    <>
      <span data-try={k} hidden />
      <span className={`tr-chk${picked === null ? " hov" : picked ? " on" : ""}`} data-pick aria-hidden="true">
        {picked ? Glyph.tick(12) : null}
      </span>
      {saved.length && onUnsave && picked === null ? <UnsaveMark inside className="st-unsave" onPress={onUnsave} size={12} /> : null}
      {saved.length ? <TileTag className="tr-sv st-svd" tag={savedTagOf(saved)} icon={Glyph.bookmark(10, true)} /> : null}
      {maker ? <TileTag className="tr-sv" tag={{ name: maker, date: "", tip: `Made by ${maker}` }} /> : null}
    </>
  );
}
