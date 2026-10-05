"use client";

// Board bridge IN (Phase Z7): "Send to Board" — a board picker in the batch
// monitor. Builds the item list client-side from the engine's completed
// generations (ORIGINAL urls, never thumbs — thumb.ts rule) and POSTs
// /api/board/import. With "Include inputs" on, the send is organized into
// ROWS via per-item x/y offsets: each source (image, or driving video + ref
// image on video batches) sits left of the outputs it produced.
// Bulk › Photos (bulk-k, 2026-09-29): a photos batch sends every GRADED image of each finished photo
// (swapGradedUrls — the zip's rule; the raw decodes stay out), named <idx>-<n> like the zip.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Chip } from "@/components/ui/chips";
import Button from "@/components/ui/Button";
import { Check } from "@/components/ui/fields";
import { Popover, PopoverHeader, PopoverItem, PopoverFooter } from "@/components/ui/Popover";
import { toast } from "@/components/ui/feedback";
import { listBoards, createBoard, importToBoard } from "@/components/board/boardApi";
import type { BoardListing } from "@/components/board/motionboard";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";
import { isCarouselBatch, isSwapBatch } from "@/lib/bulkKind";
import { carouselItemView } from "@/components/bulk/carouselRowView";
import { swapGradedUrls } from "@/lib/bulkSwap";

const VIDEO_RE = /\.(mp4|webm|mov)(\?|$)/i;
const PITCH = 270; // board grid pitch (240 card + 30 gap) — matches arrange/import
const ROW_GAP = 40; // extra space between a row's inputs and its outputs

type SendItem = { url: string; kind: "video" | "image"; name: string; x?: number; y?: number };

// Card names become zip filenames later — keep the extension and never
// let a "/" in the prompt create folders inside the zip.
const extOf = (url: string, isVideo: boolean) =>
  url.split("?")[0].match(/\.[a-z0-9]+$/i)?.[0] ?? (isVideo ? ".mp4" : ".png");
const safeLabel = (s: string | null | undefined) =>
  (s ?? "result").slice(0, 32).replace(/[/\\]/g, "-").trim() || "result";

export default function SendToBoardChip({ e }: { e: BatchEngine }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [boards, setBoards] = useState<BoardListing[] | null>(null);
  const [busy, setBusy] = useState(false);
  // lazy init: reads the persisted choice once; nothing visible depends on it
  // until the popover opens, so the SSR value (false) can't mismatch anything
  const [withInputs, setWithInputs] = useState(() => {
    try {
      return localStorage.getItem("rs.boardSendInputs") === "1";
    } catch {
      return false;
    }
  });
  const setInputs = (v: boolean) => {
    setWithInputs(v);
    try {
      localStorage.setItem("rs.boardSendInputs", v ? "1" : "0");
    } catch {}
  };

  // one entry per completed output, with its item (for inputs + naming); a photos batch: one per
  // graded image of the photo (n = 1…), every other batch its first output (n = 0)
  const swap = isSwapBatch(e.batch?.params);
  // a carousels batch (2026-10-04, docs/BULK_CAROUSELS.md): each photo's done slides, by idx (n = the slide)
  const carousel = isCarouselBatch(e.batch?.params);
  const done: { it: BatchEngine["items"][number]; url: string; n: number }[] = e.items.flatMap((it) => {
    if (carousel) {
      return carouselItemView(it, e.gens)
        .slides.filter((sl) => sl.gen.status === "completed" && sl.gen.image_urls?.[0])
        .map((sl) => ({ it, url: sl.gen.image_urls![0], n: sl.cp.idx }));
    }
    const gen = it.generation_id ? e.gens[it.generation_id] : undefined;
    if (gen?.status !== "completed") return [];
    if (swap) return swapGradedUrls(gen).map((url, k) => ({ it, url, n: k + 1 }));
    const url = gen.image_urls?.[0];
    return url ? [{ it, url, n: 0 }] : [];
  });
  /** a card's name stem: "001-<the prompt>" · a photos batch's "001-2" (its zip name) */
  const stemOf = (it: BatchEngine["items"][number], n: number) =>
    `${String(it.idx + 1).padStart(3, "0")}-${n ? String(n) : safeLabel(it.prompt)}`;

  let items: SendItem[];
  let inCount = 0;
  if (!withInputs) {
    items = done.map(({ it, url, n }) => {
      const isVideo = VIDEO_RE.test(url);
      return {
        url,
        kind: isVideo ? "video" : "image",
        name: `${stemOf(it, n)}${extOf(url, isVideo)}`,
      };
    });
  } else {
    // group outputs under their source(s) — one board ROW per source, inputs
    // first: [source video, ref image?] · gap · [out1, out2, …]. On frames
    // batches, params.frameOrigins (captured-frame → original video) makes the
    // row's input the VIDEO the frame was scrubbed from — all frames of one
    // video share a row. No origin recorded → the frame image stands in.
    const origins = e.batch?.params?.frameOrigins ?? {};
    const groups = new Map<
      string,
      { inputs: { url: string; kind: "video" | "image" }[]; outs: { url: string; label: string }[] }
    >();
    for (const { it, url, n } of done) {
      const origin = typeof origins[it.source_url] === "string" ? origins[it.source_url] : undefined;
      const key = origin ?? `${it.source_url ?? ""} ${it.pair_url ?? ""}`;
      let g = groups.get(key);
      if (!g) {
        const inputs: { url: string; kind: "video" | "image" }[] = [];
        if (origin) {
          inputs.push({ url: origin, kind: "video" });
        } else {
          for (const src of [it.source_url, it.pair_url]) {
            if (src) inputs.push({ url: src, kind: VIDEO_RE.test(src) ? "video" : "image" });
          }
        }
        g = { inputs, outs: [] };
        groups.set(key, g);
      }
      g.outs.push({ url, label: n ? String(n) : safeLabel(it.prompt) });
    }
    items = [];
    let r = 0;
    for (const g of groups.values()) {
      const rn = String(r + 1).padStart(2, "0");
      g.inputs.forEach((inp, i) =>
        items.push({
          url: inp.url,
          kind: inp.kind,
          name: `r${rn}-in${i + 1}${extOf(inp.url, inp.kind === "video")}`,
          x: i * PITCH,
          y: r * PITCH,
        }),
      );
      g.outs.forEach((o, j) => {
        const isVideo = VIDEO_RE.test(o.url);
        items.push({
          url: o.url,
          kind: isVideo ? "video" : "image",
          name: `r${rn}-out${j + 1}-${o.label}${extOf(o.url, isVideo)}`,
          x: g.inputs.length * PITCH + ROW_GAP + j * PITCH,
          y: r * PITCH,
        });
      });
      inCount += g.inputs.length;
      r++;
    }
  }

  async function openPicker() {
    setOpen(true);
    setBoards(null);
    try {
      setBoards(await listBoards());
    } catch (err) {
      setOpen(false);
      toast({ title: "Boards unavailable", detail: err instanceof Error ? err.message : String(err) });
    }
  }

  async function send(boardId: string, boardName: string) {
    if (busy) return;
    setBusy(true);
    try {
      const added = await importToBoard(boardId, items);
      setOpen(false);
      toast({
        kind: "ok",
        title: `${added} card${added === 1 ? "" : "s"} sent to “${boardName}”`,
        detail: withInputs
          ? "one row per source: inputs → outputs"
          : "open the board to arrange + bundle them",
        action: { label: "Open board →", run: () => router.push(`/board?b=${boardId}`) },
      });
    } catch (err) {
      toast({ title: "Send failed", detail: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function sendToNew() {
    if (busy) return;
    setBusy(true); // immediately — a double-click must not create two boards
    try {
      const name = `Batch ${e.batch?.name || e.batch?.params?.templateName || "results"}`.slice(0, 60);
      const id = await createBoard(name);
      setBusy(false);
      await send(id, name);
    } catch (err) {
      setBusy(false);
      toast({ title: "Send failed", detail: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <span style={{ position: "relative" }}>
      <Chip
        outline
        disabled={done.length === 0}
        title="put the finished results on a board to pair them with driving videos"
        onClick={() => (open ? setOpen(false) : openPicker())}
      >
        Send to Board
      </Chip>
      <Popover open={open} onClose={() => setOpen(false)} style={{ left: "auto", right: 0, width: 250 }}>
        <PopoverHeader>
          {done.length} result{done.length === 1 ? "" : "s"}
          {withInputs && inCount > 0 ? ` + ${inCount} input${inCount === 1 ? "" : "s"}` : ""} → which
          board?
        </PopoverHeader>
        <div style={{ padding: "5px 10px 7px" }}>
          <Check on={withInputs} onChange={setInputs}>
            Include inputs — one row per source
          </Check>
        </div>
        {boards == null && <PopoverItem name="loading boards…" />}
        {boards?.map((b) => (
          <PopoverItem
            key={b.id}
            name={b.name}
            meta={`${b.cardCount}`}
            onClick={() => send(b.id, b.name)}
          />
        ))}
        {boards?.length === 0 && <PopoverItem name="no boards yet" />}
        <PopoverFooter>
          <Button variant="ghost" size="sm" onClick={sendToNew} disabled={busy}>
            + New board
          </Button>
        </PopoverFooter>
      </Popover>
    </span>
  );
}
