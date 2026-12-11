import assert from "node:assert/strict";
import { test } from "node:test";
import { getWatchElements, getWatchRoute } from "../content/app/dom/watchPage.js";

test("playlist detection requires a list URL, a matching renderer and a video entry", () => {
  const playlist = (id, hasItems, hidden = false) => ({
    hidden,
    getAttribute: () => id,
    querySelector: () => hasItems ? {} : null,
  });
  const hidden = playlist("PLtest", true, true);
  const stale = playlist("PLold", true);
  const empty = playlist("PLtest", false);
  const current = playlist("PLtest", true);
  const root = {
    querySelector: () => null,
    querySelectorAll: () => [hidden, stale, empty, current],
  };

  const direct = getWatchRoute(new URL("https://www.youtube.com/watch?v=video"));
  assert.equal(getWatchElements(root, direct.playlistId).playlist, null);
  const listed = getWatchRoute(new URL("https://www.youtube.com/watch?v=video&list=PLtest"));
  assert.equal(getWatchElements(root, listed.playlistId).playlist, current);
  assert.equal(getWatchElements(root, "PLmissing").playlist, null);
  root.querySelectorAll = () => [hidden, stale, empty];
  assert.equal(getWatchElements(root, listed.playlistId).playlist, null);
});
