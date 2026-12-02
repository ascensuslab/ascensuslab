// SS1e/SS1f: what Your tries adds on a tile — who made it (team mode; bottom right) and, while picking, its check (top
// right). `data-try` is how the strip's pick handler finds the tile's key. `picked` null = not picking.
export function TileMarks({ k, maker, picked }: { k: string; maker: string | null; picked: boolean | null }) {
  return (
    <>
      <span data-try={k} hidden />
      {maker ? (
        <span className="st-maker" title={`Made by ${maker}`}>
          {maker}
        </span>
      ) : null}
      {picked !== null ? <span className={`st-pick${picked ? " on" : ""}`} aria-label={picked ? "Picked" : "Not picked"} /> : null}
    </>
  );
}
