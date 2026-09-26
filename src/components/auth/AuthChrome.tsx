"use client";

// Shared chrome for the auth pages (Stone, REDESIGN_2026-09 §3): the grayscale render wall
// (≈62 % of the width) and the 44 px lens mark. Outside the app shell — no dock, no money.

export function AuthWall() {
  return (
    <div className="rs-auth-art" aria-hidden>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/auth-wall.webp" alt="" />
    </div>
  );
}

/** The lens mark: four rounded corner brackets with "RS" inside (the dock's logo, 44 px). */
export function AuthMark() {
  return (
    <span className="rs-auth-mk" aria-hidden>
      <svg width="44" height="44" viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 9V6a4 4 0 0 1 4-4h3 M19 2h3a4 4 0 0 1 4 4v3 M26 19v3a4 4 0 0 1-4 4h-3 M9 26H6a4 4 0 0 1-4-4v-3" />
      </svg>
      <span>RS</span>
    </span>
  );
}
