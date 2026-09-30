"use client";

// /characters — the user's saved characters (REDESIGN_2026-09 §5 R3 · App Screens
// `screen=characters`; the mechanism is docs/CHARACTERS_BULK_WAN.md §7). A 4-up grid of 3:4 face
// cards: the default face (cover, on white) with small body / expression sheet / default outfit
// thumbs at its bottom-left (only those that exist), then the name and "woman · 3 videos · default
// outfit dress-01". The last cell is "+ New character" — a small dialog (a name, Woman / Man) →
// created and opened. The header's "Wardrobe" / "Backgrounds" / "Misc" open the wardrobe window in
// its manage mode (WardrobeFinder) on that kind. Until the characters' migrations are applied the page says which
// one to run instead (the route's own "run supabase/…" text).

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SpendChip from "@/components/costs/SpendChip";
import { WardrobeFinder, shortName } from "@/components/ui/WardrobeFinder";
import { ToastHost } from "@/components/ui/feedback";
import {
  CHARACTER_NAME_MAX,
  characterAvatar,
  createCharacter,
  defaultAsset,
  fetchCharacters,
  type CharacterWithAssets,
} from "@/lib/characters";
import { parallel } from "@/lib/parallel";
import { createClient } from "@/lib/supabase/client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import type { WanGender } from "@/lib/wan/types";
import type { WardrobeKind } from "@/lib/wardrobe";
import GenderSeg from "./GenderSeg";
import { errText, isMigrationError, plural } from "./characterUi";

export default function CharactersNext() {
  const router = useRouter();
  const [list, setList] = useState<CharacterWithAssets[] | null>(null); // null = loading
  const [loadError, setLoadError] = useState<string | null>(null);
  // videos made with each character (generations.character_id), once counted
  const [videos, setVideos] = useState<Record<string, number>>({});
  const [creating, setCreating] = useState(false); // the New character dialog
  // the wardrobe window, open in its manage mode (null = closed)
  const [library, setLibrary] = useState<WardrobeKind | null>(null);
  const closeCreate = useCallback(() => setCreating(false), []);
  const closeLibrary = useCallback(() => setLibrary(null), []);

  useEffect(() => {
    let on = true;
    queueMicrotask(async () => {
      let cs: CharacterWithAssets[];
      try {
        cs = await fetchCharacters();
      } catch (e) {
        if (on) {
          setLoadError(errText(e));
          setList([]);
        }
        return;
      }
      if (!on) return;
      setList(cs);
      // one indexed head count per character (the user's own rows, RLS)
      const supabase = createClient();
      const counts: Record<string, number> = {};
      await parallel(cs, 4, async (c) => {
        const { count, error } = await supabase
          .from("generations")
          .select("id", { count: "exact", head: true })
          .eq("character_id", c.id)
          .is("archived_at", null) // counts what the character page lists (phase-ag, 2026-09-26)
          .is("dismissed_at", null); // … without the failed ones the user cleared (phase-ah, 2026-09-26)
        if (!error && count != null) counts[c.id] = count;
      });
      if (on) setVideos(counts);
    });
    return () => {
      on = false;
    };
  }, []);

  const missing = !!loadError && isMigrationError(loadError);
  const count = list?.length ?? 0;

  let body: React.ReactNode;
  if (loadError) {
    body = (
      <div className="st-ch-msg">
        <b>{missing ? "Characters needs its database tables" : "Your characters could not be loaded"}</b>
        <span>{missing ? `${loadError} in the Supabase SQL editor` : loadError}</span>
      </div>
    );
  } else {
    body = (
      <div className="st-ch-grid">
        {list === null
          ? Array.from({ length: 2 }, (_, i) => (
              <div key={i} className="st-ch-card" aria-busy="true">
                <div className="st-ch-face ghost">
                  <span className="st-shimmer" />
                </div>
                <div className="st-ch-cap">
                  <b>&nbsp;</b>
                  <span>&nbsp;</span>
                </div>
              </div>
            ))
          : list.map((c) => <CharacterCard key={c.id} c={c} videos={videos[c.id]} />)}
        <button type="button" className="st-ch-new" disabled={list === null} onClick={() => setCreating(true)}>
          <span className="plus">+</span>
          <b>New character</b>
          <span>A face is all it needs. Body and expressions are optional.</span>
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="st-head">
        <span className="st-title">Characters</span>
        {list !== null && !loadError && (
          <span className="st-sub">
            <span className="st-num">{count}</span> {count === 1 ? "character" : "characters"}
          </span>
        )}
        <span className="st-spacer" />
        <button type="button" className="st-btn" onClick={() => setLibrary("outfit")}>
          Wardrobe
        </button>
        <button type="button" className="st-btn" onClick={() => setLibrary("background")}>
          Backgrounds
        </button>
        <button type="button" className="st-btn" onClick={() => setLibrary("misc")}>
          Misc
        </button>
        <button type="button" className="st-btn primary st-ch-newbtn" disabled={missing} onClick={() => setCreating(true)}>
          + New character
        </button>
        <SpendChip />
      </div>
      <div className="st-body st-ch-body">{body}</div>

      <WardrobeFinder kind={library ?? "outfit"} open={!!library} onClose={closeLibrary} />
      {creating && (
        <NewCharacterDialog
          onClose={closeCreate}
          onCreated={(c) => router.push(`/characters/${c.id}`)}
        />
      )}
      <ToastHost />
    </>
  );
}

/** One face card: 3:4, the default face on white, the small reference thumbs, then the caption. */
function CharacterCard({ c, videos }: { c: CharacterWithAssets; videos: number | undefined }) {
  const face = characterAvatar(c); // the thumbnail, else the default face picture
  const body = defaultAsset(c, "body");
  const expr = defaultAsset(c, "expressions");
  const outfit = c.default_outfit;
  const href = `/characters/${c.id}`;
  const minis = [
    body && { key: "body", url: body.url, title: "Body" },
    expr && { key: "expr", url: expr.url, title: "Expressions" },
    outfit && { key: "outfit", url: outfit.url, title: "Default outfit" },
  ].filter((x): x is { key: string; url: string; title: string } => !!x);
  return (
    <Link href={href} className="st-ch-card" data-id={c.id} title={c.name}>
      <div className={face ? "st-ch-face" : "st-ch-face empty"}>
        {face ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl(face, 400)} alt="" loading="lazy" onError={thumbFallback} />
        ) : (
          <span className="noface">
            <b>{c.name.slice(0, 1).toUpperCase()}</b>
            <span>no face picture yet</span>
          </span>
        )}
        {minis.length > 0 && (
          <span className="minis">
            {minis.map((m) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={m.key} src={thumbUrl(m.url, 64)} alt="" title={m.title} loading="lazy" onError={thumbFallback} />
            ))}
          </span>
        )}
      </div>
      <span className="st-ch-cap">
        <b>{c.name}</b>
        <span>
          {c.gender} · {videos == null ? "… videos" : plural(videos, "video")} ·{" "}
          {outfit ? `default outfit ${shortName(outfit)}` : "no default outfit"}
        </span>
      </span>
    </Link>
  );
}

/** "+ New character": a name and a gender → created, then its page. Esc / the scrim cancel. */
function NewCharacterDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (c: CharacterWithAssets) => void;
}) {
  const [name, setName] = useState("");
  const [gender, setGender] = useState<WanGender>("woman");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function create() {
    const n = name.trim();
    if (!n || busy) return;
    setBusy(true);
    setErr(null);
    try {
      onCreated(await createCharacter({ name: n, gender }));
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <div className="rs-modal-ov" onClick={onClose}>
      <div
        className="rs-dialog st-ch-dlg"
        role="dialog"
        aria-modal="true"
        aria-label="New character"
        onClick={(e) => e.stopPropagation()}
      >
        <h3>New character</h3>
        <p>A face is all it needs. Body and expressions are optional.</p>
        <div className="f">
          <input
            ref={input}
            className="st-ch-name"
            value={name}
            maxLength={CHARACTER_NAME_MAX}
            placeholder="Name, e.g. Anna"
            aria-label="name"
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void create();
            }}
          />
          <GenderSeg value={gender} onChange={setGender} disabled={busy} />
        </div>
        {err && <p className="bad">{err}</p>}
        <div className="row">
          <button type="button" className="st-btn" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="st-btn primary" disabled={!name.trim() || busy} onClick={() => void create()}>
            {busy ? "Creating…" : "Create"}
          </button>
        </div>
      </div>
    </div>
  );
}
