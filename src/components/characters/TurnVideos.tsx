// Her 360° videos (VID1, 2026-12-12 — `characters.turn.videos` = [{ url, poster?, label }], docs/changes/2026-12-12-turn-videos-vid1.md).
//   Under her turn and the sheet, before Extras, as a .ch-group ("360° videos"): one card per video — the stored original
//   played muted, looped and inline with the browser's controls, its first-frame poster while it loads (preload metadata,
//   no autoplay: several 10–25 MB originals on one page), its label under it. A character with no video draws nothing, so
//   the page is as it was.
// VID2 (2026-12-12): the originals are 10-bit HEVC, which Firefox and many Windows browsers cannot decode. A video with an
//   `h264` copy (8-bit 4:2:0, faststart, CRF 18 — derived, the original stays as stored) lists it as the FIRST <source>,
//   the original second: a browser takes the first source it says it can play and does not fall back once a source it
//   chose fails to decode (Windows can claim HEVC and fail on 10-bit), and at CRF 18 the copy looks the same. Without a
//   copy the original is the only source, as before.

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
              poster={v.poster}
              muted
              loop
              playsInline
              controls
              preload="metadata"
              aria-label={SLOT_COPY.videoAria(v.label)}
              controlsList="nodownload noremoteplayback"
              disablePictureInPicture
            >
              {v.h264 && <source src={v.h264} type="video/mp4" />}
              <source src={v.url} type="video/mp4" />
            </video>
            <figcaption className="tag">{v.label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
