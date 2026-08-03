"use client";

// Shared chrome for the auth pages: the render wall (founder-picked banner)
// and the 34px crop-mark. Outside the app shell — no rail, no credits.

export function AuthWall() {
  return (
    <div className="rs-auth-art">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/auth-wall.png" alt="" />
    </div>
  );
}

export function AuthMark() {
  return (
    <span className="rs-auth-mk">
      <i />
      <i />
      <i />
      <i />
      <span>RS</span>
    </span>
  );
}
