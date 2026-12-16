import { MediaScope } from "./SlideImage";
import { useContext } from "react";
import { AccountContext } from "../HostTools";
import { hostConfig } from "../host";
import { courseHref, fromCourse, testExit } from "./courses";
import { validId, readDeck, hasQuestion, type Version } from "./deck";
import { usePublic } from "./publicData";
import { Show, roomKey, type LaunchPoll, savedRoom } from "./Show";
import { TestSession } from "./TestSession";
import { slidesAPI } from "./storage";

export function PublishedDeck({ id }: { id: string }) {
  const { canPresent } = useContext(AccountContext);
  const { data: v, error } = usePublic<Version>(
    validId.test(id) ? (canPresent ? "present/" : "public/") + id : undefined,
  );
  const from = fromCourse();
  const back = from
    ? { href: courseHref(from), label: "К курсу" }
    : { href: "#course", label: "К курсам" };
  if (!v || v.id !== id)
    return (
      <div className="studio-loading">
        <p role="status">
          {error ||
            (!validId.test(id) ? "Лекция не найдена" : "Открываем материал…")}
        </p>
        <a href={back.href}>{back.label}</a>
      </div>
    );
  if (v.deck.kind === "test")
    return (
      <TestSession
        key={id}
        path={"public/" + id}
        title={v.title}
        count={v.questions}
        feedback={v.deck.feedback}
        back={testExit(hostConfig().menuTests === true)}
      />
    );
  if (!v.deck.slides.length)
    return (
      <div className="studio-loading">
        <h1>{v.title}</h1>
        <p>Задания открываются на занятии по QR-коду.</p>
        <a href={back.href}>{back.label}</a>
      </div>
    );
  let deck;
  try {
    deck = readDeck(v.deck);
  } catch {
    return (
      <div className="studio-loading">
        <p>Не удалось открыть лекцию.</p>
        <a href={back.href}>{back.label}</a>
      </div>
    );
  }
  const launch: LaunchPoll = async (options) => {
    const result = await slidesAPI<{ code: string; teacherToken: string }>(
      "present/" + id + "/rooms",
      { ...options, revision: v.revision },
    );
    return { ...result, storageKey: roomKey(v) };
  };
  const requested = new URLSearchParams(location.hash.split("?")[1]).get(
    "slide",
  );
  const initial = Math.max(
    0,
    deck.slides.findIndex((s) => s.id === requested),
  );
  const pages = deck.slides;
  return (
    <MediaScope.Provider value={{ deck: id }}>
      <Show
        deck={deck}
        initial={initial}
        source={v}
        launch={canPresent ? launch : undefined}
        initialPoll={
          canPresent &&
          requested &&
          savedRoom(v) &&
          hasQuestion(pages[initial])
            ? "resume"
            : null
        }
        exitLabel={back.label}
        close={() => {
          location.hash = back.href;
        }}
        onPosition={(index) => {
          const query = new URLSearchParams(location.hash.split("?")[1]);
          query.set("slide", pages[index].id);
          history.replaceState(history.state, "", "#deck/" + id + "?" + query);
        }}
      />{" "}
    </MediaScope.Provider>
  );
}
