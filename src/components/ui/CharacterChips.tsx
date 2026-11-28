// CC1 (2026-11-28, Bartolic: "the character shouldn't be like a drop … everything should be listed and you select
// it"): every character as a chip (her avatar + her name), the chosen one ringed with a tick — one tap picks her. The
// one listed character picker: the Studio, Blueprints' Reel step, the Studio's Add › Characters tab and Carousel. Its
// look is `.bp-chars` / `.bp-char` (blueprints.css — the page loads it). `characters` null = still loading (skeletons).

import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { Icon } from "@/components/blueprints/bits";

export function CharacterChips({ characters, selected, onPick, tick = true, label = "Character" }: {
  characters: CharacterWithAssets[] | null;
  selected: string | null;
  onPick: (id: string) => void;
  /** the chosen one carries a tick (a choice); off where the chips only show whose pictures are below */
  tick?: boolean;
  label?: string;
}) {
  if (characters === null) {
    return (
      <div className="bp-chars" aria-busy>
        {[0, 1, 2].map((i) => (
          <span key={i} className="bp-char skel">
            <span className="rs-skel" />
          </span>
        ))}
      </div>
    );
  }
  return (
    <div className="bp-chars" role="group" aria-label={label}>
      {characters.map((c) => {
        const av = characterAvatar(c);
        const on = selected === c.id;
        return (
          <button key={c.id} type="button" className={`bp-char${on ? " on" : ""}`} onClick={() => onPick(c.id)} aria-pressed={on} data-character={c.id}>
            <span className="av">{av ? <img src={thumbUrl(av, 64)} onError={thumbFallback} alt="" /> : null}</span>
            <span className="nm">{c.name}</span>
            {on && tick ? <span className="ck">{Icon.check(11)}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
