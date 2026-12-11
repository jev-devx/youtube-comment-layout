const WATCH_ROOT = "ytd-watch-flexy, ytd-watch-grid";
const WATCH_ROOT_WITH_ID = "ytd-watch-flexy[video-id], ytd-watch-grid[video-id]";

export function getWatchRoute(url = new URL(location.href)) {
  const liveId = /^\/live\/([^/]+)\/?$/.exec(url.pathname)?.[1];
  const videoId = url.pathname === "/watch" ? url.searchParams.get("v") : liveId;
  const channelLive = /^\/(?:@[^/]+|(?:channel|c|user)\/[^/]+)\/live\/?$/.test(url.pathname);
  return videoId || channelLive ? { videoId: videoId ?? null, playlistId: url.searchParams.get("list") } : null;
}

export function getWatchRoot(videoId) {
  const roots = [...document.querySelectorAll(WATCH_ROOT)].filter(
    (root) => !root.closest("[hidden]") && root.getClientRects().length > 0,
  );
  if (!videoId) return roots.find((root) => root.getAttribute("video-id")) ?? null;
  return roots.find((root) => root.getAttribute("video-id") === videoId)
    ?? roots.find((root) => !root.hasAttribute("video-id") &&
      !root.closest(WATCH_ROOT_WITH_ID) && !root.querySelector(WATCH_ROOT_WITH_ID))
    ?? null;
}

export function readPlayerKind(videoId) {
  let kind;
  const receive = ({ detail }) => {
    try {
      const data = JSON.parse(detail);
      if (data.videoId === videoId) kind = data.kind;
    } catch {
      // Ignore malformed events from the page.
    }
  };
  document.addEventListener("ycl:player", receive);
  try {
    document.dispatchEvent(new CustomEvent("ycl:request-player", { detail: videoId }));
  } finally {
    document.removeEventListener("ycl:player", receive);
  }
  return kind;
}

function getPlaylist(root, playlistId) {
  if (!playlistId) return null;
  const renderers = root.querySelectorAll("ytd-playlist-panel-renderer, yt-playlist-panel-renderer");
  return [...renderers].find((renderer) => {
    if (renderer.hidden) return false;
    const rendererId = renderer.getAttribute("playlist-id");
    return (!rendererId || rendererId === playlistId) && renderer.querySelector(
      'ytd-playlist-panel-video-renderer, yt-playlist-panel-video-renderer, a[href*="/watch?"]',
    );
  }) ?? null;
}

export const CHAPTER_PANEL = "ytd-engagement-panel-section-list-renderer:is(" +
  '[target-id="engagement-panel-macro-markers-description-chapters"], ' +
  '[target-id="engagement-panel-macro-markers-auto-chapters"])';

export function getWatchElements(root, playlistId) {
  const chat = root.querySelector("ytd-live-chat-frame:not([hide-chat-frame], [hidden])");
  return {
    comments: root.querySelector("ytd-comments#comments") ?? root.querySelector("ytd-comments"),
    related: root.querySelector("#related")
      ?? root.querySelector("ytd-watch-next-secondary-results-renderer, #below > ytd-rich-grid-renderer"),
    playlist: getPlaylist(root, playlistId),
    chapters: root.querySelector(
      CHAPTER_PANEL + '[visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"]:not([hidden])',
    ),
    chat,
  };
}

export function classifyWatch(root, chat, playerKind) {
  if (chat?.querySelector('iframe[src*="/live_chat_replay"]')) return "replay";
  if (playerKind === "live" || playerKind === "upcoming" || playerKind === "replay") {
    return playerKind;
  }
  if (playerKind === "normal") return "normal";
  const liveBadge = root.querySelector(".ytp-live-badge");
  if (root.querySelector(".html5-video-player.ytp-live") || liveBadge?.getClientRects().length) {
    return "live";
  }
  if (chat || root.hasAttribute("is-live-content")) return "broadcast";
  return playerKind ?? "normal";
}
