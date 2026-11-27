# BP12 · Blueprints: the Studio's templates, sizes and prompt templates on every step (2026-11-27)

Bartolic, testing bulk: "there should be our templates there too and also the size like there is no squares there and
the different sizes on the swap and also the prompt templates we have from studio need to show up here as well".

- Her pictures and templates one tap away under a step's pictures (the Studio's rows, `st-group` / `st-qt`): a tap
  ticks it in (or out) on every reel of the batch.
- Size / aspect ratio / ratio settings are the Studio's ShapePicker (rectangles with the ratio, "Picture 1" first where
  the model's default does not adapt). "Like picture 1" is resolved at send time per reel from that reel's picture 1
  (`sentSettings`, `useMediaSize.read`). The blueprints' own sizes (1584*2816) stay as they were.
- The Studio's prompt templates (TemplatePicker + useTemplates, the same account list, her tagged ones first) above
  each step's prompt; a pick fills the prompt word for word on every reel; the box is still sent exactly as typed. The
  step and the run's `params.blueprint` keep `template {id, name}`.
- /blueprints loads play.css (Studio classes; its few `.bp-` rules are the Studio's own buttons).

Gates: tsc 0, lint 0 errors, blueprints:golden 34/34, wan:golden 7/7, build clean.

BP12b (same day): the one-tap rows of her pictures and templates under each step are removed again (Bartolic: "I can see
that by pressing add anyways"); Add keeps them. Sizes and prompt templates stay.
