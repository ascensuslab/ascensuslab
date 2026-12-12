// Her 360° videos (VID1, 2026-12-12 — `characters.turn.videos` = [{ url, poster?, label }], docs/changes/2026-12-12-turn-videos-vid1.md).
//   Under her turn and the sheet, before Extras, as a .ch-group ("360° videos"): one card per video — the stored original
//   played muted, looped and inline with the browser's controls, its first-frame poster while it loads (preload metadata,
//   no autoplay: several 10–25 MB originals on one page), its label under it. A character with no video draws nothing, so
//   the page is as it was.

import { SLOT_COPY, type TurnVideo } from "./slotsModel";

export default function TurnVideos({ videos }: { videos: readonly TurnVideo[] | undefined }) {
  if (!videos?.length) return null;
  return (
    <div className="ch-group ch-vgroup" data-role="videos">
      <span className="gl">{SLOT_COPY.videos}</span>
      <div className="tiles">
        {videos.map((v) => (
          <figure key={v.url} className="ch-vid" data-video={v.label}>
            <video
              src={v.url}
              poster={v.poster}
              muted
              loop
              playsInline
              controls
              preload="metadata"
              aria-label={SLOT_COPY.videoAria(v.label)}
              controlsList="nodownload noremoteplayback"
              disablePictureInPicture
            />
            <figcaption className="tag">{v.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
