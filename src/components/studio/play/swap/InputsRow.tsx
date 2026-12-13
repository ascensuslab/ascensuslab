"use client";

// IR1 (2026-12-02, the owner on the Swap step's prompt: "especially the inputs images rn i cant edit that and i should
// have like a drag and drop mechanic and to remove pics here like this should be editable for sure"): the pictures a
// model is sent, in order, editable — shared by the picture swap's Swap step and the video swap's Video step.
//   · each tile is numbered "Image n" (the prompt's "Image 1 is …"), its label under it; a click opens THE lightbox
//   · × removes it; a tile dragged onto another moves it there (the numbers follow the order)
//   · a picture let go on a tile replaces it: dragged from the right side (Trending, Saved, her photos, tries — an aimed
//     bar place, source/useBar.tsx) or a file from the desktop; on the last, dashed tile it is added
// The row only reports the new list (`onChange`); the try keeps it as a draft and sends it with its next run.
// IR2 (the owner: "if I click on drop a picture, it should also be like a library. With my characters and everything"):
// a click on the dashed tile opens the Add sheet (../PickSheet.tsx: her pictures and templates, the Library, your
// results, Trending and Saved frames, Upload) — a pick is added; a tile's ↻ opens it to replace that one. The sheet
// needs the page's characters: <InputsPickerProvider> (the Studio page) gives them.
// DZ1 (2026-12-13): a tile's drop look is every Studio zone's (source/useBar.tsx DropHere) — "Drop to replace" / "Drop to
// add" on the picture itself, then "Bringing it over…" there while it uploads or is copied over.

import { createContext, useContext, useRef, useState, type DragEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { CharacterWithAssets } from "@/lib/characters";
import PickSheet from "../PickSheet";
import { ToolIcon } from "../toolIcons";
import { Icon } from "@/components/blueprints/bits";
import { useMediaDrop } from "@/components/ui/useMediaDrop";
import { pictureAccepts } from "@/lib/studio/source";
import { moveItem } from "@/lib/studio/moveItem";
import type { StudioPic } from "@/lib/studio/play";
import { Media, zoomProps } from "../shared";
import { DropHere, useBarPlace, useBringing } from "../source/useBar";
import { DragsItself } from "../source/dragMedia";

export type InputItem = { url: string; label: string; kind?: "image" | "video" };

/** what the Add sheet needs from the page: its characters and the one picked */
type PickerCtx = { characters: CharacterWithAssets[] | null; characterId: string | null };
const Picker = createContext<PickerCtx | null>(null);
export function InputsPickerProvider({ characters, characterId, children }: PickerCtx & { children: ReactNode }) {
  return <Picker.Provider value={{ characters, characterId }}>{children}</Picker.Provider>;
}

/** the row's own drag (a tile moved inside it), told apart from a picture brought in */
const MOVE_TYPE = "application/x-ascensus-inputs-row";
export function InputsRow({ id, items, onChange, onZoom, readOnly, max = 8, labelOf }: {
  /** unique on the page (the try's): names its drop places */
  id: string;
  items: readonly InputItem[];
  onChange: (items: InputItem[]) => void;
  onZoom?: (url: string) => void;
  readOnly?: boolean;
  /** the most the model takes */
  max?: number;
  /** the label a picture brought in gets (default: where it came from) */
  labelOf?: (pic: StudioPic) => string;
}) {
  const put = (i: number | null, pics: readonly StudioPic[]) => {
    const got = pics.filter((p) => p.kind === "image").map((p): InputItem => ({ url: p.url, label: labelOf?.(p) ?? (p.from || p.label || "Added"), kind: "image" }));
    if (!got.length) return;
    if (i === null) onChange([...items, ...got].slice(0, max));
    else onChange(items.map((x, k) => (k === i ? got[0] : x)));
  };
  const picker = useContext(Picker);
  // the Add sheet: null = closed; "add" = a pick is added (a second tap takes it out); a number = it replaces that tile
  const [sheet, setSheet] = useState<"add" | number | null>(null);
  const urls = new Set(items.map((x) => x.url));
  return (
    <div className={`cs-looks ir-row${readOnly ? " ro" : ""}`}>
      {sheet !== null && picker ? createPortal(
        // on the body: the try's glass (backdrop-filter) would hold a fixed sheet inside it
        <PickSheet
          start="characters"
          reel={null}
          characters={picker.characters}
          characterId={picker.characterId}
          agencyName={null}
          takesVideo={false}
          has={(url) => (sheet === "add" ? urls.has(url) : items[sheet]?.url === url)}
          onToggle={(pic) => {
            if (sheet === "add") {
              if (urls.has(pic.url)) onChange(items.filter((x) => x.url !== pic.url));
              else put(null, [pic]);
            } else {
              put(sheet, [pic]);
              setSheet(null);
            }
          }}
          onAdd={(pic) => (sheet === "add" ? put(null, [pic]) : (put(sheet, [pic]), setSheet(null)))}
          onDropped={(pics) => (sheet === "add" ? put(null, pics) : (put(sheet, pics), setSheet(null)))}
          onClose={() => setSheet(null)}
        />,
        document.body,
      ) : null}
      {items.map((it, i) => (
        <InputTile
          key={`${i}:${it.url}`}
          place={`inputs:${id}:${i}`}
          n={i + 1}
          item={it}
          readOnly={readOnly}
          onZoom={onZoom}
          onPut={(pics) => put(i, pics)}
          onRemove={() => onChange(items.filter((_, k) => k !== i))}
          onMove={(from) => onChange(moveItem(items, from, i))}
          onPick={picker ? () => setSheet(i) : null}
        />
      ))}
      {readOnly || items.length >= max ? null : <AddTile place={`inputs:${id}:add`} onPut={(pics) => put(null, pics)} onPick={picker ? () => setSheet("add") : null} />}
    </div>
  );
}

/** a drop place on a tile: a picture dragged from the right side (aimed) or files from the desktop */
function useTileDrop(place: string | null, onPut: (pics: readonly StudioPic[]) => void) {
  const over = useBarPlace(place ? { id: place, order: 9, aimed: true, accepts: pictureAccepts(), put: (p) => onPut([p]) } : null);
  const drop = useMediaDrop({ accept: "image", onPics: (pics) => onPut(pics), off: !place });
  // DZ1: on its way in — files dropped on the tile uploading, or a picture from the right side brought over
  const bringing = drop.busy + useBringing()(place);
  return { over: over || drop.over, drop, bringing };
}

function InputTile({ place, n, item, readOnly, onZoom, onPut, onRemove, onMove, onPick }: {
  place: string;
  n: number;
  item: InputItem;
  readOnly?: boolean;
  onZoom?: (url: string) => void;
  onPut: (pics: readonly StudioPic[]) => void;
  onRemove: () => void;
  onMove: (from: number) => void;
  /** ↻: the Add sheet, to replace it */
  onPick: (() => void) | null;
}) {
  const video = item.kind === "video";
  // a clip (the video swap's reel) is kept as it is: no picture replaces it; it can still be removed or moved round
  const { over, drop, bringing } = useTileDrop(readOnly || video ? null : place, onPut);
  const moving = useRef(false);
  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (e.dataTransfer.types.includes(MOVE_TYPE)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      return;
    }
    drop.bind.onDragOver(e);
  };
  const onDrop = (e: DragEvent<HTMLElement>) => {
    const from = e.dataTransfer.getData(MOVE_TYPE);
    if (from) {
      e.preventDefault();
      onMove(Number(from) - 1);
      return;
    }
    drop.bind.onDrop(e);
  };
  return (
    <figure
      className={`cs-lk ir-tile${video ? " vid" : ""}${over ? " over" : ""}`}
      data-bar-place={readOnly ? undefined : place}
      draggable={!readOnly && !video}
      onDragStart={(e) => {
        moving.current = true;
        e.dataTransfer.setData(MOVE_TYPE, String(n));
        e.dataTransfer.effectAllowed = "move";
      }}
      onDragEnd={() => (moving.current = false)}
      {...(readOnly ? {} : { onDragOver, onDragLeave: drop.bind.onDragLeave, onDrop })}
    >
      {/* DM1: a sent row's pictures drag into the bar; an editable row's tile moves inside the row instead */}
      <DragsItself on={!readOnly}>
        {video ? (
          <span className="pic">
            <Media url={item.url} kind="video" big />
          </span>
        ) : (
          <span className="pic" {...(onZoom ? zoomProps(() => onZoom(item.url), `Image ${n}: ${item.label}`) : {})}>
            <Media url={item.url} kind="image" />
            <DropHere on={over} bringing={bringing} label="Drop to replace" />
          </span>
        )}
      </DragsItself>
      <span className="ir-n">{video ? "Video" : `Image ${n}`}</span>
      {readOnly ? null : (
        <button type="button" className="ir-x" onClick={onRemove} aria-label={video ? "Remove the video" : `Remove image ${n}`} title="Remove it">
          {Icon.x(9)}
        </button>
      )}
      {readOnly || video || !onPick ? null : (
        <button type="button" className="ir-x ir-rep" onClick={onPick} aria-label={`Replace image ${n}: pick another`} title="Pick another: your characters, the Library, your results">
          {ToolIcon.again(10)}
        </button>
      )}
      <figcaption title={item.label}>{item.label}</figcaption>
    </figure>
  );
}

function AddTile({ place, onPut, onPick }: { place: string; onPut: (pics: readonly StudioPic[]) => void; onPick: (() => void) | null }) {
  const { over, drop, bringing } = useTileDrop(place, onPut);
  const here = <DropHere on={over} bringing={bringing} label="Drop to add" />;
  return (
    <figure className={`cs-lk ir-tile ir-add${over ? " over" : ""}`} data-bar-place={place} {...drop.bind}>
      {onPick ? (
        <button type="button" className="pic" onClick={onPick} title="Pick one: your characters, the Library, your results, Trending, Upload — or drop one here">
          {Icon.plus(14)}
          <span>Add a picture</span>
          {here}
        </button>
      ) : (
        <span className="pic">
          {Icon.plus(14)}
          <span>Drop a picture</span>
          {here}
        </span>
      )}
      <figcaption>&nbsp;</figcaption>
    </figure>
  );
}
