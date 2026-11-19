// Group — the .rs-grouphead block (label · rule · optional state tag) the older screens use (Costs, the batch monitor).

/** Group header — designed .rs-grouphead (label · rule · optional state tag). */
export function Group({
  title,
  tag,
  tagBad,
  children,
}: {
  title: string;
  tag?: string;
  /** red state tag (e.g. a blocked "mixed" selection) instead of the ok green */
  tagBad?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="rs-group">
      <div className="rs-grouphead">
        <h4>{title}</h4>
        <span className="rule" />
        {tag && <span className={`rs-tag ${tagBad ? "bad" : ""}`}>{tag}</span>}
      </div>
      {children}
    </div>
  );
}
