// Settings' section head (the 2026-12-15 redesign, docs/SETTINGS.md): every section of the page opens with the title row
// of the design kit (docs/DESIGN.md "Title row": 60 high, the title 20/600, the meta 12.5 mute beside it, its controls 28 on
// the right, the light hairline under it), then the section's body. The frame (SettingsPage) draws the sidebar; each
// section draws its own head + body, so a section is one component in its own file. Styles: section.css.
import type { ReactNode } from "react";

export function SectionHead({ title, meta, children }: { title: string; meta?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sx-head" data-settings-head>
      <h1 className="sx-title">{title}</h1>
      {meta ? <span className="sx-meta">{meta}</span> : null}
      <span className="sx-sp" />
      {children ? <div className="sx-actions">{children}</div> : null}
    </div>
  );
}

/** The section's body under its head: 20 / 24 padding, its groups 22 apart. */
export function SectionBody({ children }: { children: ReactNode }) {
  return <div className="sx-body">{children}</div>;
}

/** A group's label inside a section ("Members 6", "Atlas Cloud 3"), 15/600 + a mute count, its controls on the right. */
export function GroupLabel({ title, count, children }: { title: string; count?: number | string; children?: ReactNode }) {
  return (
    <div className="sx-group">
      <h2 className="sx-gtitle">{title}</h2>
      {count !== undefined ? <span className="sx-count">{count}</span> : null}
      <span className="sx-sp" />
      {children}
    </div>
  );
}
