import { safeRestoreInsert } from "./insert.js";

export function createPanelDock() {
  const moved = new Map();

  function restore(name) {
    const entry = moved.get(name);
    if (!entry) return;
    moved.delete(name);
    const { element, parent, next, panel } = entry;
    if (element.parentNode === panel) {
      safeRestoreInsert(element, parent, next);
    }
  }

  return {
    get: (name) => moved.get(name)?.element,
    restore,
    move(name, element, panel) {
      if (element?.parentNode === panel) return;
      if (!element || !panel || !element.parentNode || element.contains(panel)) return;
      restore(name);
      const parent = element.parentNode;
      const next = element.nextSibling;
      panel.append(element);
      moved.set(name, { element, parent, next, panel });
    },
    restoreAll() {
      for (const name of [...moved.keys()].reverse()) restore(name);
    },
  };
}
