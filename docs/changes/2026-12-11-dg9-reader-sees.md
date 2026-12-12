# DG9 · Describe & generate: the meta prompt is editable in place, the reader's inputs are ticks, the model's reference cap shows, and the reason for a blocked Generate is shown (2026-12-11)

**Asked (Bartolic, 12-11):** the meta prompt "needs to be able to edit it"; "options to choose what to input into the
meta prompt … always the original image … clothing and references … in most cases you want to add [them] … but we
should have the option not to"; "some models only take five references, so that should be known"; "at least tell me
why I can't generate".

- **Reader sees**: The original (always, a fixed tick) · References · Clothing, both ON by default. References is its own
  switch now (`neonRefs`), no longer derived from the meta prompt (A/C only pick the words). Clothing off = only the
  image model gets the outfit (`neonClothing: false` on the run; the ask's clothing line goes too).
- **Meta prompt**: under the chip, a text box with the picked template's words. An edit is the bar's own
  (`metaText`, the template itself is unchanged); the run is named "<template> · edited"; "Edited · back to the template"
  resets. Picking another template clears the edit.
- **References cap**: the field counts "n of <the picked model's cap>" (its pictures minus the outfit's place) and
  names the model ("Qwen Image 3.0 Edit takes up to 3").
- **Why Generate is off**: the reason in red above the Generate row (it was only a hover title on a grey button).

Gates: tsc 0, lint 0 errors, wan:golden 7/7, describe 75/75 (DG7c's "meta prompt decides" check replaced by DG9's).
