import { useEffect, useState } from "react";
import { slidesAPI } from "./storage";
export function usePublic<T>(route?: string) {
  const [state, set] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let live = true;
    set({});
    if (!route) return;
    slidesAPI<T>(route)
      .then((data) => {
        if (live) set({ data });
      })
      .catch((e) => {
        if (live) set({ error: e.message });
      });
    return () => {
      live = false;
    };
  }, [route]);
  return state;
}
