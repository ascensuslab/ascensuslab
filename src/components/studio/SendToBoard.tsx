"use client";

// "Send to Board" for ONE Studio result (the lightbox rail, docs/REDESIGN_2026-09.md §5 R1) —
// SendToBoardChip's board picker (src/components/board/SendToBoardChip.tsx, which works on a
// whole batch) for a single video: the ORIGINAL url (never a thumb), a board from the list or a
// new one, then a toast with "Open board →".

import { useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { Popover, PopoverFooter, PopoverHeader, PopoverItem } from "@/components/ui/Popover";
import { toast } from "@/components/ui/feedback";
import { createBoard, importToBoard, listBoards } from "@/components/board/boardApi";
import type { BoardListing } from "@/components/board/motionboard";

const VIDEO_RE = /\.(mp4|webm|mov)(\?|$)/i;

export default function SendToBoard({ url, name }: { url: string | undefined; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [boards, setBoards] = useState<BoardListing[] | null>(null);
  const [busy, setBusy] = useState(false);
  const isVideo = !!url && VIDEO_RE.test(url);
  const ext = url?.split("?")[0].match(/\.[a-z0-9]+$/i)?.[0] ?? (isVideo ? ".mp4" : ".png");
  const file = `${name.slice(0, 32).replace(/[/\\]/g, "-").trim() || "result"}${ext}`;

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
    if (busy || !url) return;
    setBusy(true);
    try {
      await importToBoard(boardId, [{ url, kind: isVideo ? "video" : "image", name: file }]);
      setOpen(false);
      toast({
        kind: "ok",
        title: `Sent to “${boardName}”`,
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
    setBusy(true); // a double-click must not create two boards
    try {
      const boardName = `Studio ${new Date().toISOString().slice(0, 10)}`;
      const id = await createBoard(boardName);
      setBusy(false);
      await send(id, boardName);
    } catch (err) {
      setBusy(false);
      toast({ title: "Send failed", detail: err instanceof Error ? err.message : String(err) });
    }
  }
  return (
    <span style={{ position: "relative", display: "inline-flex" }}>
      <Button variant="ghost" disabled={!url} onClick={() => (open ? setOpen(false) : void openPicker())}>
        Send to Board
      </Button>
      <Popover open={open} onClose={() => setOpen(false)} style={{ left: "auto", right: 0, top: "auto", bottom: "calc(100% + 8px)", width: 250 }}>
        <PopoverHeader>1 result → which board?</PopoverHeader>
        {boards == null && <PopoverItem name="loading boards…" />}
        {boards?.map((b) => (
          <PopoverItem key={b.id} name={b.name} meta={`${b.cardCount}`} onClick={() => void send(b.id, b.name)} />
        ))}
        {boards?.length === 0 && <PopoverItem name="no boards yet" />}
        <PopoverFooter>
          <Button variant="ghost" size="sm" onClick={() => void sendToNew()} disabled={busy}>
            + New board
          </Button>
        </PopoverFooter>
      </Popover>
    </span>
  );
}
