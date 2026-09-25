"use client";

// /characters — the user's saved characters (docs/CHARACTERS_BULK_WAN.md §7): one tile per
// character (its default face, name, "gender · n videos") and "New character" (a name and a
// gender) → created and opened. A character is what Studio › Video and Bulk fill a person from: a
// name, a gender and pictures. Until the characters' migrations are applied the list says which
// one to run instead (the route's own "run supabase/…" text). "Wardrobe" and "Backgrounds" open
// the wardrobe library ("Wardrobe (2026-09-25b)") in the finder's manage mode — there is no
// separate library page.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/Button";
import { WardrobeFinder } from "@/components/ui/WardrobeFinder";
import GridTile from "@/components/ui/GridTile";
import { Hint, Input, Label, Seg } from "@/components/ui/fields";
import { ToastHost } from "@/components/ui/feedback";
import { Group } from "@/components/studio/Inspector";
import {
  CHARACTER_NAME_MAX,
  createCharacter,
  defaultAsset,
  fetchCharacters,
  type CharacterWithAssets,
} from "@/lib/characters";
import { parallel } from "@/lib/parallel";
import { createClient } from "@/lib/supabase/client";
import type { WanGender } from "@/lib/wan/types";
import type { WardrobeKind } from "@/lib/wardrobe";
import { GENDERS, errText, isMigrationError, plural } from "./characterUi";

export default function CharactersNext() {
  const router = useRouter();
  const [list, setList] = useState<CharacterWithAssets[] | null>(null); // null = loading
  const [loadError, setLoadError] = useState<string | null>(null);
  // videos made with each character (generations.character_id), once counted
  const [videos, setVideos] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [gender, setGender] = useState<WanGender>("woman");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // the wardrobe library, open in the finder's manage mode (null = closed)
  const [library, setLibrary] = useState<WardrobeKind | null>(null);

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
          .eq("character_id", c.id);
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

  async function create() {
    const n = name.trim();
    if (!n || busy || missing) return;
    setBusy(true);
    setErr(null);
    try {
      const c = await createCharacter({ name: n, gender });
      router.push(`/characters/${c.id}`);
    } catch (e) {
      setErr(errText(e));
      setBusy(false);
    }
  }

  return (
    <>
      <main className="rs-main">
        <div className="rs-topbar">
          <span className="rs-crumb">Characters</span>
          <span className="rs-spacer" />
          {list !== null && !loadError && <span className="rs-cstat rs-mono">{plural(count, "character")}</span>}
        </div>
        <div className="rs-secthead">
          <h2 className="rs-sectionhead">All characters</h2>
          <span className="f">
            <Button size="sm" variant="ghost" onClick={() => setLibrary("outfit")}>
              Wardrobe
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setLibrary("background")}>
              Backgrounds
            </Button>
            <Button size="sm" disabled={missing} onClick={() => nameRef.current?.focus()}>
              New character
            </Button>
          </span>
        </div>
        <WardrobeFinder kind={library ?? "outfit"} open={!!library} onClose={() => setLibrary(null)} />
        <div className="rs-hlist">
          {missing ? (
            <div className="rs-hempty">
              <div className="t">Characters needs its database tables</div>
              <div className="d">{loadError} in the Supabase SQL editor</div>
            </div>
          ) : loadError ? (
            <div className="rs-hempty">
              <div className="t">Your characters could not be loaded</div>
              <div className="d">{loadError}</div>
            </div>
          ) : list === null ? (
            <div className="rs-hempty">
              <div className="t">Loading…</div>
            </div>
          ) : list.length === 0 ? (
            <div className="rs-hempty">
              <div className="t">No characters yet</div>
              <div className="d">make one on the right: a name, a gender, then its pictures</div>
            </div>
          ) : (
            <div className="rs-hgrid">
              {list.map((c) => {
                const face = defaultAsset(c, "face");
                const n = videos[c.id];
                const href = `/characters/${c.id}`;
                return (
                  <div key={c.id} className="rs-chartile">
                    <GridTile url={face?.url} thumbWidth={400} title={c.name} onOpen={() => router.push(href)}>
                      {!face && <span className="rs-charnoface">no face picture yet</span>}
                    </GridTile>
                    <Link href={href} className="rs-charcap">
                      <b>{c.name}</b>
                      <span className="rs-mono">
                        {c.gender} · {n == null ? "… videos" : plural(n, "video")}
                      </span>
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <aside className="rs-inspector">
        <div className="rs-insp-body">
          <Group title="New character">
            <Label htmlFor="rs-newchar">Name</Label>
            <Input
              id="rs-newchar"
              ref={nameRef}
              value={name}
              maxLength={CHARACTER_NAME_MAX}
              placeholder="e.g. Anna"
              disabled={missing}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void create();
              }}
            />
            <div className="rs-wgap">
              <Seg options={GENDERS} value={gender} onChange={setGender} disabled={missing} />
            </div>
            <Hint>
              A character is a name, a gender and pictures: a face, a body and an expression sheet, plus a
              default outfit. Pick it for a person in Studio › Video (or in Bulk) and that person is filled in one go.
            </Hint>
            {err && <Hint bad>{err}</Hint>}
          </Group>
        </div>
        <div className="rs-insp-foot">
          <Button block disabled={!name.trim() || busy || missing} onClick={() => void create()}>
            {busy ? "Creating…" : "Create character"}
          </Button>
        </div>
      </aside>
      <ToastHost />
    </>
  );
}
