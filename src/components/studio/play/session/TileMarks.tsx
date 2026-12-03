// What Your tries adds on a tile (SS1e/SS1f; SS3, 2026-12-03 in the Feed's look): the tick box top left — hidden until
// hover, where a click on it starts picking with this try (`data-pick`); while picking, shown on every tile, black when
// picked — and the white tag bottom left: "Try 9", with who made it in team mode ("Try 9 · daniel"). `data-try` is how
// the strip's handlers find the tile's key. `picked` null = not picking.
import TileTag from "@/components/ui/TileTag";
import { Glyph } from "@/components/saved/SavePicker";

export function TileMarks({ k, no, maker, picked }: { k: string; no: number; maker: string | null; picked: boolean | null }) {
  return (
    <>
      <span data-try={k} hidden />
      <span className={`tr-chk${picked === null ? " hov" : picked ? " on" : ""}`} data-pick aria-hidden="true">
        {picked ? Glyph.tick(12) : null}
      </span>
      <TileTag className="tr-sv" tag={{ name: `Try ${no}`, date: maker ?? "", tip: maker ? `Try ${no} · made by ${maker}` : `Try ${no}` }} />
    </>
  );
}
