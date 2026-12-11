const OFFSET_PROPERTIES = ["left", "top", "width", "height"];

export function createChatController() {
  let pinned;
  let frame;
  let opened = false;
  let selectedDocument;
  let menuOpenedFor;

  function clearPin() {
    if (!pinned) return;
    pinned.removeAttribute("data-ycl-chat-pinned");
    for (const property of OFFSET_PROPERTIES) {
      pinned.style.removeProperty(`--ycl-chat-${property}`);
    }
    pinned = null;
  }

  function position() {
    if (!pinned) return;
    const panel = document.getElementById("ycl-panel-chat");
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    for (const property of OFFSET_PROPERTIES) {
      const name = `--ycl-chat-${property}`;
      const value = `${rect[property]}px`;
      if (pinned.style.getPropertyValue(name) !== value) pinned.style.setProperty(name, value);
    }
  }

  const getFrame = () => frame?.querySelector("iframe#chatframe, iframe") ?? null;

  function selectUnfilteredChat(doc) {
    if (!doc || doc === selectedDocument) return;
    const menu = doc.getElementById("live-chat-view-selector-sub-menu");
    if (!menu) return;
    const list = menu.querySelector('tp-yt-paper-listbox, [role="listbox"]');
    const unfiltered = list?.querySelectorAll(
      ':scope > :is(a.yt-simple-endpoint, tp-yt-paper-item, [role="option"])',
    )[1];
    if (!unfiltered) {
      const trigger = menu.querySelector("yt-dropdown-menu #label, [aria-haspopup=listbox]");
      if (menuOpenedFor !== doc && trigger?.getClientRects().length) {
        menuOpenedFor = doc;
        trigger.click();
      }
      return;
    }

    // YouTube orders both the live and replay menus with the unfiltered view second.
    const item = unfiltered.querySelector("tp-yt-paper-item") ?? unfiltered;
    const selected = '[aria-selected="true"], [aria-checked="true"], [selected]:not([selected="false"]), .iron-selected';
    selectedDocument = doc;
    if (!unfiltered.matches(selected) && !item.matches(selected)) item.click();
  }

  return {
    position,
    frame: getFrame,
    reset() {
      clearPin();
      frame?.removeAttribute("data-ycl-chat-inactive");
      frame = null;
      opened = false;
      selectedDocument = null;
      menuOpenedFor = null;
    },
    sync(nextFrame, active, auto) {
      if (frame !== nextFrame) {
        this.reset();
        frame = nextFrame;
      }
      if (!frame) return;
      if (!active) {
        clearPin();
          if (!frame.hasAttribute("data-ycl-chat-inactive")) frame.setAttribute("data-ycl-chat-inactive", "");
        return;
      }

      frame.removeAttribute("data-ycl-chat-inactive");
      const nextPinned = frame.closest("#chat-container") ?? frame;
      if (pinned !== nextPinned) {
        clearPin();
        pinned = nextPinned;
        pinned.setAttribute("data-ycl-chat-pinned", "");
      }
      position();

      if (!auto) return;
      const toggle = frame.querySelector("#show-hide-button:not([hidden])");
      const button = toggle?.querySelector("button, tp-yt-paper-button")
        ?? toggle?.querySelector("ytd-toggle-button-renderer");
      if (!opened && frame.hasAttribute("collapsed") && button?.getClientRects().length && !button.disabled) {
        opened = true;
        button.click();
      }
      if (!frame.hasAttribute("collapsed")) {
        const iframe = getFrame();
        if (iframe?.matches("iframe[src]")) opened = true;
        selectUnfilteredChat(iframe?.contentDocument);
      }
    },
  };
}
