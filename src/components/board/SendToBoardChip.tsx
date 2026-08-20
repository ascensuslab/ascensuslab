"use client";

// MotionBoard bridge IN (Phase Z7): "Send batch to MotionBoard" — a board
// picker in the batch monitor. Builds the item list client-side from the
// engine's completed generations (ORIGINAL urls, never thumbs — thumb.ts
// rule) and POSTs /api/board/import; the board grid-arranges them below its
// existing content. Video-batch outputs ride the same path (mp4 sniffed).

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Chip } from "@/components/ui/chips";
import Button from "@/components/ui/Button";
import { Popover, PopoverHeader, PopoverItem, PopoverFooter } from "@/components/ui/Popover";
import { toast } from "@/components/ui/feedback";
import { listBoards, createBoard, importToBoard } from "@/components/board/boardApi";
import type { BoardListing } from "@/components/board/motionboard";
import type { BatchEngine } from "@/components/bulk/useBatchEngine";

const VIDEO_RE = /\.(mp4|webm|mov)(\?|$)/i;

export default function SendToBoardChip({ e }: { e: BatchEngine }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [boards, setBoards] = useState<BoardListing[] | null>(null);
  const [busy, setBusy] = useState(false);

  const items = e.items
    .map((it) => {
      const gen = it.generation_id ? e.gens[it.generation_id] : undefined;
      const url = gen?.status === "completed" ? gen.image_urls?.[0] : undefined;
      if (!url) return null;
      const isVideo = VIDEO_RE.test(url);
      // Card names become zip filenames later — keep the extension and never
      // let a "/" in the prompt create folders inside the zip.
      const ext = url.split("?")[0].match(/\.[a-z0-9]+$/i)?.[0] ?? (isVideo ? ".mp4" : ".png");
      const label = (it.prompt ?? "result").slice(0, 32).replace(/[/\\]/g, "-").trim();
      return {
        url,
        kind: (isVideo ? "video" : "image") as "video" | "image",
        name: `${String(it.idx + 1).padStart(3, "0")}-${label}${ext}`,
      };
    })
    .filter(Boolean) as { url: string; kind: "video" | "image"; name: string }[];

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
        title: `${added} result${added === 1 ? "" : "s"} sent to “${boardName}”`,
        detail: "open MotionBoard to arrange + bundle them",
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
        disabled={items.length === 0}
        title="put the finished results on a MotionBoard to pair them with driving videos"
        onClick={() => (open ? setOpen(false) : openPicker())}
      >
        Send to MotionBoard
      </Chip>
      <Popover open={open} onClose={() => setOpen(false)} style={{ left: "auto", right: 0, width: 240 }}>
        <PopoverHeader>
          {items.length} result{items.length === 1 ? "" : "s"} → which board?
        </PopoverHeader>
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
