"use client";

// ED3 (2026-12-21, Bartolic: "must show an icon too of that body part"; then "it should just show one body part … make it
// sexy, find nice looking icons, best case vector stuff … a github repo with all the svg stuff"): each Body slider (the
// photo's and the video's) wears ONE body part, a line icon from open-source vector sets (picked through Iconify's index of
// them), not a drawn figure. Where each comes from, its author and licence: ./BODY_ICONS_NOTICE.md. Colour = currentColor
// (lightbox.css .v2-bp: muted, the accent once the slider is moved). No state.

import type { ReactNode } from "react";
import type { BodyValues } from "./v2/types";

/** the photo's keys, and the video's two that differ: its `hips` is the photo's `buttHips`; `belly` is the video's alone */
export type BodyPart = keyof BodyValues | "hips" | "belly";

/** each part's icon: its square box (the set's grid) and its shapes, as the set drew them */
const ICONS: Readonly<Record<Exclude<BodyPart, "hips">, { box: number; el: ReactNode }>> = {
  // uix:hair-long
  head: {
    box: 24,
    el: (
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5">
        <path d="M15.5 21.5V18h1.75c1 0 1.75-.75 1.75-1.75v-2h.5c.5 0 1-.5.75-1l-1.25-3C19 6.5 16 3 11.5 3c-5 0-8 3.5-8 8.5v10" />
        <path d="M10 21.5V17c-1.5-1.5-2-3.5-2-5.5c0-2.5 2-4.5 5-5" />
      </g>
    ),
  },
  // uix:neck
  neck: {
    box: 24,
    el: (
      <path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M2.5 21.5V16c0-2 1.25-3.25 3.25-3.75l1.75-.5c1.5-.5 2-1.5 2-3V4m5 0v4.75c0 1.5.5 2.5 2 3l1.75.5c2 .5 3.25 1.75 3.25 3.75v5.5M9.5 4a2.5 1.25 0 1 0 5 0a2.5 1.25 0 1 0-5 0M7 15l3.5 1m6.5-1l-3.5 1" />
    ),
  },
  // hugeicons:back-muscle-body
  shoulders: {
    box: 24,
    el: (
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5">
        <path d="M15.5 10A1.5 1.5 0 0 1 14 8.5M8.5 10A1.5 1.5 0 0 0 10 8.5M14 2v.643c0 .587 0 .88.065 1.13a2 2 0 0 0 1.16 1.336c.237.1.527.141 1.108.224c1.162.166 1.743.25 2.218.45a4 4 0 0 1 2.318 2.672C21 8.954 21 9.54 21 10.714V22M10 2v.643c0 .587 0 .88-.065 1.13a2 2 0 0 1-1.16 1.336c-.237.1-.527.141-1.108.224c-1.162.166-1.743.25-2.218.45A4 4 0 0 0 3.13 8.454C3 8.954 3 9.54 3 10.714V22m9-9v9" />
        <path d="M18 11.5s-.545 2.864-.497 5.727C17.535 19.127 18 22 18 22M6 11.5s.545 2.864.497 5.727C6.465 19.127 6 22 6 22" />
      </g>
    ),
  },
  // uix:breast
  breasts: {
    box: 24,
    el: (
      <path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M3.5 10c0 5 2 8 4.5 8c2.25 0 3.5-2.25 3.5-4.5m9-3.5c0 5-2 8-4.5 8c-2.25 0-3.5-2.25-3.5-4.5m-8-8h15" />
    ),
  },
  // iconoir:waist
  waist: {
    box: 24,
    el: (
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5">
        <path d="M18.4 4s-1.6 3.75-1.6 6.857c0 .995.34 1.827.8 2.656c.528.954 1.214 1.903 1.717 3.09A8.5 8.5 0 0 1 20 20M5.6 4s1.6 3.75 1.6 6.857c0 .995-.34 1.827-.8 2.656c-.528.954-1.214 1.903-1.717 3.09A8.5 8.5 0 0 0 4 20m2.4-6.487h11.2" />
        <path d="M4.683 16.604S10.4 17.714 12 20c1.6-2.286 7.317-3.396 7.317-3.396" />
      </g>
    ),
  },
  // uix:abdomen
  belly: {
    box: 24,
    el: (
      <path fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M6.5 2.5c0 4-1.5 6.5-1.5 10s1 6.25 2.5 9m10-19c0 4 1.5 6.5 1.5 10s-1 6.25-2.5 9m-4.5-11h.01M8.5 16l2.75 5m4.25-5l-2.75 5" />
    ),
  },
  // icon-park-outline:panties
  buttHips: {
    box: 48,
    el: (
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth="4">
        <path strokeLinejoin="round" d="M44 15c-3-3-5-9-5-9s-5 3.5-15 3.5S9 6 9 6s-1 5-5 9c0 12 17 27 17 27h6s17-15 17-27" />
        <path d="M44 15s-9 1-13 8s-4 19-4 19M4 15s9 1 13 8s4 19 4 19" />
      </g>
    ),
  },
  // healthicons:arm-outline-24px
  arms: {
    box: 24,
    el: (
      <path fill="currentColor" d="M19.995 3.339a2.006 2.006 0 0 0-2.815.601l-.553.878a3.3 3.3 0 0 0-.345-.407a1.575 1.575 0 0 0-2.454.28L11.8 7.948a2 2 0 0 0-.273.709l-.355 1.96c-.623.185-1.34.437-2.016.722c-.843.356-1.782.829-2.332 1.375l-2.079 1.983H3v2.017h1.744a2 2 0 0 0 1.386-.555l2.095-2l.01-.01c.243-.243.853-.594 1.7-.95a18 18 0 0 1 2.3-.786c.424-.11.736-.456.812-.877l.457-2.519l1.667-2.676c.081.243.09.509.018.763l-.474.752a1.01 1.01 0 0 0 .313 1.391c.47.298 1.09.157 1.387-.314l2.465-3.916l.11.073l-.827 4.977l-3.492 2.335a5 5 0 0 0-1.394 1.399l-1.013 1.524l-.066.095a15 15 0 0 1-.869 1.042c-.436.474-.907.913-1.304 1.15c-.483.288-1.331.554-2.215.762c-.851.2-1.616.32-1.857.356l-.114.013a279 279 0 0 1-2.396.211l-.411.028l-.032.001V21c.207 0 .889-.057 1.494-.11a276 276 0 0 0 1.53-.139q.108-.01.223-.026c.268-.04 1.094-.17 2.022-.387c.894-.21 2.011-.531 2.784-.992c.656-.392 1.287-1.009 1.755-1.518a17 17 0 0 0 .994-1.192q.075-.101.135-.192l1.013-1.524a3 3 0 0 1 .836-.84l3.492-2.335a2.02 2.02 0 0 0 .868-1.346l.827-4.977a2.02 2.02 0 0 0-.868-2.01z" />
    ),
  },
  // hugeicons:body-part-leg
  thighs: {
    box: 24,
    el: (
      <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5">
        <path d="M5.002 2c2.691.314 8.897 1.896 11.64 5.746c.337.47.69.804 1.27.95c.724.18 1.324.666 1.542 1.4c.232.798.66 1.64.524 2.494c-.052.327-.212.628-.532 1.23L15.099 22" />
        <path d="M4.002 12c1 1.726 4.164 2.596 8 1.726a10.1 10.1 0 0 0-2.685 2.225c-.559.646-.797 1.544-.836 2.452c-.052 1.212-.232 2.53-.854 3.597M5.002 7s1.959.29 3.5 1.5c1 .786 2.916 1.31 3.5 1.5" />
      </g>
    ),
  },
  // healthicons:leg-outline-24px
  legs: {
    box: 24,
    el: (
      <path fill="currentColor" fillRule="evenodd" d="m12.473 2.243l-2.003 8.013c-.11.415-.138.65-.136.824c.002.15.028.303.101.549l2.46 4.924a1 1 0 0 1-.333 1.274L9.808 19.7H7.733q.05.16.105.293l.003.007h2.153s.026-.002.088-.012q.106-.015.276-.053c.144-.03.296-.066.465-.105l.343-.078c.545-.124 1.329-.294 1.91-.249c.43.033.903.19 1.223.296a19 19 0 0 0 .52.163c.105.028.159.035.176.037H15a.4.4 0 0 0 .11-.042l-.005-.01a4.3 4.3 0 0 0-.65-.945l-.153-.173a7 7 0 0 1-.632-.774a1 1 0 0 1-.168-.555c0-.862.11-1.582.195-2.147q.045-.285.074-.516c.073-.611.075-1.168-.215-2.012c-.114-.33-.33-.77-.54-1.159a17 17 0 0 0-.341-.601l-.021-.035l-.005-.008v-.001a1 1 0 0 1 .043-1.108l.899-1.232c2.244-3.072 3.41-4.668 3.934-6.909l1.948.456c-.623 2.661-2.055 4.615-4.243 7.6l-.537.736l.082.15c.22.406.502.966.673 1.461c.408 1.187.41 2.057.309 2.9c-.03.251-.065.48-.1.702c-.066.44-.13.861-.15 1.397c.058.067.122.138.198.223q.109.12.258.29c.295.338.63.763.93 1.366c.202.403.29.835.218 1.268c-.072.43-.286.767-.53 1.011c-.45.45-1.085.668-1.582.668c-.256 0-.505-.055-.693-.105c-.196-.052-.401-.12-.575-.177h-.002c-.403-.134-.647-.209-.807-.22c-.22-.018-.687.062-1.316.204l-.306.07c-.184.043-.367.086-.525.12c-.225.047-.528.108-.776.108H7.5c-.521 0-.88-.293-1.076-.516A2.6 2.6 0 0 1 6 20.777c-.19-.446-.313-.962-.385-1.322c-.191-.957.566-1.755 1.454-1.755h2.124l1.523-1.035l-2.143-4.29l-.024-.078c-.116-.374-.207-.748-.214-1.187c-.006-.429.068-.86.2-1.359l1.999-7.993z" clipRule="evenodd" />
    ),
  },
};

export function BodyPartIcon({ part }: { part: BodyPart }) {
  const icon = ICONS[part === "hips" ? "buttHips" : part];
  return (
    <svg className="v2-bp" viewBox={`0 0 ${icon.box} ${icon.box}`} aria-hidden>
      {icon.el}
    </svg>
  );
}
