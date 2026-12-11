import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const origin = "https://www.youtube.com";
const relatedPanel = "#ycl-panel-related";
const tab = (name) => '#ycl-tabs button[aria-controls="ycl-panel-' + name + '"]';
const read = (relative) => readFile(new URL(relative, import.meta.url), "utf8");
const [content, css, bridge] = await Promise.all([
  read("../dist/content.js"), read("../dist/content.css"), read("../content/youtube-player.js"),
]);

let browser;
before(async () => {
  browser = await chromium.launch({
    channel: process.env.YCL_BROWSER || "chrome",
    headless: true,
  });
});
after(async () => { await browser?.close(); });

function chatPage(language, replay, delayed, selected) {
  const labels = language === "ja"
    ? (replay ? ["上位のチャットのリプレイ", "チャットのリプレイ"] : ["トップチャット", "チャット"])
    : (replay ? ["Top chat replay", "Live chat replay"] : ["Top chat", "Live chat"]);
  return `<!doctype html><div id="live-chat-view-selector-sub-menu">
    <yt-dropdown-menu><button id="label">${labels[selected]}</button>
    <tp-yt-paper-listbox id="menu" hidden></tp-yt-paper-listbox></yt-dropdown-menu>
    </div><output>${labels[selected]}</output><script>
    const output = document.querySelector('output');
    const menu = document.querySelector('#menu');
    const label = document.querySelector('#label');
    document.body.dataset.clicks = '0';
    function stamp() {
      const labels = ${JSON.stringify(labels)};
      menu.innerHTML = labels.map((text, index) =>
        '<a class="yt-simple-endpoint" href="?mode=' + index + '" aria-selected="' +
        (index === ${selected}) + '"><tp-yt-paper-item>' + text + '</tp-yt-paper-item></a>').join('');
      for (const item of menu.querySelectorAll('tp-yt-paper-item')) {
        item.addEventListener('click', (event) => {
          event.preventDefault();
          menu.querySelector('[aria-selected=true]').setAttribute('aria-selected', 'false');
          item.parentElement.setAttribute('aria-selected', 'true');
          output.textContent = item.textContent;
          document.body.dataset.clicks = String(Number(document.body.dataset.clicks) + 1);
        });
      }
    }
    label.addEventListener('click', () => { menu.hidden = false; stamp(); }, { once: true });
    if (!${delayed}) { stamp(); label.remove(); }
    </script>`;
}

async function withWatch(t, options = {}) {
  const { playlist, kind, delayed, selected = 0, autoMode = "recommended" } = options;
  const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  t.after(() => context.close());
  const page = await context.newPage();
  await page.addInitScript({ content: `if (window === top) {
    globalThis.chrome = {
      i18n: { getUILanguage: () => "ja" },
      runtime: { sendMessage: async () => ({}) },
      storage: {
        sync: { get: (defaults, callback) => callback({
          ...defaults, enabled: true, chatAutoMode: ${JSON.stringify(autoMode)},
        }) },
        onChanged: { addListener() {} },
      },
    };
    ${bridge}
    ${content}
  }` });
  const path = kind === "replay" ? "/live_chat_replay" : "/live_chat";
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === path && kind) {
      return route.fulfill({ contentType: "text/html; charset=utf-8",
        body: chatPage(kind === "live" ? "en" : "ja", kind === "replay", delayed, selected) });
    }
    if (url.pathname !== "/watch") return route.abort();
    const details = kind ? { videoId: "video", isLive: kind === "live", isLiveContent: true } : { videoId: "video" };
    return route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><style>
      ytd-watch-flexy { display: block; }
      #columns { display: flex; }
      #primary { width: 800px; }
      #secondary { width: 400px; }
      #related > .wide { width: 650px; height: 1600px; }
      #chips { position: fixed; top: 0; right: 0; visibility: visible; background: cyan; }
      ${css}
      </style><script>window.ytInitialPlayerResponse = { videoDetails: ${JSON.stringify(details)} };</script>
      <ytd-watch-flexy video-id="video"><div id="columns">
        <div id="primary"><ytd-comments id="comments">Comment</ytd-comments></div>
        <div id="secondary">
          <div id="related"><div id="chips"><button>すべて</button></div><div class="wide">Related</div></div>
          <ytd-playlist-panel-renderer id="playlist" playlist-id="PLtest">
            ${playlist ? "<ytd-playlist-panel-video-renderer>Entry</ytd-playlist-panel-video-renderer>" : ""}
          </ytd-playlist-panel-renderer>
          ${kind ? '<div id="chat-container"><ytd-live-chat-frame><iframe id="chatframe" src="' +
            path + '"></iframe></ytd-live-chat-frame></div>' : ""}
        </div>
      </div></ytd-watch-flexy>` });
  });
  await page.goto(origin + "/watch?v=video" + (options.list ? "&list=PLtest" : ""));
  await page.locator("#ycl-tabs").waitFor();
  return page;
}

test("playlist appears only when navigating with a playlist and entries are present", async (t) => {
  const page = await withWatch(t, { playlist: true });
  assert.equal(await page.locator(tab("playlist")).isVisible(), false);
  await page.evaluate(() => {
    history.pushState({}, "", "/watch?v=video&list=PLtest");
    window.dispatchEvent(new Event("yt-navigate-finish"));
  });
  await page.locator(tab("playlist")).waitFor();
  assert.equal(await page.locator("#ycl-panel-playlist #playlist").count(), 1);
  await page.evaluate(() => {
    history.pushState({}, "", "/watch?v=video");
    window.dispatchEvent(new Event("yt-navigate-finish"));
  });
  await page.locator(tab("playlist")).waitFor({ state: "hidden" });
  assert.equal(await page.locator("#secondary > #playlist").count(), 1);
});

test("an empty playlist placeholder stays hidden until videos arrive", async (t) => {
  const page = await withWatch(t, { list: true });
  assert.equal(await page.locator(tab("playlist")).isVisible(), false);
  await page.locator("#playlist").evaluate((playlist) =>
    playlist.append(document.createElement("yt-playlist-panel-video-renderer")));
  await page.locator(tab("playlist")).waitFor();
});

test("related scrolls vertically and its fixed filter is hidden in the same tab switch", async (t) => {
  const page = await withWatch(t);
  await page.locator(tab("related")).click();
  const panel = page.locator(relatedPanel);
  assert.equal(await page.locator("#chips").isVisible(), true);
  assert.equal(await panel.evaluate((element) => element.scrollWidth), await panel.evaluate((element) => element.clientWidth));
  await panel.hover({ position: { x: 20, y: 100 } });
  await page.mouse.wheel(200, 200);
  await page.waitForFunction(() => document.getElementById("ycl-panel-related").scrollTop > 0);
  assert.equal(await panel.evaluate((element) => element.scrollLeft), 0);
  assert.equal(await page.evaluate((comments) => {
    document.querySelector(comments).click();
    return document.querySelector("#chips").getClientRects().length;
  }, tab("comments")), 0);
  await page.locator(tab("related")).click();
  assert.equal(await page.locator("#chips").isVisible(), true);
});

for (const scenario of [
  { kind: "live", expected: "Live chat", clicks: "1" },
  { kind: "replay", delayed: true, expected: "チャットのリプレイ", clicks: "1" },
  { kind: "replay", selected: 1, expected: "チャットのリプレイ", clicks: "0" },
  { kind: "live", autoMode: "default", expected: "Top chat", clicks: "0" },
]) {
  test("chat: " + JSON.stringify(scenario), async (t) => {
    const page = await withWatch(t, scenario);
    if (scenario.autoMode === "default") await page.locator(tab("chat")).click();
    else assert.equal(await page.locator(tab("chat")).getAttribute("aria-pressed"), "true");
    const frame = page.frameLocator("#chatframe");
    await frame.getByText(scenario.expected, { exact: true }).and(frame.locator("output")).waitFor();
    assert.equal(await frame.locator("body").getAttribute("data-clicks"), scenario.clicks);
  });
}


for (const source of ["description", "auto"]) {
  test("opens, seeks and closes the native " + source + " chapter panel", async (t) => {
    const page = await withWatch(t);
    const tabButton = page.locator(tab("chapters"));
    await page.evaluate((chapterSource) => {
      const nativePanels = document.createElement("div");
      nativePanels.id = "panels";
      const panel = document.createElement("ytd-engagement-panel-section-list-renderer");
      panel.id = "native-chapters";
      panel.setAttribute("target-id", "engagement-panel-macro-markers-" + chapterSource + "-chapters");
      const setOpen = (open) => {
        panel.hidden = !open;
        panel.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_" + (open ? "EXPANDED" : "HIDDEN"));
      };
      setOpen(false);
      const seek = document.createElement("button");
      seek.textContent = "Introduction";
      seek.onclick = () => history.replaceState({}, "", "?v=video&t=42s");
      const close = document.createElement("button");
      close.textContent = "Close chapters";
      close.onclick = () => setOpen(false);
      panel.append(seek, close);
      nativePanels.append(panel);
      const transcript = document.createElement(panel.localName);
      transcript.setAttribute("target-id", "engagement-panel-searchable-transcript");
      transcript.setAttribute("visibility", "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
      nativePanels.append(transcript);
      const open = document.createElement("button");
      open.textContent = "Open chapters";
      open.onclick = () => setOpen(true);
      document.querySelector("#primary").append(open);
      document.querySelector("#secondary").append(nativePanels);
    }, source);

    assert.equal(await tabButton.isVisible(), false);
    await page.locator(tab("related")).click();
    await page.getByRole("button", { name: "Open chapters" }).click();
    await page.locator(tab("chapters") + '[aria-pressed="true"]').waitFor();
    await page.locator("#ycl-panel-chapters").getByRole("button", { name: "Introduction" }).click();
    assert.equal(new URL(page.url()).searchParams.get("t"), "42s");
    await page.locator(tab("comments")).click();
    assert.equal(await tabButton.isVisible(), true);
    await tabButton.click();
    await page.getByRole("button", { name: "Close chapters" }).click();
    await tabButton.waitFor({ state: "hidden" });
    assert.equal(await page.locator(tab("comments")).getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#panels > #native-chapters").count(), 1);
  });
}

test("tab bar blends into the page and idle icons follow YouTube's theme", async (t) => {
  const page = await withWatch(t);
  const colors = () => page.evaluate(() => {
    const bar = document.getElementById("ycl-tabs");
    const idle = bar.querySelector('[aria-controls="ycl-panel-related"] svg');
    const active = bar.querySelector('[aria-pressed="true"] svg');
    return {
      bar: getComputedStyle(bar).backgroundColor,
      idle: getComputedStyle(idle).stroke,
      active: getComputedStyle(active).stroke,
    };
  });
  assert.deepEqual(await colors(), {
    bar: "rgba(0, 0, 0, 0)",
    idle: "rgb(0, 0, 0)",
    active: "rgb(255, 255, 255)",
  });
  await page.locator("html").evaluate((html) => html.setAttribute("dark", ""));
  assert.deepEqual(await colors(), {
    bar: "rgba(0, 0, 0, 0)",
    idle: "rgb(255, 255, 255)",
    active: "rgb(255, 255, 255)",
  });
  await page.locator(tab("related")).hover();
  assert.equal((await colors()).idle, "rgb(0, 0, 0)");
});
