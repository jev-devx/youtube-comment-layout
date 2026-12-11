import { settings, runtimeState } from "../../shared/state.js";
import { getPanel } from "../dom/sideRoot.js";

export function createWordMute({ getRoot, getChatFrame }) {
  const getPanelComments = () => getPanel("comments");
  let wordMuteCommentsObserver = null;
  let wordMuteCommentsBootObserver = null;
  let wordMuteCommentsBootTimer = 0;

  const getChatDoc = () => {
    const iframe = getChatFrame();
    if (!iframe) return null;
    try {
      return iframe.contentDocument || null;
    } catch {
      return null;
    }
  };


const ensureWordMuteStyleInChat = () => {
    try {
      const doc = getChatDoc?.();
      if (!doc) return false;

      const ID = "ycl-word-mute-style";
      let style = doc.getElementById(ID);

      if (!style) {
        style = doc.createElement("style");
        style.id = ID;
        (doc.head || doc.documentElement).appendChild(style);
      }

      // ここは「上書き」して常に同じ中身にする（古い定義が残らない）
      style.textContent = `
      .ycl-mute-hit {
        background: #ff3b30 !important;
        color: #fff !important;
        padding: 0 4px !important;
      }
    `;
      return true;
    } catch {
      return false;
    }
  };

  const getCommentSigFromTextEl = (textEl) => {
    try {
      const r =
        textEl.closest("ytd-comment-renderer") ||
        textEl.closest("ytd-comment-view-model") ||
        null;

      if (r) {
        // 1) data-comment-id 系（あれば最優先）
        const cid =
          r.getAttribute?.("data-comment-id") || r.dataset?.commentId || null;
        if (cid) return "c:" + cid;

        // 2) href の lc=（コメントパーマリンク）
        const a =
          r.querySelector?.('a[href*="lc="]') ||
          r.querySelector?.('a[href*="lc="]') ||
          null;
        const href = a?.getAttribute?.("href") || "";
        if (href.includes("lc=")) {
          const u = new URL(href, location.origin);
          const lc = u.searchParams.get("lc");
          if (lc) return "c:" + lc;
        }

        // 3) author+time を雑に（最後の手段）
        const author = (
          r.querySelector?.("#author-text")?.textContent || ""
        ).trim();
        const time = (
          r.querySelector?.("a[href*='lc='] #published-time-text")
            ?.textContent || ""
        ).trim();
        if (author || time) return "c:" + author + "|" + time;
      }
    } catch {}

    // 最後の最後：ノード参照が変わるよりマシな程度
    return "c:unknown";
  };

  const getChatSigFromMessageEl = (msgEl) => {
    try {
      const r =
        msgEl.closest("yt-live-chat-text-message-renderer") ||
        msgEl.closest("yt-live-chat-paid-message-renderer") ||
        null;

      if (r) {
        const id = r.getAttribute?.("id") || r.dataset?.id || null;
        if (id) return "m:" + id;

        const time =
          (r.querySelector?.("#timestamp")?.textContent || "").trim() ||
          (r.querySelector?.("a[href*='lc=']")?.textContent || "").trim();

        const author = (
          r.querySelector?.("#author-name")?.textContent || ""
        ).trim();
        if (author || time) return "m:" + author + "|" + time;
      }
    } catch {}

    return "m:unknown";
  };

  const WORD_MUTE_PRESET_TEXT = {
    default: "ミュートワードが含まれています",
    nyan: "にゃーん",
  };

  let wordMuteChatObserver = null;
  let wordMuteChatBootTimer = 0;

  // root差し替え追随
  let wordMuteChatRootGuardTimer = 0;
  let wordMuteChatLastRoot = null;

  // rAF 追撃
  let wordMuteChatRaf = 0;

  const buildWordMuteMatchers = () => {
    const wm = settings.wordMute || {};
    const items = Array.isArray(wm.items) ? wm.items : [];

    const rules = items
      .map((x) => ({
        exact: !!x?.exact,
        word: (x?.word || "").trim(),
      }))
      .filter((x) => x.word.length > 0);

    const presetKey = wm.preset === "nyan" ? "nyan" : "default";
    const replaceText = WORD_MUTE_PRESET_TEXT[presetKey];

    const includeChat = wm.muteForChat === true;

    const isHit = (text) => {
      const t = (text || "").trim();
      if (!t) return false;
      for (const r of rules) {
        if (r.exact) {
          if (t === r.word) return true;
        } else {
          if (t.includes(r.word)) return true;
        }
      }
      return false;
    };

    return { rules, replaceText, includeChat, isHit };
  };

  const htmlToTextKeepingEmojiAlt = (html) => {
    const tmp = document.createElement("div");
    tmp.innerHTML = html || "";

    // YouTube絵文字は img の alt に入ってることが多い
    tmp.querySelectorAll("img").forEach((img) => {
      const alt = img.getAttribute("alt") || "";
      img.replaceWith(document.createTextNode(alt));
    });

    return (tmp.textContent || "").trim();
  };

  const getBaseTextForMatch = (el) => {
    // すでに退避済みならHTMLから復元したテキストを優先
    if (el.dataset.yclMuteOrigHtml != null) {
      return htmlToTextKeepingEmojiAlt(el.dataset.yclMuteOrigHtml);
    }
    return (el.textContent || "").trim();
  };

  const applyWordMuteToTextNode = (el, isHit, replaceText, sig) => {
    if (!el) return;

    // DOM再利用検知：sigが変わったら、前の退避を破棄してクリーン状態にする
    const prevSig = el.dataset.yclMuteSig || "";
    if (prevSig && sig && prevSig !== sig) {
      // もし前の要素でミュートしてたなら復元してから情報を捨てる
      if (el.dataset.yclMuted === "1") {
        const orig = el.dataset.yclMuteOrigHtml;
        if (typeof orig === "string") el.innerHTML = orig;
      }
      el.classList.remove("ycl-mute-hit");
      delete el.dataset.yclMuted;
      delete el.dataset.yclMuteOrigHtml;
      delete el.dataset.yclMuteOrigText;
      delete el.dataset.yclMutePreview;
    }
    if (sig) el.dataset.yclMuteSig = sig;

    const baseText =
      el.dataset.yclMuteOrigText != null
        ? el.dataset.yclMuteOrigText
        : getBaseTextForMatch(el);

    const hit = isHit(baseText);

    if (hit) {
      // 初回だけ退避
      if (el.dataset.yclMuteOrigHtml == null) {
        el.dataset.yclMuteOrigHtml = el.innerHTML;
        el.dataset.yclMuteOrigText = htmlToTextKeepingEmojiAlt(
          el.dataset.yclMuteOrigHtml,
        );
      }

      // hover用
      el.dataset.yclMutePreview = el.dataset.yclMuteOrigText;
      el.removeAttribute("title");

      // すでに置換済みなら無駄に触らない（ちらつき防止）
      if (
        el.dataset.yclMuted !== "1" ||
        (el.textContent || "") !== replaceText
      ) {
        el.textContent = replaceText;
        el.dataset.yclMuted = "1";
        el.classList.add("ycl-mute-hit");
      }
      return;
    }

    // --- 非hit：復元 ---
    if (el.dataset.yclMuted === "1") {
      const orig = el.dataset.yclMuteOrigHtml;
      if (typeof orig === "string") {
        el.innerHTML = orig;
      }
    }
    el.classList.remove("ycl-mute-hit");
    delete el.dataset.yclMuted;
    delete el.dataset.yclMuteOrigHtml;
    delete el.dataset.yclMuteOrigText;
    delete el.dataset.yclMutePreview;
    // sig は残してOK（同一要素の判定には必要）
  };

  // --- observe root を絞る ---
  const getChatMessagesRoot = (doc) =>
    doc?.querySelector("#items.yt-live-chat-item-list-renderer") ||
    doc?.querySelector("yt-live-chat-item-list-renderer #items") ||
    doc?.querySelector("yt-live-chat-item-list-renderer") ||
    null;

  // --- rAF: 1フレームに1回だけ “全体 once” を走らせる ---
  const scheduleApplyWordMuteChat = () => {
    if (wordMuteChatRaf) return;
    wordMuteChatRaf = requestAnimationFrame(() => {
      wordMuteChatRaf = 0;
      // docが取れるなら style も念押し
      ensureWordMuteStyleInChat();
      applyWordMuteOnChatOnce();
    });
  };

  const restoreWordMuteForScope = (root) => {
    if (!root) return;

    const nodes = root.querySelectorAll?.(
      "[data-ycl-muted='1'], .ycl-mute-hit, [data-ycl-mute-orig-html]",
    );

    nodes?.forEach((el) => {
      const orig = el.dataset.yclMuteOrigHtml;
      if (typeof orig === "string") {
        el.innerHTML = orig;
      }
      el.classList.remove("ycl-mute-hit");
      delete el.dataset.yclMuted;
      delete el.dataset.yclMuteOrigHtml;
      delete el.dataset.yclMuteOrigText;
      delete el.dataset.yclMutePreview;
      // sig は残しても害はないけど、完全掃除したいなら消してもOK
      // delete el.dataset.yclMuteSig;
    });
  };

  const restoreWordMuteOnCommentsAll = () => {
    for (const scope of getCommentsScopes()) {
      restoreWordMuteForScope(scope);
    }
  };

  const onChatMutations = (muts) => {
    if (!getRoot()) return;
    if (runtimeState.suspended) return;

    const docNow = getChatDoc?.();
    if (!docNow) return;

    // docが差し替わってたら style が消えてるので念押し
    ensureWordMuteStyleInChat();

    let hasOtherChanges = false;
    const added = [];

    for (const m of muts) {
      if (m.addedNodes && m.addedNodes.length) {
        for (const n of m.addedNodes) added.push(n);
      }
      if (m.type === "characterData" || m.type === "attributes") {
        hasOtherChanges = true;
      }
    }

    if (added.length) {
      applyWordMuteOnChatAdded(docNow, added);
    }

    if (hasOtherChanges) {
      scheduleApplyWordMuteChat();
    }
  };

  const attachWordMuteChatObserver = (root) => {
    if (!root) return false;

    try {
      wordMuteChatObserver?.disconnect?.();
    } catch {}

    wordMuteChatObserver = new MutationObserver(onChatMutations);
    wordMuteChatObserver.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });

    wordMuteChatLastRoot = root;
    return true;
  };

  const getCommentTextEls = (root) =>
    root?.querySelectorAll?.(
      "ytd-comment-renderer #content-text, ytd-comment-view-model #content-text",
    ) || [];

  const getCommentsScopes = () => {
    // 初回ロード直後は「panel」と「オリジナル位置」でツリーが揺れることがあるので、
    // 複数候補を全部スキャンする（重複は後で排除）
    const panel = getPanelComments?.() || null;
    const orig = getRoot()?.querySelector("ytd-comments");
    const yt = getRoot()?.querySelector("ytd-comments#comments") || null;
    const secondary = getRoot()?.querySelector("#secondary") || null;

    // null除去 & 重複排除（参照同一のとき）
    const arr = [panel, yt, orig, secondary].filter(Boolean);
    return Array.from(new Set(arr));
  };

  const applyWordMuteOnCommentsOnce = () => {
    const scopes = getCommentsScopes();
    if (!scopes.length) return false;

    const { rules, replaceText, isHit } = buildWordMuteMatchers();

    if (rules.length === 0) {
      for (const scope of scopes) restoreWordMuteForScope(scope);
      return true;
    }

    // 要素自体は document 全体で同一参照なので、二重適用しないようにSetで排除
    const seen = new Set();
    for (const scope of scopes) {
      for (const el of getCommentTextEls(scope)) {
        if (seen.has(el)) continue;
        seen.add(el);
        applyWordMuteToTextNode(
          el,
          isHit,
          replaceText,
          getCommentSigFromTextEl(el),
        );
      }
    }
    return true;
  };

  // cursor-follow tooltip
  let wmTipEl = null;
  let wmTipActive = false;
  let wmTipEnabled = false;

  const ensureWmTip = () => {
    if (wmTipEl) return wmTipEl;

    const el = document.createElement("div");
    el.id = "ycl-wordmute-tooltip";
    el.setAttribute("role", "tooltip");

    el.style.position = "fixed";
    el.style.zIndex = "2147483647";
    el.style.maxWidth = "520px";
    el.style.padding = "10px 12px";

    el.style.background = "rgba(0, 0, 0, 0.92)";
    el.style.color = "#fff";
    el.style.borderRadius = "10px";
    el.style.outline = "2px solid rgba(255,255,255,0.35)";
    el.style.outlineOffset = "-1px";
    el.style.boxShadow = "0 10px 30px rgba(0,0,0,.35)";

    el.style.fontSize = "15px";
    el.style.lineHeight = "1.6";
    el.style.whiteSpace = "pre-wrap";
    el.style.wordBreak = "break-word";

    el.style.pointerEvents = "none";
    el.style.display = "none";

    document.documentElement.appendChild(el);
    wmTipEl = el;
    return el;
  };

  const hideWmTip = () => {
    if (!wmTipEl) return;
    wmTipEl.style.display = "none";
    wmTipActive = false;
  };

  const showWmTip = (text) => {
    const el = ensureWmTip();
    el.textContent = text || "";
    el.style.display = "block";
    wmTipActive = true;
  };

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

  const moveWmTipTo = (clientX, clientY) => {
    if (!wmTipEl || !wmTipActive) return;

    const PAD = 12;
    const GAP = 14;

    // サイズ取得（display:block前提）
    const rect = wmTipEl.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;

    let x = clientX + GAP;
    let y = clientY + GAP;

    if (x + rect.width + PAD > vw) x = clientX - GAP - rect.width;
    if (y + rect.height + PAD > vh) y = clientY - GAP - rect.height;

    x = clamp(x, PAD, vw - rect.width - PAD);
    y = clamp(y, PAD, vh - rect.height - PAD);

    wmTipEl.style.left = `${x}px`;
    wmTipEl.style.top = `${y}px`;
  };

  const onWmPointerOver = (e) => {
    if (!wmTipEnabled) return;

    const t = e.target;
    if (!(t instanceof Element)) return;

    const hit = t.closest?.(".ycl-mute-hit");
    if (!hit) return;

    const preview = hit.getAttribute("data-ycl-mute-preview") || "";
    if (!preview) return;

    showWmTip(preview);
    moveWmTipTo(e.clientX, e.clientY);
  };

  const onWmPointerMove = (e) => {
    if (!wmTipEnabled || !wmTipActive) return;
    moveWmTipTo(e.clientX, e.clientY);
  };

  const onWmPointerOut = (e) => {
    if (!wmTipEnabled) return;

    const t = e.target;
    if (!(t instanceof Element)) return;

    const hit = t.closest?.(".ycl-mute-hit");
    if (!hit) return;

    const rt = e.relatedTarget;
    if (rt instanceof Element && rt.closest?.(".ycl-mute-hit") === hit) return;

    hideWmTip();
  };

  const startWordMuteTooltip = () => {
    if (wmTipEnabled) return;
    wmTipEnabled = true;

    // capture: YouTubeの stopPropagation に強い
    document.addEventListener("pointerover", onWmPointerOver, true);
    document.addEventListener("pointermove", onWmPointerMove, true);
    document.addEventListener("pointerout", onWmPointerOut, true);
  };

  const stopWordMuteTooltip = () => {
    if (!wmTipEnabled) return;
    wmTipEnabled = false;

    document.removeEventListener("pointerover", onWmPointerOver, true);
    document.removeEventListener("pointermove", onWmPointerMove, true);
    document.removeEventListener("pointerout", onWmPointerOut, true);

    hideWmTip();
    if (wmTipEl) {
      wmTipEl.remove();
      wmTipEl = null;
    }
  };

  // ------------------------------------------------------------
  // word mute tooltip: chat (iframe) bridge
  // ------------------------------------------------------------
  let wmTipChatBound = false;
  let wmTipChatOnOver = null;
  let wmTipChatOnMove = null;
  let wmTipChatOnOut = null;

  const startWordMuteTooltipChat = () => {
    const iframe = getChatFrame?.();
    const doc = getChatDoc?.();
    if (!iframe || !doc) return false;
    if (wmTipChatBound) return true;

    const toTopXY = (e) => {
      const ir = iframe.getBoundingClientRect();
      return { x: ir.left + e.clientX, y: ir.top + e.clientY };
    };

    wmTipChatOnOver = (e) => {
      const t = e.target;
      if (!(t instanceof doc.defaultView.Element)) return;

      const hit = t.closest?.(".ycl-mute-hit");
      if (!hit) return;

      const preview = hit.getAttribute("data-ycl-mute-preview") || "";
      if (!preview) return;

      showWmTip(preview);

      const { x, y } = toTopXY(e);
      moveWmTipTo(x, y);
    };

    wmTipChatOnMove = (e) => {
      if (!wmTipActive) return;
      const { x, y } = toTopXY(e);
      moveWmTipTo(x, y);
    };

    wmTipChatOnOut = (e) => {
      const t = e.target;
      if (!(t instanceof doc.defaultView.Element)) return;

      const hit = t.closest?.(".ycl-mute-hit");
      if (!hit) return;

      const rt = e.relatedTarget;
      if (
        rt instanceof doc.defaultView.Element &&
        rt.closest?.(".ycl-mute-hit") === hit
      )
        return;

      hideWmTip();
    };

    // captureにしてYouTube側の stopPropagation に強く
    doc.addEventListener("pointerover", wmTipChatOnOver, true);
    doc.addEventListener("pointermove", wmTipChatOnMove, true);
    doc.addEventListener("pointerout", wmTipChatOnOut, true);

    wmTipChatBound = true;
    return true;
  };

  const stopWordMuteTooltipChat = () => {
    const doc = getChatDoc?.();
    if (doc && wmTipChatBound) {
      doc.removeEventListener("pointerover", wmTipChatOnOver, true);
      doc.removeEventListener("pointermove", wmTipChatOnMove, true);
      doc.removeEventListener("pointerout", wmTipChatOnOut, true);
    }
    wmTipChatBound = false;
    wmTipChatOnOver = null;
    wmTipChatOnMove = null;
    wmTipChatOnOut = null;
  };

  let wordMuteCommentsWarmupTimer = 0;

  const startWordMuteComments = () => {
    // observer が既にいても、初回ロードの warmup（短命）は回したい
    const alreadyObserving = !!wordMuteCommentsObserver;

    const stopBoot = () => {
      if (wordMuteCommentsBootObserver) {
        wordMuteCommentsBootObserver.disconnect();
        wordMuteCommentsBootObserver = null;
      }
      if (wordMuteCommentsBootTimer) {
        clearTimeout(wordMuteCommentsBootTimer);
        wordMuteCommentsBootTimer = 0;
      }
    };

    // まず一回適用（存在していれば）
    applyWordMuteOnCommentsOnce();

    startWordMuteTooltip();

    // 初回ロード保険：しばらくポーリング（observerが拾えない/初期DOMが揺れる保険）
    if (!wordMuteCommentsWarmupTimer) {
      const startedAt = Date.now();
      const MAX_MS = 9000;
      let lastCount = -1;
      let stableHits = 0;
      let lastSig = "";
      let sigStableHits = 0;

      const getWordMuteSig = () => {
        const wm = settings.wordMute || {};
        const items = Array.isArray(wm.items) ? wm.items : [];
        const rules = items
          .map((x) => ({
            exact: !!x?.exact,
            word: (x?.word || "").trim(),
          }))
          .filter((x) => x.word.length > 0)
          // 順序が変わっても同一扱いにしたいなら sort（任意）
          .sort((a, b) => (a.word + a.exact).localeCompare(b.word + b.exact));

        return [
          wm.preset === "nyan" ? "nyan" : "default",
          wm.muteForChat === true ? "C1" : "C0",
          ...rules.map((r) => (r.exact ? "E:" : "P:") + r.word),
        ].join("|");
      };

      const countAll = (scopes) => {
        const seen = new Set();
        let n = 0;
        for (const s of scopes) {
          for (const el of getCommentTextEls(s)) {
            if (seen.has(el)) continue;
            seen.add(el);
            n++;
          }
        }
        return n;
      };

      const tick = () => {
        wordMuteCommentsWarmupTimer = 0;
        if (!getRoot()) return;
        if (runtimeState.suspended) return;

        // 毎回スキャン（初回はとにかく “揃うまで殴る”）
        applyWordMuteOnCommentsOnce();

        // ルールの安定チェック（後から items が確定するケース対策）
        const sig = getWordMuteSig();
        if (sig === lastSig) sigStableHits++;
        else {
          lastSig = sig;
          sigStableHits = 0;
          // ルールが変わったら count 安定判定もリセット（再ロード扱い）
          lastCount = -1;
          stableHits = 0;
        }

        const scopes = getCommentsScopes();
        if (scopes.length) {
          const count = countAll(scopes);
          if (count === lastCount) stableHits++;
          else stableHits = 0;
          lastCount = count;

          // DOMもルールも安定したら warmup 終了
          if (stableHits >= 3 && sigStableHits >= 3 && count > 0) return;
        }

        if (Date.now() - startedAt < MAX_MS) {
          wordMuteCommentsWarmupTimer = setTimeout(tick, 250);
        }
      };

      wordMuteCommentsWarmupTimer = setTimeout(tick, 250);
    }

    const getStableCommentsRoot = () =>
      getRoot()?.querySelector("ytd-comments#comments") ||
      getRoot()?.querySelector("ytd-item-section-renderer#sections") ||
      getRoot()?.querySelector("#comment-items") ||
      getPanelComments?.() ||
      getRoot()?.querySelector("#secondary") ||
      null;

    const tryAttach = () => {
      if (alreadyObserving) return true;
      const stableRoot = getStableCommentsRoot();
      if (!stableRoot) return false;

      // 初回適用
      applyWordMuteOnCommentsOnce();

      // 本監視
      let wmCommentsDebounce = 0;

      wordMuteCommentsObserver = new MutationObserver(() => {
        if (!getRoot()) return;
        if (runtimeState.suspended) return;
        if (wmCommentsDebounce) return;
        wmCommentsDebounce = setTimeout(() => {
          wmCommentsDebounce = 0;
          applyWordMuteOnCommentsOnce();
        }, 200);
      });

      wordMuteCommentsObserver.observe(stableRoot, {
        childList: true,
        subtree: true,
        characterData: true,
      });

      return true;
    };

    // まず即トライ
    if (tryAttach()) {
      stopBoot();
      return;
    }

    // comments がまだ無い → 短命で待つ（永久監視しない）
    if (wordMuteCommentsBootObserver) return;

    wordMuteCommentsBootObserver = new MutationObserver(() => {
      if (!getRoot()) return;
      if (runtimeState.suspended) return;
      if (tryAttach()) stopBoot();
    });

    wordMuteCommentsBootObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });

    // 8秒で諦める（軽量）
    wordMuteCommentsBootTimer = setTimeout(stopBoot, 8000);
  };

  const stopWordMuteComments = ({ restore = true } = {}) => {
    if (wordMuteCommentsObserver) {
      wordMuteCommentsObserver.disconnect();
      wordMuteCommentsObserver = null;
    }
    if (wordMuteCommentsBootObserver) {
      wordMuteCommentsBootObserver.disconnect();
      wordMuteCommentsBootObserver = null;
    }
    if (wordMuteCommentsBootTimer) {
      clearTimeout(wordMuteCommentsBootTimer);
      wordMuteCommentsBootTimer = 0;
    }
    if (wordMuteCommentsWarmupTimer) {
      clearTimeout(wordMuteCommentsWarmupTimer);
      wordMuteCommentsWarmupTimer = 0;
    }

    if (restore) {
      restoreWordMuteOnCommentsAll();
    }

    stopWordMuteTooltip();
  };

  const getChatMessageTextEls = (doc) =>
    doc?.querySelectorAll?.(
      "yt-live-chat-text-message-renderer #message, yt-live-chat-paid-message-renderer #message",
    ) || [];

  const applyWordMuteOnChatOnce = () => {
    const doc = getChatDoc?.();
    if (!doc) return false;

    const { rules, replaceText, isHit, includeChat } = buildWordMuteMatchers();
    if (!includeChat) return true;

    if (rules.length === 0) {
      restoreWordMuteForScope(doc.documentElement);
      return true;
    }

    for (const el of getChatMessageTextEls(doc)) {
      applyWordMuteToTextNode(
        el,
        isHit,
        replaceText,
        getChatSigFromMessageEl(el),
      );
    }
    return true;
  };

  const applyWordMuteOnChatAdded = (doc, nodes) => {
    const { rules, replaceText, isHit, includeChat } = buildWordMuteMatchers();
    if (!includeChat) return;

    if (rules.length === 0) {
      // ルール0は “全復元” が必要なので once の方でまとめてやる
      restoreWordMuteForScope(doc.documentElement);
      return;
    }

    const pickTargets = (n) => {
      if (!n) return [];
      if (n.nodeType === 1) {
        const el = n;
        // メッセージ本文そのもの or その配下にある #message を拾う
        if (el.matches?.("#message")) return [el];
        return Array.from(
          el.querySelectorAll?.(
            "yt-live-chat-text-message-renderer #message, yt-live-chat-paid-message-renderer #message",
          ) || [],
        );
      }
      return [];
    };

    for (const n of nodes) {
      for (const el of pickTargets(n)) {
        applyWordMuteToTextNode(
          el,
          isHit,
          replaceText,
          getChatSigFromMessageEl(el),
        );
      }
    }
  };

  const startWordMuteChat = () => {
    const { includeChat } = buildWordMuteMatchers();
    if (!includeChat) return;

    const doc = getChatDoc?.();
    if (!doc) {
      // chat iframe がまだなら短命リトライ
      if (wordMuteChatBootTimer) return;
      let tries = 0;
      const tick = () => {
        wordMuteChatBootTimer = 0;
        if (!getRoot()) return;
        if (runtimeState.suspended) return;

        tries++;
        const d = getChatDoc?.();
        const r = d ? getChatMessagesRoot(d) : null;

        if (d && r) {
          startWordMuteChat();
          return;
        }
        if (tries < 40) wordMuteChatBootTimer = setTimeout(tick, 200);
      };
      wordMuteChatBootTimer = setTimeout(tick, 200);
      return;
    }

    const root = getChatMessagesRoot(doc);
    if (!root) {
      // docはあるが items がまだ → 短命リトライ
      if (wordMuteChatBootTimer) return;
      let tries = 0;
      const tick = () => {
        wordMuteChatBootTimer = 0;
        if (!getRoot()) return;
        if (runtimeState.suspended) return;

        tries++;
        const d = getChatDoc?.();
        const r = d ? getChatMessagesRoot(d) : null;

        if (d && r) {
          startWordMuteChat();
          return;
        }
        if (tries < 40) wordMuteChatBootTimer = setTimeout(tick, 200);
      };
      wordMuteChatBootTimer = setTimeout(tick, 200);
      return;
    }

    // 初回：style & 既存分
    ensureWordMuteStyleInChat();
    applyWordMuteOnChatOnce();

    startWordMuteTooltipChat();

    // observer が既に正しい root を見ているなら何もしない
    if (wordMuteChatObserver && wordMuteChatLastRoot === root) return;

    attachWordMuteChatObserver(root);

    // root差し替え追随（低頻度）
    if (!wordMuteChatRootGuardTimer) {
      wordMuteChatRootGuardTimer = setInterval(() => {
        if (!getRoot()) return;
        if (runtimeState.suspended) return;

        const d = getChatDoc?.();
        if (!d) return;

        const r = getChatMessagesRoot(d);
        if (!r) return;

        // root が変わったら張り替え
        if (r !== wordMuteChatLastRoot) {
          ensureWordMuteStyleInChat();
          attachWordMuteChatObserver(r);
          applyWordMuteOnChatOnce();
        }
      }, 1200);
    }
  };

  const stopWordMuteChat = ({ restore = true } = {}) => {
    if (wordMuteChatBootTimer) {
      clearTimeout(wordMuteChatBootTimer);
      wordMuteChatBootTimer = 0;
    }
    if (wordMuteChatRootGuardTimer) {
      clearInterval(wordMuteChatRootGuardTimer);
      wordMuteChatRootGuardTimer = 0;
    }
    if (wordMuteChatRaf) {
      cancelAnimationFrame(wordMuteChatRaf);
      wordMuteChatRaf = 0;
    }
    if (wordMuteChatObserver) {
      wordMuteChatObserver.disconnect();
      wordMuteChatObserver = null;
    }
    wordMuteChatLastRoot = null;

    if (restore) {
      const doc = getChatDoc?.();
      if (doc) restoreWordMuteForScope(doc.documentElement);
    }
  };

  // ------------------------------------------------------------

  return {
    syncComments() {
      stopWordMuteComments();
      startWordMuteComments();
    },
    startChat: startWordMuteChat,
    syncSettings() {
      applyWordMuteOnCommentsOnce();
      applyWordMuteOnChatOnce();
      if (buildWordMuteMatchers().includeChat) startWordMuteChat();
      else stopWordMuteChat();
    },
    stop() {
      stopWordMuteComments();
      stopWordMuteChat();
      stopWordMuteTooltipChat();
    },
  };
}
