// An input token as a chip (Stone .st-tok): "@Video1", "@Image3". `lit` = the input the
// user is hovering in the stack (--select / --on-primary); `media` = the scrim variant that
// sits on a picture (props, reference slots).

export default function TokenChip({ token, lit, media, className }: {
  token: string;
  lit?: boolean;
  media?: boolean;
  className?: string;
}) {
  const cls = ["st-tok", lit && "lit", media && "media", className].filter(Boolean).join(" ");
  return <span className={cls}>{token}</span>;
}
