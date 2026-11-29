# The cards' logos — where they come from

`scripts/models-pictures.mts` draws these marks into the Playground cards' pictures (`public/models/*.webp`; PC1 part 2,
2026-10-31, docs/MODELS.md "The cards' pictures"). The marks are their owners' trademarks. They are used only to say who made
a model (the hero) and who serves it (the small corner disc). They imply no endorsement.

## The set: `@lobehub/icons-static-svg@1.101.0` (MIT)
Every `.svg` in this folder except `runpod.svg` is a file from that package (`icons/<name>.svg`), copied byte for byte as
shipped. LobeHub, https://github.com/lobehub/lobe-icons. Its licence is MIT (the package's `"license": "MIT"`; the full text
is at https://github.com/lobehub/lobe-icons/blob/master/LICENSE):

> MIT License — Copyright (c) LobeHub
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
> files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
> modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
> Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
> Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
> WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
> COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
> ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

A `-color` file is the brand's own colours, drawn as is. A plain file is the mono mark (`currentColor`), drawn in the
cards' ink `#eceef2`.

## `runpod.svg`
RunPod's own mark, from runpod.io's navbar logo (`runpod-logo-white.svg` on its CDN). The wordmark's letters were removed and
the hexagon kept in a 32 box as `currentColor` (Fable, 2026-10-31; the file's comment says so). The set has no RunPod icon.

## `wan.png`
Wan's own mark (the purple hexagonal knot): the Wan-Video organisation's GitHub avatar (https://github.com/Wan-Video), a
200 × 200 PNG with transparency, taken by Fable on 2026-10-31. The set has no Wan icon. The mark is its owner's (Alibaba's
Wan team) and is used only to say which model a card is. If a vector of the mark turns up, `wan.svg` under the same name
replaces it: the generator prefers a `.svg` over a `.png` of the same name.

## Which file stands for whom (the generator's table, `LOGOS` in scripts/models-pictures.mts)
Developers: openai → openai · qwen → qwen-color · google → google-color · anthropic → anthropic · mistral → mistral-color ·
deepseek → deepseek-color · meta → meta-color · nvidia → nvidia-color · minimax → minimax-color · moonshot → moonshot ·
tencent → tencent-color · xai → xai · aionlabs → aionlabs-color · bytedance → bytedance-color (also "ByteDance Seed" and
BytePlus — BytePlus is ByteDance's cloud brand and the set has no BytePlus mark, so the ByteDance mark stands in) ·
cohere → cohere-color · amazon → bedrock-color · perplexity → perplexity-color · xiaomi → xiaomimimo · poolside →
poolside-color · sakana → sakana-color · nous → nousresearch · upstage → upstage-color · ibm → ibm · inception → inception ·
microsoft → microsoft-color · morph → morph-color · stepfun → stepfun-color · arcee → arcee-color · baidu → baidu-color ·
venice → venice-color · fireworks → fireworks-color · liquid → liquid · kling → kling-color · alibaba → alibaba-color ·
vidu → vidu-color · black-forest-labs → bfl · lightricks → lightricks · pixverse → pixverse-color · luma → luma-color ·
meshy → meshy-color · suno → suno · ideogram → ideogram · tripo → tripo-color · krea → krea · sync → sync ·
elevenlabs → elevenlabs · zai → zai · inclusionai → ling-color · kwaipilot → kwaipilot-color · perceptron → perceptron ·
reka → reka · relace → relace · dots-studio → dotsstudio · wan (the Wan models, catalogView's isWanId) → wan.png. The app's own models (ascensus-lab) carry the app's mark,
`public/brand/mark.svg`. Any other developer gets a monogram (its initials in a thin ring) drawn by the script.
Providers (the corner disc): Atlas Cloud → atlascloud · OpenRouter → openrouter · RunPod → runpod.

## Video Studio's model picker (VP1, 2026-11-29)
`public/studio/marks/` serves byte-for-byte copies of ten of these files, renamed without `-color`, as the 24 px family
marks of Video Studio's picker (`src/lib/models/videoPicker.ts` `RULES`): alibaba · bfl · google · kling · lightricks ·
minimax · nvidia · pixverse · tencent · vidu (+ the door's `seedance.svg` and `wan.png`). Same licence, same use.

## Image Studio's model picker (IP1, 2026-11-29)
Five more byte-for-byte copies in `public/studio/marks/`, renamed without `-color`, as the family marks of the image picker
(`src/lib/models/imagePicker.ts` `RULES`): openai · xai (one-colour, inverted in dark) · qwen · microsoft · luma. Same
licence, same use.
