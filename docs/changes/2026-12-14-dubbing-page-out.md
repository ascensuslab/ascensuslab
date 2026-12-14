# DB4 · The Dubbing page is gone (2026-12-14)

**Ask (Adam):** remove the Dubbing page and its row in the account menu. It was his own addition (DB1 → DB3); the Video
Studio's Dubbing + Lip-sync engine replaces it.

**Gone.** The account menu's Dubbing row, the page `/dubbing`, its three routes (`/api/voice/dubbing`, `/[id]`,
`/[id]/file`) and the code only they used: the page's ElevenLabs client, its video work (the From / To cut, the dubbed
track laid on the video), its history. `/dubbing` now sends on to the Video Studio (`next.config.ts`, as for the other
removed pages).

**Unchanged.** Dubbing + Lip-sync, its price, its languages, the ElevenLabs credits line and its error words. They use what
stays in `lib/dubbing/`: `languages.ts`, `price.ts`, `credits.ts`, `subscription.ts` (untouched), `model.ts` (the error
words only) and `eleven.ts` (the two readers `dubV2.ts` imports only). The RealVoice gate and `AccountInfo.rv` stay:
RealVoice, the engine and the credits line read them.

**Nothing stored was deleted.** Past dubs stay in the voice store (`generations/<owner>/dubbing/`: `index.json` and the
files), the uploads and their cuts too, and the projects stay at ElevenLabs. No screen lists them any more. A dub still
working when this ships finishes at ElevenLabs but is not copied to our storage.

**Files:** `shell/{AccountMenu,Strip,AppShell}.tsx`, `lib/dubbing/{model,eleven}.ts`, `next.config.ts`; removed
`app/(app)/dubbing/`, `components/dubbing/`, `app/api/voice/dubbing/`, `lib/dubbing/{server,media,view}.ts`.

**Gates:** tsc, eslint, `dubbing:golden` (languages, price, error words, the page gone), `op8:golden` (the redirect), the
voice, Studio, shell and account menu goldens. Nothing real was generated.
**Migration?** No. The worker does not change.
