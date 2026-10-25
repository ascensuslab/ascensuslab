import { NextRequest, NextResponse } from "next/server";
import { failed, requireActiveUser } from "@/lib/apiRoute";
import { forUseName, forUseOptions } from "@/lib/charactersUses";

// What a character picture can be for (Hairline U5 — README §6 "References"; D8): the reference tiles' tags and menu.
//   GET ?tags=a,b → { uses: {tag, name}[], names: { [tag]: name | null } }
//   uses = the menu (kinds, GPU workers, the curated video / image families); names = the words each asked tag shows
//   as (null = 'any': every model). Catalog reads only; nothing is called or spent.

const MAX_TAGS = 60;

export async function GET(req: NextRequest) {
  const { user, refusal } = await requireActiveUser();
  if (!user) return refusal;
  try {
    const tags = (req.nextUrl.searchParams.get("tags") ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, MAX_TAGS);
    const names: Record<string, string | null> = {};
    for (const t of tags) names[t] = forUseName(t);
    return NextResponse.json({ uses: forUseOptions(), names });
  } catch (e) {
    return failed(e);
  }
}
