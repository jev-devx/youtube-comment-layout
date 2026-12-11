import { settings, runtimeState } from "../../shared/state.js";
import { createChatController } from "../dom/chat.js";
import { cleanupLayoutRoot, ensureLayoutRoot } from "../dom/layoutRoot.js";
import { createPanelDock } from "../dom/originals.js";
import { createSideUi, getPanel } from "../dom/sideRoot.js";
import { CHAPTER_PANEL, classifyWatch, getWatchElements, getWatchRoot, getWatchRoute, readPlayerKind } from "../dom/watchPage.js";
import { createWordMute } from "./wordMute.js";

const PAGE_EVENTS = ["yt-navigate-finish", "yt-page-data-updated", "popstate", "pageshow"];
const PANELS = ["comments", "related", "playlist", "chapters"];

export function createOrchestrator() {
  const dock = createPanelDock();
  const chat = createChatController();
  const mute = createWordMute({ getRoot: () => root, getChatFrame: chat.frame });
  let root;
  let sideUi;
  let side;
  let comments;
  let chapters;
  let beforeChapters;
  let mediaKey;
  let navSeq = 0;
  let activePanel;
  let selectedByUser = false;
  let narrow;
  let timer;
  let raf;
  let scrollRaf;
  let lastRuntime;
  const chapterObserver = new MutationObserver((records) => {
    if (records.some(({ target }) => target.matches(CHAPTER_PANEL))) schedule();
  });

  function publishRuntime() {
    const payload = {
      pageType: "youtube",
      suspended: runtimeState.suspended,
      suspendReason: runtimeState.suspendReason,
      navSeq,
      lastUrl: location.href,
    };
    const signature = JSON.stringify(payload);
    if (signature === lastRuntime) return;
    lastRuntime = signature;
    chrome.runtime.sendMessage({ type: "YCL_SET_RUNTIME", payload })
      .catch(() => { if (lastRuntime === signature) lastRuntime = null; });
  }

  function report(reason) {
    runtimeState.suspended = Boolean(reason);
    runtimeState.suspendReason = reason;
    publishRuntime();
  }

  function clearLayout() {
    if (!sideUi) return;
    chapterObserver.disconnect();
    mute.stop();
    chat.reset();
    dock.restoreAll();
    cleanupLayoutRoot(side);
    side = null;
    sideUi = null;
    comments = null;
    chapters = null;
    beforeChapters = null;
    root = null;
    const { dataset } = document.documentElement;
    delete dataset.yclLeft;
    delete dataset.yclAmbientOff;
  }

  function suspension(route, watchRoot) {
    if (!route) return "non-watch";
    const width = window.visualViewport?.width ?? window.innerWidth;
    narrow = width < (narrow == null ? 1260 : narrow ? 1280 : 1240);
    if (narrow) return "narrow";
    if (watchRoot?.matches("[theater], [theater-requested], [is-theater-mode], [fullscreen], .theater, .theater-mode") ||
      document.fullscreenElement) return "theater";
    return null;
  }

  function sync() {
    if (!settings.enabled) return;
    const route = getWatchRoute();
    const watchRoot = route && getWatchRoot(route.videoId);
    const videoId = route?.videoId ?? watchRoot?.getAttribute("video-id");
    const key = route && JSON.stringify([videoId, route.playlistId]);
    if (mediaKey !== key) {
      clearLayout();
      mediaKey = key;
      activePanel = null;
      selectedByUser = false;
      navSeq++;
    }

    const reason = suspension(route, watchRoot);
    report(reason);
    const secondary = watchRoot?.querySelector("#columns > #secondary, #secondary");
    if (reason || !secondary) {
      clearLayout();
      return;
    }
    if (root !== watchRoot || !getPanel("comments")) clearLayout();

    const elements = getWatchElements(watchRoot, route.playlistId);
    const kind = classifyWatch(watchRoot, elements.chat, readPlayerKind(videoId));
    const available = new Set(PANELS.filter((name) => elements[name]));
    if (elements.chat) {
      available.add("chat");
      if (kind === "live") available.delete("comments");
    }
    if (!available.size) {
      clearLayout();
      return;
    }

    if (!sideUi) {
      root = watchRoot;
      side = ensureLayoutRoot(secondary);
      chapterObserver.observe(watchRoot, {
        subtree: true,
        attributeFilter: ["visibility", "hidden"],
      });
      sideUi = createSideUi(side, (name) => {
        if (name === "chapters" && activePanel !== "chapters") {
          beforeChapters = { activePanel, selectedByUser };
        }
        activePanel = name;
        selectedByUser = true;
        sync();
      });
      document.documentElement.dataset.yclAmbientOff = "1";
    } else {
      ensureLayoutRoot(secondary);
    }

    for (const name of PANELS) {
      if (elements[name]) dock.move(name, elements[name], getPanel(name));
      else dock.restore(name);
    }

    if (elements.chapters !== chapters) {
      if (elements.chapters) {
        if (activePanel !== "chapters") beforeChapters = { activePanel, selectedByUser };
        activePanel = "chapters";
        selectedByUser = true;
      } else if (activePanel === "chapters" && beforeChapters) {
        ({ activePanel, selectedByUser } = beforeChapters);
      }
      chapters = elements.chapters;
      if (!chapters) beforeChapters = null;
    }

    const auto = settings.chatAutoMode === "recommended";
    if (!available.has(activePanel)) selectedByUser = false;
    if (!selectedByUser) {
      activePanel = auto && available.has("chat") && kind !== "normal"
        ? "chat"
        : [...PANELS, "chat"].find((name) => available.has(name));
    }
    sideUi.sync(available, activePanel);
    syncMoveLeft();
    chat.sync(elements.chat, activePanel === "chat", auto);
    if (comments !== elements.comments) {
      comments = elements.comments;
      mute.syncComments();
    }
    if (elements.chat) mute.startChat();
  }

  function schedule() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      sync();
    });
  }

  function onScroll() {
    if (scrollRaf || activePanel !== "chat") return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      chat.position();
    });
  }

  function syncMoveLeft() {
    if (!sideUi) return;
    const { dataset } = document.documentElement;
    const left = settings.moveLeft ? "1" : "0";
    if (dataset.yclLeft !== left) dataset.yclLeft = left;
  }

  return {
    apply() {
      if (!timer) {
        for (const event of PAGE_EVENTS) window.addEventListener(event, schedule, true);
        window.addEventListener("resize", schedule);
        window.addEventListener("scroll", onScroll, true);
        window.visualViewport?.addEventListener("resize", schedule);
        document.addEventListener("fullscreenchange", schedule);
        timer = setInterval(schedule, 500);
      }
      sync();
    },
    restore() {
      clearInterval(timer);
      timer = null;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(scrollRaf);
      raf = scrollRaf = 0;
      for (const event of PAGE_EVENTS) window.removeEventListener(event, schedule, true);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", onScroll, true);
      window.visualViewport?.removeEventListener("resize", schedule);
      document.removeEventListener("fullscreenchange", schedule);
      clearLayout();
      mediaKey = null;
      narrow = null;
      report(getWatchRoute() ? "disabled" : "non-watch");
    },
    syncMoveLeft,
    syncChatAutoMode: sync,
    syncWordMute: () => { if (sideUi) mute.syncSettings(); },
  };
}
