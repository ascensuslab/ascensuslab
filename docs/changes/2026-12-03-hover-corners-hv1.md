# HV1 · Saved reels play on hover; grid tiles square (2026-12-03)

Bartolic: "the videos in saved dont play on hover"; tiles in Saved / Trending rounded when not hovered.

- The Studio's Saved tab (SourcePane `Tile`) drew reels with `hoverPlay={false}`: they never played. The tile now plays
  its clip while hovered (the tile's own hover, so the use badge / + over it never stop it; not while lifted, not on
  the phone). The Saved page (Media · Saved) already played on hover — checked live.
- Grid tiles (`.tr-tile` Trending + Saved, `.fd-tile` All generations + Saved's outputs) are square: the 2 px radius
  rounded the still while a playing video drew square corners. `docs/DESIGN.md` corner row says so.
