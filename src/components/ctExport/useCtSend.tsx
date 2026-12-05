"use client";

// CT2a — `useCtSend({ characters })` → { send(targets, opts?), busy, ui }: the whole "Send to Content Tracker" flow with
// the app's own dialogs and toasts. Render `ui` once anywhere (it is portalled). The rule (Adam, 2026-12-05): only
// content SAVED in a model's folder goes; anything else gets the "Not saved for a model yet" dialog, which saves it
// first — the Studio's Save path (POST /api/saved/items on the account's rows, from "<her folder>/Generations",
// feed/useSavedMarks quickSaveHomeOf) — then sends it.
//   0. CT4: every file already in the CT (the page's states) → "Already in the Content Tracker", nothing asked (CT7: only
//      "done" is in it; queued / running are "Already being sent…", never sent twice nor counted as there)
//   1. a dry check first (CT4: one file too) so nothing goes before the questions:
//      (CT7: POST /api/ct-export/check, left out of the activity log) which character (several hold it; CT7: the answer
//      is kept for the files that asked, sent per file) → her CT model (picked once, POST /api/ct-export/model) → save first?
//      ("Send the saved ones only" when some would go — its answer IS the go-ahead) → else CT4's question "Send to the
//      Content Tracker?" (what goes, to whom; Cancel · Send, Enter sends). `confirm: false` (a Try again / Retry) skips
//      step 0 and the question.
//   2. the send (batches of 50); what comes back still unresolved (her model, which character; one file: save first)
//      is asked and sent again (3 rounds at most)
//   3. the toast (one file: its outcome; several: "12 sent · 2 already there · 1 failed"); the queued ones are watched
//      until done / failed (useCtStatus watchSent: "In the Content Tracker · {model}" · "couldn't copy" + Retry)

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { CtExportItemResult, CtStatusItemResult, CtTarget } from "@/lib/ctExport/model";
import { CT_ERROR_WORDS } from "@/lib/ctExport/model";
import { CT_UI_COPY, ctConfirmOf, labIdOfSend, nameOfCharacter, sentToastOf, sharedCharacterOf, triageOf, uniqueTargets, unsavedAskOf, type CtCharacter, type CtSendTarget, type CtTriage } from "@/lib/ctExport/ui";
import { emitCtSent, emitCtStates, postExport, postModel } from "@/components/ctExport/api";
import { watchSent, type CtStates } from "@/components/ctExport/useCtStatus";
import { CtDialog, type CtDialogProps } from "@/components/ctExport/CtDialog";
import SavePicker from "@/components/saved/SavePicker";
import { saveOutputsToFolder, useSavedTree } from "@/components/saved/useSaved";
import { homeAtOf } from "@/components/saved/savedView";
import { quickSaveHomeOf } from "@/components/feed/useSavedMarks";
import { SAVED_COPY, type SavedFolderNode } from "@/lib/saved/model";
import { toast } from "@/components/ui/feedback";
import { useIsPhone } from "@/lib/useIsPhone";

/** `confirm` false: no question before the send and no "already" short cut (Try again / Retry re-send at once) */
export type CtSendOpts = { characterId?: string | null; confirm?: boolean };
export type CtSend = { send: (targets: readonly CtSendTarget[], opts?: CtSendOpts) => Promise<void>; busy: boolean; ui: ReactNode };

/** the folder "Save for her" saves into: "<her folder>/Generations" when it is there, else her folder; null = neither
 *  (the picker opens instead — SP3: a folder is never made here) */
export function ctHomeFolderOf(c: CtCharacter, characters: readonly CtCharacter[], tree: readonly SavedFolderNode[]): { id: string | null; home: string } {
  const home = quickSaveHomeOf({ characterId: c.id, params: undefined }, characters, tree);
  const at = homeAtOf(tree, home);
  if (at?.id) return { id: at.id, home };
  return { id: tree.find((f) => !f.parent_id && f.character_id === c.id)?.id ?? null, home };
}

type Asking = Omit<CtDialogProps, "onAnswer"> & { resolve: (key: string | null) => void };
type Picking = { rows: string[]; home: string; resolve: (ok: boolean) => void };

/** `states` = the page's CT states (useCtStatus): what is already in the CT is left out of the question's count */
export function useCtSend({ characters, states }: { characters: readonly CtCharacter[]; states?: CtStates }): CtSend {
  const phone = useIsPhone();
  const tree = useSavedTree();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  const ctx = useRef({ characters, folders: tree.folders, states });
  useEffect(() => {
    ctx.current = { characters, folders: tree.folders, states };
  }, [characters, tree.folders, states]);

  const ask = (d: Omit<CtDialogProps, "onAnswer">) => new Promise<string | null>((resolve) => setAsking({ ...d, resolve }));
  const pickFolder = (rows: string[], home: string) => new Promise<boolean>((resolve) => setPicking({ rows, home, resolve }));

  /** save these files' rows for her first ("save" = her folder at once; "pick" = the picker from there) → saved? */
  const saveFirst = async (targets: readonly CtSendTarget[], how: "save" | "pick"): Promise<boolean> => {
    const rows = [...new Set(targets.map((t) => t.generation_id))];
    const her = sharedCharacterOf(targets);
    const { characters: chars, folders } = ctx.current;
    const at = her && folders ? ctHomeFolderOf(her, chars, folders) : { id: null, home: her ? quickSaveHomeOf({ characterId: her.id, params: undefined }, chars, folders ?? []) : "" };
    if (how === "save" && at.id) {
      try {
        const r = await saveOutputsToFolder(at.id, rows);
        toast({ kind: "ok", title: rows.length > 1 ? SAVED_COPY.savedN(rows.length, r.folder.path) : SAVED_COPY.savedTo(r.folder.path) });
        return true;
      } catch (e) {
        toast({ kind: "err", title: CT_UI_COPY.saveFailed, detail: e instanceof Error ? e.message : String(e) });
        return false;
      }
    }
    return pickFolder(rows, at.home);
  };

  const askUnsaved = (targets: readonly CtSendTarget[], total: number, reason: "not_saved" | "saved_without_model", canSendSaved: boolean) => {
    const a = unsavedAskOf({ n: targets.length, total, reason, character: sharedCharacterOf(targets), canSendSaved });
    return ask({
      title: a.title,
      body: a.body,
      buttons: [
        ...(a.savedOnly ? [{ key: "savedOnly", label: a.savedOnly }] : []),
        { key: "pick", label: a.chooseFolder, main: !a.saveFor },
        ...(a.saveFor ? [{ key: "save", label: a.saveFor, main: true }] : []),
      ],
    }) as Promise<"save" | "pick" | "savedOnly" | null>;
  };

  /** which character / her model: asked; false = cancelled, "changed" = answered (send those again). CT7: the character
   *  answered is kept for the files that asked (`chosen`), never applied to the whole batch */
  const resolve = async (t: CtTriage, byLab: ReadonlyMap<string, CtSendTarget>, chosen: Map<string, string>): Promise<boolean | "changed"> => {
    const { characters: chars } = ctx.current;
    let changed = false;
    if (t.character) {
      const id = await ask({
        title: CT_UI_COPY.whichCharacter,
        body: CT_ERROR_WORDS.character_ambiguous,
        rows: t.character.characterIds.map((c) => ({ key: c, label: nameOfCharacter(c, chars) ?? "A deleted character" })),
      });
      if (!id) return false;
      for (const labId of t.character.labIds) chosen.set(labId, id);
      changed = true;
    }
    for (const m of t.model) {
      const name = nameOfCharacter(m.characterId, chars) ?? byLab.get(m.labIds[0])?.character?.name ?? null;
      if (!m.characterId || !m.models.length) {
        // CT7: an empty list is the CT's answer (an unreadable one comes back as ct_unreachable) — never "didn't answer"
        toast({ kind: "err", title: CT_UI_COPY.notSent, detail: m.models.length ? CT_ERROR_WORDS.model_not_found : CT_UI_COPY.noModels });
        return false;
      }
      const model = await ask({ title: name ? CT_UI_COPY.whichModel(name) : CT_UI_COPY.whichModelUnknown, rows: m.models.map((x) => ({ key: x, label: x })) });
      if (!model) return false;
      const r = await postModel(m.characterId, model);
      if (!r.ok) {
        toast({ kind: "err", title: CT_UI_COPY.notSent, detail: CT_ERROR_WORDS[r.error as keyof typeof CT_ERROR_WORDS] ?? CT_ERROR_WORDS.ct_error });
        return false;
      }
      changed = true;
    }
    return changed ? "changed" : true;
  };

  const flow = async (input: readonly CtSendTarget[], opts: CtSendOpts, again: (t: CtTarget[]) => void) => {
    const all = uniqueTargets(input.filter((t) => !t.item_id && t.media_index >= 0));
    if (!all.length) return;
    const byLab = new Map(all.map((t) => [labIdOfSend(t), t]));
    const pick = (ids: readonly string[]) => ids.map((id) => byLab.get(id)).filter((t): t is CtSendTarget => !!t);
    const characterId = opts.characterId ?? null;
    /** CT7: the character answered per file (the "Which model is this for?" question's files only) */
    const chosen = new Map<string, string>();
    const characterOf = (labId: string) => chosen.get(labId);
    const multi = all.length > 1;
    const confirm = opts.confirm !== false;
    // CT4: in the CT already — never counted in the question. CT7: only "done" is in it; queued / running are on their
    // way ("being sent"): not counted, not sent again, never "already there"
    const stateOf = (t: CtSendTarget) => ctx.current.states?.get(labIdOfSend(t))?.state;
    const inCt = (t: CtSendTarget) => stateOf(t) === "done";
    const moving = (t: CtSendTarget) => stateOf(t) === "queued" || stateOf(t) === "running";
    if (confirm) {
      const q = ctConfirmOf(all.map((t) => ({ inCt: inCt(t), moving: moving(t) })));
      if (q?.kind === "already" || q?.kind === "sending") {
        toast({ kind: "ok", title: q.kind === "already" ? CT_UI_COPY.already : CT_UI_COPY.beingSent });
        return;
      }
    }
    const skipped: CtTriage["skipped"] = [];
    const failed: CtTriage["failed"] = [];
    const sent: CtExportItemResult[] = [];
    let toSend = all;

    // 1. everything asked before anything goes (CT4: one file too)
    {
      const goesTo = new Map<string, string>();
      const dryOf = async () => {
        const got = await postExport(all, { characterId, characterOf, dry: true });
        for (const r of got) if (r.ok && r.dry && r.characterId) goesTo.set(r.labId, r.characterId);
        return triageOf(got);
      };
      let t = await dryOf();
      for (let i = 0; i < 3; i++) {
        const r = await resolve(t, byLab, chosen);
        if (r === false) return;
        if (r !== "changed") break;
        t = await dryOf();
      }
      skipped.push(...t.skipped);
      failed.push(...t.failed);
      const ready = new Set(t.ready);
      // the "Not saved for a model yet" answer is the go-ahead: no second question after it
      let agreed = !confirm;
      if (t.unsaved.labIds.length) {
        const a = await askUnsaved(pick(t.unsaved.labIds), all.length, t.unsaved.reason, ready.size > 0);
        if (!a) return;
        agreed = true;
        if (a !== "savedOnly") {
          if (!(await saveFirst(pick(t.unsaved.labIds), a))) return;
          for (const id of t.unsaved.labIds) ready.add(id);
        }
      }
      // CT7: what is on its way is not sent again (a Try again — confirm false — sends what it names)
      toSend = all.filter((x) => ready.has(labIdOfSend(x)) && !(confirm && moving(x)));
      if (!toSend.length && !skipped.length && !failed.length && all.some((x) => ready.has(labIdOfSend(x)))) {
        toast({ kind: "ok", title: CT_UI_COPY.beingSent });
        return;
      }
      // CT4: the question — what goes (the files not in the CT yet), to whom (the dry pass's character, else the page's)
      if (!agreed && toSend.length) {
        const { characters: chars } = ctx.current;
        const q = ctConfirmOf(toSend.map((x) => ({ kind: x.kind ?? null, name: nameOfCharacter(goesTo.get(labIdOfSend(x)) ?? null, chars) ?? x.character?.name ?? null, inCt: inCt(x) })));
        if (q?.kind === "ask") {
          const go = await ask({ title: q.ask.title, body: q.ask.body, buttons: [{ key: "send", label: q.ask.send, main: true }], enterKey: "send" });
          if (go !== "send") return;
        }
      }
    }

    // 2. the send; what comes back unresolved is asked and sent again
    let pending = toSend;
    for (let round = 0; round < 4 && pending.length; round++) {
      const t = triageOf(await postExport(pending, { characterId, characterOf }));
      sent.push(...t.sent);
      skipped.push(...t.skipped);
      failed.push(...t.failed);
      const next: string[] = [];
      const last = round === 3;
      const r = last ? true : await resolve(t, byLab, chosen);
      if (r === "changed") next.push(...(t.character?.labIds ?? []), ...t.model.flatMap((m) => m.labIds));
      if (t.unsaved.labIds.length) {
        if (r !== false && !multi && !last) {
          const a = await askUnsaved(pick(t.unsaved.labIds), 1, t.unsaved.reason, false);
          if (a && a !== "savedOnly" && (await saveFirst(pick(t.unsaved.labIds), a))) next.push(...t.unsaved.labIds);
        } else if (multi) skipped.push({ reason: t.unsaved.reason, labIds: t.unsaved.labIds });
      }
      if (r === false) break;
      pending = pick(next);
    }

    // 3. say it; the queued ones are watched until they settle
    const said = sentToastOf({ sent, failed, skipped });
    if (said) toast(said);
    if (sent.length) {
      emitCtStates(sent.map((s): CtStatusItemResult => ({ labId: s.labId, ok: true, ...(s.state ? { state: s.state } : {}), ...(s.model ? { model: s.model } : {}), ...(s.openUrl && s.state === "done" ? { openUrl: s.openUrl } : {}) })));
      emitCtSent();
      watchSent(pick(sent.filter((s) => s.state === "queued" || s.state === "running").map((s) => s.labId)), again);
    }
  };

  const sendRef = useRef<CtSend["send"] | null>(null);
  const send = useCallback(async (targets: readonly CtSendTarget[], opts: CtSendOpts = {}) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await flow(targets, opts, (t) => void sendRef.current?.(t, { ...opts, confirm: false }));
    } catch (e) {
      toast({ kind: "err", title: CT_UI_COPY.notSent, detail: e instanceof Error ? e.message : String(e) });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    // flow reads the latest page context through ctx (a ref): the callback stays stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  const answer = (key: string | null) => {
    asking?.resolve(key);
    setAsking(null);
  };
  const done = () => {
    picking?.resolve(true);
    setPicking(null);
  };
  const close = () => {
    picking?.resolve(false);
    setPicking(null);
  };
  const ui = (
    <>
      {asking && <CtDialog title={asking.title} body={asking.body} rows={asking.rows} buttons={asking.buttons} enterKey={asking.enterKey} onAnswer={answer} />}
      {picking &&
        createPortal(
          <SavePicker mode={{ kind: "save", ids: [], characterId: null, outputs: picking.rows, ...(picking.home ? { home: picking.home } : {}) }} anchor={null} phone={phone} onClose={close} onDone={done} />,
          document.body,
        )}
    </>
  );
  return { send, busy, ui };
}
