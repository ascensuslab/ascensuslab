"use client";

import { useEffect, useState } from "react";
import { dayStartOf } from "@/lib/filters/dateWindow";
import { onTabReturn } from "@/components/trending/useFocusRefresh";

/** The viewer's day (its local midnight, ms) for a date filter: moves on at midnight, and on a return to the tab (a
 *  laptop that slept through it). The same number all day, so a filtered list is not worked out again for nothing. */
export function useDayStart(): number {
  const [day, setDay] = useState(() => dayStartOf(Date.now()));
  useEffect(() => {
    const look = () => setDay(dayStartOf(Date.now()));
    const t = setTimeout(look, Math.max(1000, dayStartOf(day, -1) - Date.now() + 500));
    const off = onTabReturn(look);
    return () => {
      clearTimeout(t);
      off();
    };
  }, [day]);
  return day;
}
