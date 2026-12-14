// MI1 · put text on the clipboard and say whether it got there (the Lightbox's Copy id said "Copied" even when the
// browser refused). Browser only. `text` may still be on its way (an id being read): Safari keeps a write only when it
// starts inside the press, so a ClipboardItem takes the promise there; elsewhere the text is awaited and written. The
// last resort is a hidden field copied with execCommand, put inside the open dialog (a modal's outside is inert).

export async function writeClipboard(text: string | Promise<string | null>, near?: Element | null): Promise<boolean> {
  const cb = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  if (typeof text !== "string") {
    if (cb?.write && typeof ClipboardItem !== "undefined") {
      const blob = text.then((t) => {
        if (!t) throw new Error("nothing to copy");
        return new Blob([t], { type: "text/plain" });
      });
      try {
        await cb.write([new ClipboardItem({ "text/plain": blob })]);
        return true;
      } catch {
        // refused (or no text): written below once the text is here
      }
    }
    const t = await text.catch(() => null);
    if (!t) return false;
    text = t;
  }
  try {
    if (cb?.writeText) {
      await cb.writeText(text);
      return true;
    }
  } catch {
    // refused (no focus, an insecure origin): the old way below
  }
  return execCopy(text, near ?? null);
}

function execCopy(text: string, near: Element | null): boolean {
  if (typeof document === "undefined") return false;
  const back = document.activeElement as HTMLElement | null;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none";
  (near?.closest("[data-lightbox]") ?? document.body).appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  ta.remove();
  back?.focus?.({ preventScroll: true });
  return ok;
}
