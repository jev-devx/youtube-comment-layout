import "./styles/content.css";

import { loadSettings, onSettingsChanged } from "./shared/storage.js";
import { applySettings, settings } from "./shared/state.js";
import { createOrchestrator } from "./app/orchestrator/index.js";

const orchestrator = createOrchestrator();

function syncEnabled() {
  if (settings.enabled) orchestrator.apply();
  else orchestrator.restore();
}

loadSettings().then((initial) => {
  applySettings(initial);
  syncEnabled();
});

onSettingsChanged((patch) => {
  applySettings(patch);
  if ("enabled" in patch) syncEnabled();
  if ("moveLeft" in patch) orchestrator.syncMoveLeft();
  if ("chatAutoMode" in patch) orchestrator.syncChatAutoMode();
  if ("wordMute" in patch) orchestrator.syncWordMute();
});
