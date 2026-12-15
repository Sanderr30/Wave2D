import { useContext, useEffect, useRef, useState } from "react";
import { AccountContext } from "../HostTools";
import { uniqueId } from "../id";
import {
  newDraft,
  asDraft,
  problem,
  type Draft,
  type Deck,
  type Version,
  type SaveMode,
  type Meta,
} from "./deck";
import {
  latestDraft,
  localList,
  persist,
  slidesAPI,
  saveDeck,
  SlideError,
  acknowledged,
  recover,
  rememberSlide,
  slidePosition,
  holdUnsaved,
} from "./storage";

type Snapshot = { deck: Deck; index: number };
type State = { draft: Draft; index: number; storageError: boolean };

export function useDraft(example: Deck) {
  const [state, setState] = useState<State>(() => {
    const draft = latestDraft() ?? { ...newDraft(example), dirty: false };
    return { draft, index: slidePosition(draft), storageError: false };
  });
  const current = useRef(state);
  const { serverEnabled } = useContext(AccountContext);
  const [issue, setIssue] = useState("");
  const [validation, warn] = useState("");
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const lock = useRef<Promise<void> | null>(null);
  const reads = useRef(0);
  const cancelRead = () => {
    reads.current++;
  };
  const history = useRef<{
    past: Snapshot[];
    future: Snapshot[];
    last: string;
    time: number;
  }>({ past: [], future: [], last: "", time: 0 });
  function apply(draft: Draft, index: number) {
    let storageError = false;
    try {
      draft = persist(draft, current.current.draft);
      holdUnsaved(undefined);
    } catch {
      storageError = true;
      holdUnsaved(draft);
    }
    const next = {
      draft,
      storageError,
      index: Math.max(0, Math.min(index, draft.deck.slides.length - 1)),
    };
    rememberSlide(draft, next.index);
    current.current = next;
    setState(next);
  }
  function select(index: number) {
    const next = { ...current.current, index };
    rememberSlide(next.draft, index);
    current.current = next;
    setState(next);
    history.current.last = "";
  }
  function prepareProjection() {
    // The starter deck has no local copy until the first edit. Keep its
    // generated IDs and current slide if the first action is a presentation
    // or a QR poll. Leave dirty=false so this never triggers a server save.
    const { draft, index } = current.current;
    if (!draft.revision && !draft.dirty) apply(draft, index);
  }
  function edit(deck: Deck, index: number) {
    warn("");
    if (!conflict) setIssue("");
    apply(
      {
        ...current.current.draft,
        deck,
        dirty: true,
        updated: Date.now(),
        mutation: uniqueId(),
      },
      index,
    );
  }
  function change(deck: Deck, index = current.current.index, group = "") {
    const h = history.current,
      before = current.current;
    if (!group || h.last !== group || Date.now() - h.time > 900) {
      h.past.push({ deck: before.draft.deck, index: before.index });
      if (h.past.length > 80) h.past.shift();
    }
    h.future = [];
    h.last = group;
    h.time = Date.now();
    edit(deck, index);
  }
  function undo(back = true) {
    const h = history.current,
      prev = current.current;
    const snapshot = (back ? h.past : h.future).pop();
    if (!snapshot) return;
    (back ? h.future : h.past).push({
      deck: prev.draft.deck,
      index: prev.index,
    });
    h.last = "";
    edit(snapshot.deck, snapshot.index);
  }
  function open(draft: Draft) {
    if (lock.current) {
      warn(
        "Идёт сохранение. Попробуйте открыть материал через несколько секунд.",
      );
      return false;
    }
    if (
      current.current.storageError &&
      current.current.draft.dirty &&
      !confirm("Текущая лекция не сохранена. Открыть другую?")
    )
      return false;
    cancelRead();
    history.current = { past: [], future: [], last: "", time: 0 };
    setConflict(false);
    setIssue("");
    warn("");
    apply(draft, slidePosition(draft));
    return true;
  }
  function accept(sent: Draft, version: Version) {
    const live = current.current;
    apply(acknowledged(live.draft, sent, version), live.index);
    return current.current.draft;
  }
  async function push(mode: SaveMode = "draft"): Promise<Draft | undefined> {
    if (lock.current || conflict) return;
    let snapshot = current.current.draft;
    if (
      (mode === "auto" || (mode === "draft" && !snapshot.auto)) &&
      snapshot.revision &&
      !snapshot.dirty &&
      !snapshot.pending
    ) {
      setIssue("");
      return snapshot;
    }
    if (mode === "publish") {
      const bad = problem(snapshot.deck);
      if (bad) {
        select(bad.index);
        warn(bad.message);
        return;
      }
    }
    let release!: () => void;
    lock.current = new Promise<void>((done) => {
      release = done;
    });
    setSaving(true);
    setIssue("");
    try {
      if (snapshot.pending) {
        const version = await recover(snapshot);
        if (version) {
          const result = accept(snapshot, version);
          if (
            !result.dirty &&
            (mode === "auto" ||
              (mode === "draft" && !result.auto) ||
              mode === snapshot.pending.mode)
          )
            return result;
          // Keep the content captured by this button click, even if typing continued.
          snapshot = acknowledged(snapshot, snapshot, version);
        } else if (
          !snapshot.dirty &&
          snapshot.revision &&
          (mode === "draft" || mode === "auto")
        ) {
          const live = current.current;
          apply({ ...live.draft, pending: undefined }, live.index);
          setIssue(
            "Изменение публикации не подтверждено. Проверьте раздел «Публикация».",
          );
          return;
        }
      }
      const retry =
        snapshot.pending?.mode === mode &&
        snapshot.pending.localMutation === snapshot.mutation;
      const mutation = retry
        ? snapshot.pending!.mutation
        : mode === "auto"
          ? snapshot.mutation
          : uniqueId();
      const pending = { mutation, mode, localMutation: snapshot.mutation };
      const live = current.current;
      apply({ ...live.draft, pending }, live.index);
      const request = {
        ...snapshot,
        localId: current.current.draft.localId,
        pending,
        mutation,
      };
      let version: Version;
      try {
        version = await saveDeck(request, mode);
      } catch (e) {
        if (!(e instanceof SlideError) || e.status !== 0) throw e;
        const receipt = await recover(request);
        if (!receipt) throw e;
        version = receipt;
      }
      return accept(request, version);
    } catch (e) {
      if (e instanceof SlideError) {
        if (e.status === 409) setConflict(true);
        if (e.status >= 400 && e.status < 500 && e.status !== 409) {
          const live = current.current;
          apply({ ...live.draft, pending: undefined }, live.index);
        }
      }
      setIssue((e as Error).message);
    } finally {
      lock.current = null;
      release();
      setSaving(false);
    }
  }
  useEffect(() => {
    if (
      !serverEnabled ||
      (!state.draft.dirty && !state.draft.pending) ||
      issue ||
      saving ||
      conflict
    )
      return;
    const timer = setTimeout(() => void push("auto"), 1800);
    return () => clearTimeout(timer);
  }, [state.draft, issue, serverEnabled, saving, conflict]);
  useEffect(() => {
    const reconnect = () => {
      const d = current.current.draft;
      if (!conflict && serverEnabled && (d.dirty || d.pending))
        void push("auto");
    };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [serverEnabled, conflict]);
  const { draft, index, storageError } = state;
  return {
    draft,
    index,
    storageError,
    pendingSave: () => lock.current,
    conflict,
    saving,
    issue,
    validation,
    setIssue,
    warn,
    change,
    select,
    prepareProjection,
    open,
    push,
    undo,
    cancelRead,
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    localCopy: () =>
      open(
        newDraft({
          ...draft.deck,
          title: ((draft.deck.title || "Лекция") + " · копия").slice(0, 160),
        }),
      ),
    async fetchVersion(
      meta: Pick<Meta, "id" | "damaged" | "revision">,
      rev?: number,
      courseId?: string,
    ) {
      const read = ++reads.current;
      const active = current.current.draft;
      const stale = () =>
        read !== reads.current ||
        active.mutation !== current.current.draft.mutation;
      if (meta.damaged) {
        const saved = await slidesAPI<Version>(
          "editor/" + meta.id + "/" + meta.revision,
        );
        if (stale()) return false;
        return open(
          newDraft({
            ...saved.deck,
            title: (saved.deck.title + " · восстановлено").slice(0, 160),
          }),
        );
      }
      const version = await slidesAPI<Version>(
        "editor/" + meta.id + (rev ? "/" + rev : ""),
      );
      if (stale()) return false;
      if (rev) {
        if (meta.id !== current.current.draft.id || lock.current || conflict)
          return false;
        if (
          current.current.draft.dirty ||
          current.current.draft.pending ||
          current.current.draft.auto
        ) {
          const saved = await push();
          if (!saved || saved.dirty || stale()) return false;
        }
        // A restore is an explicit choice, so keep it as a new checkpoint.
        // Leave the last publication intact until the author publishes again.
        change(version.deck, 0);
        return !!(await push("draft"));
      }
      const copy = localList().drafts.find(
        (d) =>
          d.id === version.id &&
          d.revision === version.revision &&
          !d.dirty &&
          !d.pending,
      );
      const next = {
        ...asDraft(version),
        courseId: courseId ?? version.courseId ?? copy?.courseId,
      };
      return open(
        copy
          ? { ...next, localId: copy.localId, mutation: copy.mutation }
          : next,
      );
    },
  };
}
