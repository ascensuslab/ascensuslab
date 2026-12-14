// Saved · the grid while a sort's order is not here yet (SV3): the site's skeleton sheen (.rs-skel, rs.css §7; the
// Library's SkeletonCells) in the reels' own columns and shape. Never a tile that would move after.

export default function SavedWait({ cols, square, phone }: { cols: number; square: boolean; phone: boolean }) {
  return (
    <div
      className={`tr-grid svd-wait${phone ? " phone" : ""}${square ? " square" : ""}`}
      style={phone ? undefined : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      role="status"
      aria-busy="true"
      aria-label="Loading"
      data-saved-wait
    >
      {Array.from({ length: phone ? 12 : cols * 3 }, (_, i) => (
        <div key={i} className="c" aria-hidden="true">
          <span className="rs-skel" />
        </div>
      ))}
    </div>
  );
}
