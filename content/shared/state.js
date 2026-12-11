import { DEFAULT_SETTINGS } from "./settings.js";

export const settings = { ...DEFAULT_SETTINGS };

export function applySettings(patch = {}) {
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined) settings[key] = value;
  }
}

export const runtimeState = {
  suspended: false,
  suspendReason: null,
};
