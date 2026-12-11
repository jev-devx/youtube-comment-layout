# Privacy Policy – YCL (YouTube Comment Layout)

**Effective date:** 2026-12-12

### Purpose and data use

YCL rearranges YouTube comments, chat, related videos, and playlists on supported watch pages. It uses the current tab URL, the video ID, playback type, and page layout to decide when to show the side panel and which chat view to open. Tab URLs are also checked to set the toolbar icon and show the current tab's status. YCL does not keep a list of visited URLs.

When configured, word mute reads displayed comment text and, if enabled for chat, chat and replay messages. YCL compares that text with the user's mute rules and replaces matches in the local display. It may use identifiers, author names, or displayed timestamps to distinguish entries while YouTube updates the page. YCL does not access YouTube passwords or authentication tokens.

### Storage and retention

- Chrome's extension settings storage (`chrome.storage.sync`) holds the on/off setting, panel position, chat mode, mute words, matching options, and replacement preference. Chrome can sync these settings through the user's Chrome profile when sync is enabled.
- Chrome's extension session storage holds per-tab status, such as page type and whether the layout is suspended. It is cleared for that tab when it closes, and session storage is cleared when the browser session ends.
- Comment and chat text, identifiers used for matching entries, and the player information used for layout decisions are processed in the current page. YCL does not archive comment or chat content.
- **Reset settings** in the popup restores the default layout and clears user-entered mute rules.

### External communication

YCL does not send the data it processes to the developer, use analytics or advertising, or sell user data. YouTube continues to serve the video, comments, and chat under [Google's Privacy Policy](https://policies.google.com/privacy). If a user selects the optional **Buy Me a Coffee** link, Chrome opens that site's page.

### Permissions

| Permission | Purpose |
| --- | --- |
| `storage` | Store extension settings, mute rules, and per-tab status. |
| `tabs` | Identify the current site, update the toolbar icon, and report the active tab's status in the popup. |
| `webNavigation` | Detect navigation within YouTube so the layout and tab status can update. |
| Access to `https://www.youtube.com/*` | Run the layout and word-mute features and read the YouTube player state. |

YCL's use of data complies with the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use), including its Limited Use requirements.

For privacy questions, contact the developer through [GitHub Issues](https://github.com/jev-devx/youtube-comment-layout/issues). Please avoid including private comments or chat content in a public issue.
