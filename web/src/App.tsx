import "katex/dist/katex.min.css";
import { useEffect, useState } from "react";
import { Platform } from "./platform/Platform";
import { migrateHash } from "./platform/teaching";
import "./library.css";
import "./atomic/atomic.css";
import "./polarization/polarization.css";
import "./legacy-mobile.css";
import "./platform/revision.css";
import "./platform/review-v4.css";
import "./platform/slides/player.css";
import "./platform/slides/catalog.css";
import "./platform/course-ui.css";
import "./platform/room.css";
import "./platform/controls.css";
export function App() {
  const read = () => migrateHash(window.location.hash.slice(1));
  const [hash, setHash] = useState(read);
  useEffect(() => {
    const change = () => {
      const next = read();
      if (next !== window.location.hash.slice(1))
        history.replaceState(null, "", "#" + next);
      setHash(next);
    };
    change();
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  return <Platform hash={hash} />;
}
