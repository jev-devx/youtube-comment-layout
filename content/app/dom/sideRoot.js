// Lucide SVG paths. See LICENSE-LUCIDE. The chapters icon uses custom paths.
const TABS = {
  comments: {
    labels: ["コメント", "Comments"],
    paths: [
      "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z",
      "M7 11h10", "M7 15h6", "M7 7h8",
    ],
  },
  related: {
    labels: ["関連動画", "Related videos"],
    paths: [
      "M21 5H3", "M10 12H3", "M10 19H3",
      "M15 12.003a1 1 0 0 1 1.517-.859l4.997 2.997a1 1 0 0 1 0 1.718l-4.997 2.997a1 1 0 0 1-1.517-.86z",
    ],
  },
  playlist: {
    labels: ["再生リスト", "Playlist"],
    paths: ["M16 5H3", "M16 12H3", "M9 19H3", "m16 16-3 3 3 3", "M21 5v12a2 2 0 0 1-2 2h-6"],
  },
  chapters: {
    labels: ["チャプター", "Chapters"],
    paths: ["M8 6h13", "M8 12h13", "M8 18h13", "m3 10 2 2-2 2", "M3 6h.01", "M3 18h.01"],
  },
  chat: {
    labels: ["チャット", "Chat"],
    paths: [
      "M16 10a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 14.286V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z",
      "M20 9a2 2 0 0 1 2 2v10.286a.71.71 0 0 1-1.212.502L17.172 19H10a2 2 0 0 1-2-2v-1",
    ],
  },
};

const svgNode = (name) => document.createElementNS("http://www.w3.org/2000/svg", name);
export const getPanel = (name) => document.getElementById(`ycl-panel-${name}`);

function createIcon(paths) {
  const svg = svgNode("svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const drawing of paths) {
    const path = svgNode("path");
    path.setAttribute("d", drawing);
    svg.append(path);
  }
  return svg;
}

export function createSideUi(side, onSelect) {
  const tabs = document.createElement("div");
  tabs.id = "ycl-tabs";
  const panels = document.createElement("div");
  panels.id = "ycl-panels";
  const japanese = chrome.i18n.getUILanguage().toLowerCase().startsWith("ja");
  const controls = Object.entries(TABS).map(([name, { labels, paths }]) => {
    const panel = document.createElement("div");
    panel.id = `ycl-panel-${name}`;
    panel.className = "ycl-panel";
    panels.append(panel);

    const button = document.createElement("button");
    button.type = "button";
    button.title = labels[japanese ? 0 : 1];
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-controls", panel.id);
    button.append(createIcon(paths));
    button.addEventListener("click", () => onSelect(name));
    tabs.append(button);
    return { name, button, panel };
  });
  side.append(tabs, panels);

  return {
    sync(available, active) {
      for (const { name, button, panel } of controls) {
        const hidden = !available.has(name);
        if (button.hidden !== hidden) button.hidden = hidden;
        const selected = active === name;
        const pressed = String(selected);
        if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
        if (panel.inert === selected) panel.inert = !selected;
      }
    },
  };
}
