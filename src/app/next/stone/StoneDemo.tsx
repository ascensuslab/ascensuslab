"use client";

// The /next/stone dev page's body (REDESIGN_2026-09 §3): the Stone shell, the bar kit
// (src/components/bar/**) and every rs primitive, with sample data. Placeholders are solid
// data: SVGs — nothing is copied into public/. Nothing here talks to a server except the
// dock's own reads (name, latest batch) and the spend chip. `initial` picks the opening
// state (page.tsx maps ?people=2&view=prompt&gear=1&side=1&blocked=1 onto it).

import { useRef, useState } from "react";
import Dock from "@/components/rail/Dock";
import SpendChip from "@/components/costs/SpendChip";
import SidePanel from "@/components/ui/SidePanel";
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
import RunColumn from "@/components/bar/RunColumn";
import PropsGrid, { PropLabelDialog, type PropTile } from "@/components/bar/PropsGrid";
import WardrobeRow, { type FolderCount, type WardrobePic } from "@/components/bar/WardrobeRow";
import GeminiToggle from "@/components/bar/GeminiToggle";
import Peek, { peekX, type PeekProps } from "@/components/bar/Peek";
import PromptText from "@/components/bar/PromptText";
import TokenChip from "@/components/bar/TokenChip";
import { ClipCard, StackLayout, type StackPerson } from "@/components/bar/Stack";

/** A solid placeholder picture (data: SVG) with an optional caption. */
function ph(fill: string, w = 90, h = 160, text = ""): string {
  const t = text
    ? `<text x='50%' y='54%' font-family='sans-serif' font-size='${Math.round(w / 7)}' fill='rgba(255,255,255,.75)' text-anchor='middle'>${text}</text>`
    : "";
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'><rect width='100%' height='100%' fill='${fill}'/>${t}</svg>`)}`;
}

const PEOPLE = [
  { id: "aria", name: "Aria", avatar: ph("#8a6f5c", 150, 200, "Aria") },
  { id: "elena", name: "Elena", avatar: ph("#5c6f8a", 150, 200, "Elena") },
  { id: "noor", name: "Noor", avatar: null },
];

const FOLDERS: FolderCount[] = [
  { path: "", n: 13, label: "All" },
  { path: "dress", n: 6 },
  { path: "gym", n: 7 },
  ...Array.from({ length: 40 }, (_, i) => ({ path: `clients/anna/set-${String(i + 1).padStart(2, "0")}`, n: (i * 7) % 11 + 1 })),
];

const COLORS = ["#a07a64", "#6e8a7a", "#7a6e8a", "#8a7a5c", "#5c7a8a", "#8a5c6e", "#6a6a6a"];
const OUTFITS: WardrobePic[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: `dress-0${i + 1}`, url: ph(COLORS[i % 7], 90, 160, `dress ${i + 1}`), name: `dress-0${i + 1}`, folder: "dress" })),
  ...Array.from({ length: 7 }, (_, i) => ({ id: `gym-0${i + 1}`, url: ph(COLORS[(i + 3) % 7], 90, 160, `gym ${i + 1}`), name: `gym-0${i + 1}`, folder: "gym" })),
];
const BGS: WardrobePic[] = [
  { id: "bg-01", url: ph("#4f5a4a", 90, 160, "room"), name: "background-01", folder: "rooms" },
  { id: "bg-02", url: ph("#5a4f4a", 90, 160, "cafe"), name: "background-02", folder: "rooms" },
  { id: "bg-03", url: ph("#4a4f5a", 90, 160, "street"), name: "background-03", folder: "outside" },
];
const BG_FOLDERS: FolderCount[] = [
  { path: "", n: 3, label: "All" },
  { path: "outside", n: 1 },
  { path: "rooms", n: 2 },
];

const PROMPT = `Task: Reference @Video1. Replace only one person in @Video1, and nobody else. Subject 1 replaces the woman in @Video1 walking past the storefront: a woman built from @Image1, @Image2 and @Image3, her body taken entirely from @Image2, wearing the outfit of @Image4. Everyone is set in the location of @Image5, which replaces the background of @Video1.

References:
@Video1 — source: everyone's pose and movement, the trajectory, the camera, the timing, the lighting and the sound; NOT the faces, hair, body shapes, silhouettes or proportions of the person being replaced.
@Image1 — Subject 1: her face, facial features, hair and complexion; not her clothes.
@Image2 — Subject 1: the only source of her body; NOT her face, hair or clothes.
@Image3 — Subject 1: a four-panel expression reference sheet of the same woman.
@Image4 — Subject 1's outfit: the only clothing she wears in the video.
@Image5 — the new location, NOT any person in it.
@Image6 — the brown quilted handbag: keep it exactly as pictured; NOT its background, NOT its framing.

Constraints: The man sitting on the storefront ledge in the background remains unchanged. Subject 1 holds a mobile phone in her hand throughout.

Changes, which override anything above that they contradict: Subject 1 has no makeup and no visible tattoos across all frames.

Extra instruction, which overrides anything above that it contradicts: She says {hi guys} at the start.`;
const MARKS = {
  gemini: [
    "the woman in @Video1 walking past the storefront",
    "The man sitting on the storefront ledge in the background remains unchanged. Subject 1 holds a mobile phone in her hand throughout.",
    "Subject 1 has no makeup and no visible tattoos across all frames.",
  ],
  user: "She says {hi guys} at the start.",
};

const RATE: Record<string, number> = { "480p": 0.061, "720p": 0.126, "1080p": 0.252 };

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="st-demo-sec">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Primitives() {
  const [tab, setTab] = useState<"compose" | "engine" | "video">("video");
  const [mode, setMode] = useState<"t2i" | "i2i">("i2i");
  const [steps, setSteps] = useState(28);
  const [check, setCheck] = useState(true);
  const [filter, setFilter] = useState("all");
  const [dlg, setDlg] = useState(false);
  const [pop, setPop] = useState(false);
  const [tog, setTog] = useState(true);
  const [seg, setSeg] = useState("wardrobe");
  return (
    <>
      <Sec title="Stone primitives">
        <div className="st-demo-row">
          {["All", "Aria", "Elena", "Failed"].map((f) => (
            <button key={f} type="button" className={`st-pill${filter === f.toLowerCase() ? " on" : ""}`} onClick={() => setFilter(f.toLowerCase())}>{f}</button>
          ))}
          <span className="st-seg">
            {["wardrobe", "prompt"].map((v) => (
              <button key={v} type="button" className={seg === v ? "on" : undefined} onClick={() => setSeg(v)}>{v === "wardrobe" ? "Wardrobe" : "Prompt"}</button>
            ))}
          </span>
          <button type="button" className="st-chip on">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={PEOPLE[0].avatar!} alt="" />Aria
          </button>
          <button type="button" className="st-chip">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={PEOPLE[1].avatar!} alt="" />Elena
          </button>
          <TokenChip token="@Video1" /> <TokenChip token="@Image2" lit />
          <button type="button" role="switch" aria-checked={tog} className={`st-toggle${tog ? " on" : ""}`} onClick={() => setTog(!tog)} aria-label="toggle" />
          <span className={`st-check${check ? " on" : ""}`} onClick={() => setCheck(!check)}><i />Add a short description of what happens</span>
          <span className="st-count">4,812 / 20,000</span>
          <button type="button" className="st-btn">Wardrobe</button>
          <button type="button" className="st-btn primary">+ New character</button>
        </div>
        <div className="st-demo-row" style={{ alignItems: "flex-start" }}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="st-tile" style={{ width: 110 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ph(COLORS[i], 90, 160)} alt="" />
              {i === 1 && <span className="st-shimmer" />}
              <span className="st-badge num" style={{ left: 8, top: 8 }}>▶ 0:0{9 - i}</span>
              <span className="st-badge" style={{ left: 8, bottom: 8 }}>{i === 1 ? "working · 0:41" : "Aria"}</span>
            </div>
          ))}
          <div className="st-slot on" style={{ width: 96, height: 170 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={OUTFITS[0].url} alt="" />
            <span className="st-okdisc">✓</span>
          </div>
          <button type="button" className="st-dash" style={{ width: 96, height: 170 }}>+<span>Add clips</span><span className="st-count">12 / 50</span></button>
          <div style={{ width: 220, display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="st-progress"><i style={{ width: "41%" }} /></div>
            <span className="st-sub"><span className="num">5</span> of <span className="num">12</span> done</span>
          </div>
        </div>
      </Sec>

      <Sec title="Buttons · chips · pills">
        <div className="st-demo-row">
          <Button hint="⌘⏎">Generate</Button>
          <Button variant="ghost">Reuse exact inputs</Button>
          <Button variant="ghost" size="sm">Download · zip</Button>
          <Button variant="danger" size="sm">Delete</Button>
          <Button variant="quiet" size="sm">Cancel</Button>
          <Button disabled>Queue</Button>
        </div>
        <div className="st-demo-row">
          {["all", "images", "video", "failed"].map((f) => (
            <Chip key={f} on={filter === f} onClick={() => setFilter(f)}>{f}</Chip>
          ))}
          <Chip outline>Session</Chip>
          <Chip outline on>All history</Chip>
          <Tag>on</Tag>
          <LoraChip>aria-v2.safetensors</LoraChip>
          <Pill>1288×1712</Pill>
          <ChipTrigger mono={4}>model1</ChipTrigger>
          <StatusPill state="done" />
          <StatusPill state="running">17/28</StatusPill>
          <StatusPill state="failed">filter · refunded</StatusPill>
          <StateWord state="ok">done</StateWord>
          <StateWord state="err">failed</StateWord>
          <X label="Remove source" />
        </div>
      </Sec>

      <Sec title="Fields · seg · tabs">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 16, maxWidth: 900 }}>
          <div>
            <Label>Notes</Label>
            <Textarea defaultValue="No makeup, no tattoos. Change the colour of the storefront walls." />
            <Hint>Read by prompt enhance with the clip.</Hint>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <Label>Name</Label>
              <Input defaultValue="Aria" />
            </div>
            <div>
              <Label>Ratio</Label>
              <Select defaultValue="adaptive">
                <option>adaptive</option>
                <option>9:16</option>
                <option>16:9</option>
              </Select>
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Seg options={[{ value: "t2i", label: "Woman" }, { value: "i2i", label: "Man" }] as const} value={mode} onChange={setMode} />
            <ParamRow label="Steps" value={steps} min={1} max={30} onChange={setSteps} />
            <Check on={check} onChange={setCheck}>preserve source ratio</Check>
          </div>
        </div>
        <Tabs tabs={[{ id: "compose", label: "Compose" }, { id: "engine", label: "Engine" }, { id: "video", label: "Video" }] as const} active={tab} onSelect={setTab} />
      </Sec>

      <Sec title="Tiles · unified layer · feedback">
        <div className="st-demo-row" style={{ alignItems: "flex-start" }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 110px)", gap: 7 }}>
            <Tile status="done" url={ph("#777", 300, 400)} meta="0412 · 1288×1712 · 9.4s" />
            <Tile status="generating" elapsed="00:08" progress={0.61} />
            <Tile status="queued" />
            <Tile status="failed" error="filter" subLabel="refunded" />
          </div>
          <div style={{ position: "relative", width: 110, aspectRatio: "3/4", borderRadius: 12, overflow: "hidden" }}>
            <TileFail word="failed" reason="Atlas refused the clip: it is longer than 14 s." money="nothing charged" />
          </div>
          <div style={{ width: 300, display: "flex", flexDirection: "column", gap: 8 }}>
            <Cap>Billing facts</Cap>
            <KV k="480p" v="$0.061 / s" />
            <KV k="failed" v="$0 · never billed" />
            <CostBox what="1 × 480p · 10 s" cost="≈ $0.61" balanceLeft="on your Atlas key" balanceRight="+ $0.01 prompt enhance" />
            <div>
              <Button disabled>Queue 12 clips</Button>
              <BlockWhy>Pick a character first</BlockWhy>
            </div>
          </div>
          <div style={{ width: 320, display: "flex", flexDirection: "column", gap: 8 }}>
            <Banner>templates migration not applied — run phase-r-templates.sql</Banner>
            <Empty title="No videos yet" detail="pick a character and generate" />
            <Skeleton style={{ height: 36 }} />
            <div className="st-demo-row">
              <Button variant="ghost" size="sm" onClick={() => toast({ kind: "ok", title: "Queued 12 clips", detail: "you can leave" })}>ok toast</Button>
              <Button variant="ghost" size="sm" onClick={() => toast({ kind: "err", title: "Generation failed", detail: "nothing charged" })}>err toast</Button>
              <Button variant="ghost" size="sm" onClick={() => setDlg(true)}>dialog</Button>
              <span style={{ position: "relative" }}>
                <Button variant="ghost" size="sm" onClick={() => setPop((o) => !o)}>popover</Button>
                <Popover open={pop} onClose={() => setPop(false)} style={{ top: "auto", bottom: "calc(100% + 6px)" }}>
                  <PopoverHeader><span className="rs-sectionhead">Templates</span></PopoverHeader>
                  <PopoverItem on name="aria · v2" meta="aria" />
                  <PopoverItem name="hina · v1" meta="hina_aoki" />
                  <PopoverFooter><Button variant="ghost" size="sm">Save current…</Button></PopoverFooter>
                </Popover>
              </span>
            </div>
          </div>
        </div>
        <Selbar count={3} breakdown="3 videos" why="references only — nothing is deleted" onDone={() => {}}>
          <Button variant="ghost" size="sm">Download (zip)</Button>
        </Selbar>
      </Sec>

      <Sec title="Prompt · prompt enhance">
        <div style={{ display: "grid", gridTemplateColumns: "380px minmax(0, 1fr)", gap: 20, height: 360 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <GeminiToggle variant="sheet" on={tog} onChange={setTog} />
            <GeminiToggle variant="card" on={tog} onChange={setTog} sub={<>Matches Aria to the right person, uses your notes · <span className="num">≈ $0.01</span> a clip</>} />
          </div>
          <PromptText text={PROMPT} composed={PROMPT} marks={MARKS} litTokens={["@Image4"]} large />
        </div>
      </Sec>

      <ConfirmDialog open={dlg} title="Delete Aria?" danger confirmLabel="Delete character" cancelLabel="Keep" onConfirm={() => setDlg(false)} onCancel={() => setDlg(false)}>
        Her pictures and defaults are removed. Videos made with her stay in History.
      </ConfirmDialog>
    </>
  );
}

export type StoneInitial = {
  people?: number;
  view?: "wardrobe" | "prompt";
  gear?: boolean;
  side?: boolean;
  blocked?: boolean;
};

export default function StoneDemo({ initial = {} }: { initial?: StoneInitial }) {
  const panel = useRef<HTMLElement>(null);
  const [people, setPeople] = useState(Math.min(3, Math.max(1, initial.people ?? 1)));
  const [view, setView] = useState<"wardrobe" | "prompt">(initial.view ?? "wardrobe");
  const [side, setSide] = useState(!!initial.side);
  const [gear, setGear] = useState(!!initial.gear);
  const [pin, setPin] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [peek, setPeek] = useState<PeekProps | null>(null);
  const [who, setWho] = useState("aria");
  const [folder, setFolder] = useState("dress");
  const [q, setQ] = useState("");
  const [outfit, setOutfit] = useState<Record<string, string | null>>({ aria: "dress-01", elena: "gym-02", noor: null });
  const [bg, setBg] = useState<string | null>("bg-01");
  const [props, setProps] = useState<PropTile[]>([{ url: ph("#6b4f3a", 120, 120, "bag"), label: "the brown quilted handbag" }]);
  const [queue, setQueue] = useState<File[]>([]);
  const [res, setRes] = useState("480p");
  const [ratio, setRatio] = useState("adaptive");
  const [len, setLen] = useState<{ mode: "auto" | "custom"; value: number }>({ mode: "auto", value: 10 });
  const [prompt, setPrompt] = useState(PROMPT);
  const [blocked, setBlocked] = useState(!!initial.blocked);

  const cast = PEOPLE.slice(0, people);
  const whoKey = people > 1 ? who : "aria";
  const cur = OUTFITS.find((o) => o.id === outfit[whoKey]) ?? null;
  const items = q.trim()
    ? OUTFITS.filter((o) => `${o.name} ${o.folder}`.toLowerCase().includes(q.trim().toLowerCase()))
    : OUTFITS.filter((o) => folder === "" || o.folder === folder);
  const secs = len.mode === "auto" ? 9 : len.value;
  const tokensFor = (k: string | null): string[] => {
    if (!k) return [];
    if (k === "clip") return ["@Video1"];
    if (k.startsWith("p:")) return ["@Image1", "@Image2", "@Image3"];
    if (k.startsWith("o:")) return ["@Image4"];
    if (k === "bg") return ["@Image5"];
    if (k.startsWith("r:")) return [`@Image${6 + Number(k.slice(2))}`];
    return [];
  };
  const showPeek = (el: HTMLElement | null | undefined, p: Omit<PeekProps, "x">) =>
    setPeek(el ? { ...p, x: peekX(el, panel.current, p.w) } : null);

  const persons: StackPerson[] = cast.map((p, i) => ({
    name: p.name,
    avatar: p.avatar,
    role: people === 1 ? "Replaces" : `Person ${i + 1}`,
    lifted: hover === `p:${p.id}` || pin === p.id,
    onClick: () => setPin((x) => (x === p.id ? null : p.id)),
    onMouseEnter: () => setHover(`p:${p.id}`),
    onMouseLeave: () => setHover(null),
  }));

  return (
    <div className="st-app">
      <Dock active="costs" />
      <main className="st-panel" ref={panel}>
        <div className="st-head">
          <span className="st-title">Stone</span>
          <span className="st-sub">the bar kit + primitives · sample data · <span className="num">/next/stone</span></span>
          <span className="st-spacer" />
          <div className="st-filters">
            {[1, 2, 3].map((n) => (
              <button key={n} type="button" className={`st-pill${people === n ? " on" : ""}`} onClick={() => setPeople(n)}>{n} {n === 1 ? "person" : "people"}</button>
            ))}
            <button type="button" className={`st-pill${blocked ? " on" : ""}`} onClick={() => setBlocked((b) => !b)}>Blocked</button>
            <button type="button" className={`st-pill${side ? " on" : ""}`} onClick={() => setSide((s) => !s)}>Side panel</button>
          </div>
          <SpendChip />
        </div>
        <div className={`st-body bar${side ? " side" : ""}`}>
          <Primitives />
        </div>

        {side && (
          <SidePanel
            foot={<><span className="st-count">Saved · 21:40</span><span className="st-spacer" /><button type="button" className="st-link" style={{ color: "var(--bad)" }}>Delete character…</button></>}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <div style={{ flex: 1, minWidth: 0 }}><Input defaultValue="Aria" style={{ fontWeight: 700 }} /></div>
              <Seg options={[{ value: "w", label: "Woman" }, { value: "m", label: "Man" }] as const} value="w" onChange={() => {}} />
            </div>
            <div>
              <Label>Notes</Label>
              <Textarea placeholder="e.g. She has no tattoos and wears no jewellery." />
            </div>
            <Check on={false} onChange={() => {}}>Add a short description of what happens</Check>
          </SidePanel>
        )}

        {gear && (
          <div className="st-sheet">
            <div className="st-sheet-head">
              <span className="t">Prompting</span>
              <span className="s">what Wan 3.0 receives when you press Generate</span>
              <span className="st-spacer" />
              <span className="st-count">{prompt.length.toLocaleString("en-US")} / 20,000</span>
              <button type="button" className="st-link" onClick={() => setPrompt(PROMPT)}>Reset template</button>
              <button type="button" className="st-link" onClick={() => void navigator.clipboard?.writeText(prompt)}>Copy</button>
              <button type="button" className="st-x plain" onClick={() => setGear(false)} aria-label="Close">✕</button>
            </div>
            <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
              <div style={{ width: 380, flex: "none", overflowY: "auto", padding: "16px 18px", boxSizing: "border-box", borderRight: "1px solid var(--line)", display: "flex", flexDirection: "column", gap: 18 }}>
                <GeminiToggle variant="sheet" on onChange={() => {}} />
              </div>
              <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", padding: "14px 18px 16px" }}>
                <PromptText text={prompt} composed={PROMPT} marks={MARKS} litTokens={tokensFor(hover)} editable onChange={setPrompt} large bare />
              </div>
            </div>
          </div>
        )}

        {peek && <Peek {...peek} />}

        <div className="st-bar-wrap">
          <div className="st-bar-tabs">
            <button type="button">Video <span className="k">Wan 3.0</span></button>
          </div>
          <div className="st-bar">
            <StackLayout
              people={persons}
              onAddPerson={() => setPeople((n) => Math.min(3, n + 1))}
              clip={
                <ClipCard
                  url="sample.mp4"
                  poster={ph("#2d3a40", 150, 266, "clip")}
                  label="▶ 0:09 · IMG_3649"
                  onRemove={() => toast({ kind: "ok", title: "Clip removed (demo)" })}
                  onClick={() => setPin((x) => (x === "clip" ? null : "clip"))}
                  onMouseEnter={() => setHover("clip")}
                  onMouseLeave={() => setHover(null)}
                />
              }
            />
            <div className="st-bar-mid">
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: -4 }}>
                <span className="st-seg">
                  <button type="button" className={view === "wardrobe" ? "on" : undefined} onClick={() => setView("wardrobe")}>Wardrobe</button>
                  <button type="button" className={view === "prompt" ? "on" : undefined} onClick={() => setView("prompt")}>Prompt</button>
                </span>
              </div>
              {view === "wardrobe" ? (
                <div className="st-wardrobe">
                  <WardrobeRow
                    kind="outfit"
                    who={cast.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar }))}
                    activeWho={whoKey}
                    onWho={setWho}
                    slot={cur}
                    onClear={() => setOutfit((o) => ({ ...o, [whoKey]: null }))}
                    folders={FOLDERS}
                    folder={folder}
                    onFolder={setFolder}
                    items={items}
                    selectedId={cur?.id ?? null}
                    defaultId={whoKey === "elena" ? "gym-02" : "dress-01"}
                    onPick={(it) => setOutfit((o) => ({ ...o, [whoKey]: it.id }))}
                    onSearch={setQ}
                    onAll={() => toast({ kind: "ok", title: "Opens the Wardrobe finder" })}
                    onUpload={() => toast({ kind: "ok", title: "Uploads into the wardrobe (demo)" })}
                    onHover={(it, el) => {
                      setHover(it ? `o:${it.id}` : null);
                      showPeek(it ? el : null, { title: it?.name ?? "", sub: `outfit · ${it?.folder}`, src: it?.url ?? "", w: 160, h: 284 });
                    }}
                  />
                  <div className="st-bar-sep" />
                  <WardrobeRow
                    kind="background"
                    slot={BGS.find((b) => b.id === bg) ?? null}
                    onClear={() => setBg(null)}
                    folders={BG_FOLDERS}
                    folder=""
                    onFolder={() => {}}
                    items={BGS}
                    selectedId={bg}
                    onPick={(it) => setBg(it.id)}
                    onAll={() => toast({ kind: "ok", title: "Opens the Wardrobe finder on backgrounds" })}
                    onUpload={() => toast({ kind: "ok", title: "Uploads into the wardrobe (demo)" })}
                    onHover={(it, el) => {
                      setHover(it ? "bg" : null);
                      showPeek(it ? el : null, { title: it?.name ?? "", sub: `background · ${it?.folder}`, src: it?.url ?? "", w: 160, h: 284 });
                    }}
                  />
                  <div className="st-bar-sep" />
                  <PropsGrid
                    props={props.map((p, i) => ({ ...p, token: `@Image${6 + i}` }))}
                    onAdd={(files) => setQueue((qq) => [...qq, ...files])}
                    onRemove={(i) => setProps((ps) => ps.filter((_, j) => j !== i))}
                    onHover={(i, el) => {
                      setHover(i === null ? null : `r:${i}`);
                      const p = i === null ? null : props[i];
                      showPeek(p ? el : null, { title: p?.label ?? "", sub: `prop · @Image${6 + (i ?? 0)}`, src: p?.url ?? "", w: 220, h: 220 });
                    }}
                  />
                </div>
              ) : (
                <PromptText
                  text={prompt}
                  composed={PROMPT}
                  litTokens={tokensFor(hover)}
                  editable
                  onChange={setPrompt}
                  onReset={() => setPrompt(PROMPT)}
                  onCopy={() => void navigator.clipboard?.writeText(prompt)}
                />
              )}
            </div>
            <div className="st-bar-sep" />
            <RunColumn
              resolution={res}
              onResolution={setRes}
              length={{ mode: len.mode, auto: 9, value: len.value, onChange: setLen }}
              cost={`≈ $${(RATE[res] * secs).toFixed(2)}`}
              costNote={`${res} · ${secs} s · on your Atlas key · Prompt enhance ≈ $0.01`}
              ratio={{ value: ratio, options: ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"], onChange: setRatio }}
              gearOn={gear}
              onGear={() => setGear((g) => !g)}
              primary={{
                label: "Generate",
                shortcut: "⌘⏎",
                onClick: () => toast({ kind: "ok", title: "Demo only — nothing was generated" }),
                blocked: blocked ? "Save your Atlas key first" : undefined,
                onBlockedClick: () => toast({ title: "Blocked", detail: "Save your Atlas key first" }),
              }}
            />
          </div>
        </div>

        {queue.length > 0 && (
          <PropLabelDialog
            key={`${queue[0].name}-${queue.length}`}
            file={queue[0]}
            index={1}
            total={queue.length}
            onCancel={() => setQueue((qq) => qq.slice(1))}
            onAdd={(label) => {
              const f = queue[0];
              setQueue((qq) => qq.slice(1));
              setProps((ps) => [...ps, { url: URL.createObjectURL(f), label }]);
            }}
          />
        )}
        <ToastHost />
      </main>
    </div>
  );
}
