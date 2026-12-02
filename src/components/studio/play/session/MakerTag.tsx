// SS1e: who made a try, on its tile in Your tries (team mode; null = nothing shown)
export function MakerTag({ name }: { name: string | null }) {
  return name ? (
    <span className="st-maker" title={`Made by ${name}`}>
      {name}
    </span>
  ) : null;
}
