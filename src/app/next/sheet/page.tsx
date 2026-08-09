"use client";

// DEV parity sheet: every ui primitive rendered from one tree into a light and
// a dark pane, to eyeball against the designer's components/*.html. Not linked
// from anywhere; dies with /next at the R4 flip.

import { useState } from "react";
import Button, { BlockWhy } from "@/components/ui/Button";
import { Cap, ChipTrigger, KV, Pill, Selbar, StateWord, TileFail, X } from "@/components/ui/unified";
import { Chip, LoraChip, Tag } from "@/components/ui/chips";
import StatusPill from "@/components/ui/StatusPill";
import Tabs from "@/components/ui/Tabs";
import { Check, Hint, Input, Label, ParamRow, Seg, Select, Textarea } from "@/components/ui/fields";
import CostBox from "@/components/ui/CostBox";
import Tile from "@/components/ui/Tile";
import { Banner, Empty, Skeleton, toast, ToastHost } from "@/components/ui/feedback";
import ConfirmDialog from "@/components/ui/Dialog";
import { Popover, PopoverFooter, PopoverHeader, PopoverItem } from "@/components/ui/Popover";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ marginBottom: 22 }}>
      <h4 className="rs-sectionhead" style={{ marginBottom: 10 }}>{title}</h4>
      {children}
    </section>
  );
}

function Pane() {
  const [tab, setTab] = useState<"compose" | "engine" | "detailer" | "faceswap" | "video">("compose");
  const [mode, setMode] = useState<"t2i" | "i2i">("i2i");
  const [steps, setSteps] = useState(28);
  const [denoise, setDenoise] = useState(0.55);
  const [check, setCheck] = useState(true);
  const [filter, setFilter] = useState("all");
  const [dlg, setDlg] = useState(false);
  const [pop, setPop] = useState(false);

  return (
    <div style={{ padding: 16, maxWidth: 560 }}>
      <Section title="Buttons">
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Button hint="⌘⏎">Generate 4</Button>
          <Button variant="ghost">Reuse exact inputs</Button>
          <Button variant="ghost" size="sm">pin</Button>
          <Button variant="danger" size="sm">Delete</Button>
          <Button disabled>Generate</Button>
        </div>
      </Section>

      <Section title="Chips · tags · pills">
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {["all", "images", "video", "failed"].map((f) => (
            <Chip key={f} on={filter === f} onClick={() => setFilter(f)}>{f}</Chip>
          ))}
          <Chip outline>Session</Chip>
          <Chip outline on>All history</Chip>
          <Tag>on</Tag>
          <LoraChip>aria-v2.safetensors</LoraChip>
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 10 }}>
          <StatusPill state="done" />
          <StatusPill state="running">17/28</StatusPill>
          <StatusPill state="queued" />
          <StatusPill state="failed">filter · refunded</StatusPill>
        </div>
      </Section>

      <Section title="Tabs">
        <Tabs
          tabs={[
            { id: "compose", label: "Compose" },
            { id: "engine", label: "Engine" },
            { id: "detailer", label: "Detailer" },
            { id: "faceswap", label: "Faceswap" },
            { id: "video", label: "Video" },
          ] as const}
          active={tab}
          onSelect={setTab}
        />
      </Section>

      <Section title="Fields">
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <Label>Prompt</Label>
            <Textarea defaultValue="aria at a rooftop bar, golden hour, 35mm" />
            <Hint>trigger: <b>aria</b> · features appended</Hint>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ flex: 1 }}>
              <Label>Mode</Label>
              <Seg
                options={[{ value: "t2i", label: "t2i" }, { value: "i2i", label: "i2i" }] as const}
                value={mode}
                onChange={setMode}
              />
            </div>
            <div style={{ flex: 1 }}>
              <Label>Sampler</Label>
              <Select defaultValue="er_sde">
                <option>er_sde</option>
                <option>dpmpp_2m</option>
                <option>euler</option>
              </Select>
            </div>
          </div>
          <div>
            <Label>Custom LoRA (HF URL)</Label>
            <Input defaultValue="https://huggingface.co/ariaof/aria-v2" className="rs-mono" />
            <Hint><b>✓ validated</b> · 2 LoRAs active</Hint>
          </div>
          <ParamRow label="Steps" value={steps} min={1} max={30} onChange={setSteps} />
          <ParamRow label="Denoise" value={denoise} min={0} max={1} step={0.01} onChange={setDenoise} />
          <Check on={check} onChange={setCheck}>preserve source ratio</Check>
        </div>
      </Section>

      <Section title="Tiles (all 5 states in one box)">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 7 }}>
          <Tile
            status="done"
            url="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='400'%3E%3Crect width='300' height='400' fill='%23888'/%3E%3C/svg%3E"
            meta="0412 · 1288×1712 · 9.4s"
            actions={[{ label: "Open", onClick: () => {} }, { label: "Pin", onClick: () => {} }, { label: "Reuse", onClick: () => {} }, { label: "Del", onClick: () => {} }]}
          />
          <Tile status="generating" elapsed="00:08" progress={0.61} />
          <Tile status="queued" />
          <Tile status="failed" error="filter" subLabel="refunded" />
        </div>
        <div style={{ marginTop: 8, width: 140 }}>
          <Tile status="done" url="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='400'%3E%3Crect width='300' height='400' fill='%23667'/%3E%3C/svg%3E" selected meta="selected" />
        </div>
      </Section>

      <Section title="Drop 12 — unified layer">
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 380 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Button variant="quiet">Costs</Button>
            <Button variant="quiet" size="sm">collapse</Button>
            <X label="Remove source" />
            <StateWord state="ok">done</StateWord>
            <StateWord state="plain">generating</StateWord>
            <StateWord state="err">failed</StateWord>
            <StateWord state="dim">cancelled</StateWord>
            <Pill>1288×1712</Pill>
            <Pill>×2</Pill>
            <ChipTrigger mono={4}>model1</ChipTrigger>
          </div>
          <div>
            <Button disabled>Queue 3 sources</Button>
            <BlockWhy>pick a template first (top bar)</BlockWhy>
          </div>
          <div style={{ position: "relative", aspectRatio: "3/4", maxWidth: 140, borderRadius: 4, overflow: "hidden" }}>
            <TileFail
              word="declined"
              reason="The image provider won't edit this one. Retrying usually clears it."
              money="REFUNDED"
              onRetry={() => {}}
            />
          </div>
          <div>
            <Cap sm>Billing facts</Cap>
            <KV k="gpu rate" v="$0.00044 / s" />
            <KV k="failed" v="$0 · never billed" />
          </div>
          <Selbar count={3} breakdown="2 images · 1 video" why="references only — nothing is deleted" onDone={() => {}}>
            <Button variant="ghost" size="sm">Add to model ▸</Button>
            <Button variant="ghost" size="sm">Download (zip)</Button>
          </Selbar>
        </div>
      </Section>

      <Section title="Cost preflight">
        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 340 }}>
          <CostBox what="4 × 1288×1712 · turbo" cost="16 cr" balanceLeft="balance 1,240" balanceRight="→ 1,224" />
          <CostBox short what="12 × 960×1696 · video" cost="short 40 cr" balanceLeft="balance 8" balanceRight="needs 48" />
        </div>
      </Section>

      <Section title="Feedback">
        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 380 }}>
          <Banner>templates migration not applied — run phase-r-templates.sql</Banner>
          <Empty title="No results yet" detail="pick a template and generate" />
          <Skeleton style={{ height: 40 }} />
          <div style={{ display: "flex", gap: 8 }}>
            <Button variant="ghost" size="sm" onClick={() => toast({ kind: "ok", title: "Queued 4 pairs", detail: "watch the gallery" })}>ok toast</Button>
            <Button variant="ghost" size="sm" onClick={() => toast({ kind: "err", title: "Generation failed", detail: "insufficient credits — refunded" })}>err toast</Button>
            <Button variant="ghost" size="sm" onClick={() => setDlg(true)}>dialog</Button>
            <span style={{ position: "relative" }}>
              <Button variant="ghost" size="sm" onClick={() => setPop((o) => !o)}>popover</Button>
              <Popover open={pop} onClose={() => setPop(false)}>
                <PopoverHeader><span className="rs-sectionhead">Templates</span></PopoverHeader>
                <PopoverItem on name="aria · v2" meta="aria" />
                <PopoverItem name="hina · v1" meta="hina_aoki" />
                <PopoverFooter>
                  <Button variant="ghost" size="sm">Save current…</Button>
                </PopoverFooter>
              </Popover>
            </span>
          </div>
        </div>
      </Section>

      <ConfirmDialog
        open={dlg}
        title="Delete 3 results?"
        danger
        confirmLabel="Delete"
        onConfirm={() => setDlg(false)}
        onCancel={() => setDlg(false)}
      >
        This permanently removes them from history and R2 storage.
      </ConfirmDialog>
    </div>
  );
}

export default function SheetPage() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", minHeight: "100vh" }}>
      <div data-theme="light" style={{ background: "var(--rs-surface)", color: "var(--rs-text)", fontFamily: "var(--rs-font)", fontSize: "var(--rs-t-body)" }}>
        <Pane />
      </div>
      <div data-theme="dark" style={{ background: "var(--rs-surface)", color: "var(--rs-text)", fontFamily: "var(--rs-font)", fontSize: "var(--rs-t-body)" }}>
        <Pane />
      </div>
      <ToastHost />
    </div>
  );
}
