import { useEffect, useRef, useState } from "react";
import { notify, usePendingNotice } from "../Notices";
import { download } from "../storage";
import { makeBackup } from "./backup";
import { imageIDs, type Deck } from "./deck";
import { loadImage } from "./images";

export function useBackup(deck: Deck, inCollection: boolean) {
  const operation = useRef<AbortController | null>(null);
  const [progress, change] = useState("");
  useEffect(() => () => operation.current?.abort(), []);
  function cancel() {
    operation.current?.abort();
    operation.current = null;
    change("");
  }
  usePendingNotice(
    !!progress && !inCollection,
    "Собираем ZIP",
    "Отменить",
    cancel,
  );

  async function exportDeck() {
    if (operation.current) return;
    const job = new AbortController();
    operation.current = job;
    const { signal } = job;
    try {
      // Snapshot exactly the slide content visible at click time. A profile
      // switch unmounts the editor and cancels any in-flight private download.
      const total = imageIDs(deck).length;
      let current = 0;
      const { name, file } = await makeBackup(deck, async (id) => {
        signal.throwIfAborted();
        change("Упаковка " + ++current + " из " + total);
        return loadImage(id, {}, signal);
      });
      if (!signal.aborted) download(name, file, file.type);
    } catch (e) {
      if (!signal.aborted)
        notify("Не удалось собрать копию. " + (e as Error).message, "error");
    } finally {
      if (!signal.aborted) {
        operation.current = null;
        change("");
      }
    }
  }
  return { exportDeck, cancel, progress };
}
