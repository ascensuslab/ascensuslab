// What Your tries adds on a tile (SS1e/SS1f; SS3, 2026-12-03 in the Feed's look): the tick box top left — hidden until
// hover, where a click on it starts picking with this try (`data-pick`); while picking, shown on every tile, black when
// picked — and the white tag bottom left: "Try 9", with who made it in team mode ("Try 9 · daniel"). `data-try` is how
// the strip's handlers find the tile's key. `picked` null = not picking.
// SV2 (2026-12-03): `saved` = the Saved folders holding the try's output — All generations' saved tag (the filled
// bookmark, the first folder · +N, every folder in the tooltip), top right; not a button here (the tile is one).
import TileTag from "@/components/ui/TileTag";
import { Glyph } from "@/components/saved/SavePicker";
import { savedTagOf } from "@/components/feed/useSavedMarks";
import "@/components/trending/trending.css"; // the tick box (.tr-chk) and the tags (.tr-sv) are Trending's parts

export function TileMarks({ k, no, maker, picked, saved = [] }: { k: string; no: number; maker: string | null; picked: boolean | null; saved?: readonly string[] }) {
  return (
    <>
      <span data-try={k} hidden />
      <span className={`tr-chk${picked === null ? " hov" : picked ? " on" : ""}`} data-pick aria-hidden="true">
        {picked ? Glyph.tick(12) : null}
      </span>
      {saved.length ? <TileTag className="tr-sv st-svd" tag={savedTagOf(saved)} icon={Glyph.bookmark(10, true)} /> : null}
      <TileTag className="tr-sv" tag={{ name: `Try ${no}`, date: maker ?? "", tip: maker ? `Try ${no} · made by ${maker}` : `Try ${no}` }} />
    </>
  );
}
