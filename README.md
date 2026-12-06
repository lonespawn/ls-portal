<div align="center">

<img src="logo.png" width="88" alt="LS Portal logo">

# LS Portal

**A web companion for [LS AI Studio](https://github.com/lonespawn/ls-ai-studio).**
Connect your phone, tablet, or another computer to your local LS AI Studio workspace.

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Static site](https://img.shields.io/badge/site-static-success)

[Open the portal](https://lonespawn.github.io/ls-portal/) ·
[Browse downloads](https://lonespawn.github.io/ls-portal/releases.html)

</div>

## Overview

LS Portal is a static website: there is no server, account, or cloud storage. Pair a device with LS AI Studio to use your computer's models, notes, search, and Workspace over your local network.

### Features

- Chat with models running on your computer.
- Access notes, Workspace, and search from a paired device.
- Pair by entering a code or scanning a QR code.
- Use light or dark theme.
- Keep sessions temporary; device communication is direct and uses WebRTC.

## Screenshots

<div align="center">
  <img src="screenshots/home.png" width="32%" alt="LS Portal pairing page">
  <img src="screenshots/chat.png" width="32%" alt="Chat running in LS Portal">
  <img src="screenshots/reverselab.png" width="32%" alt="ReverseLab in LS AI Studio">
  <p><em>Portal pairing · Chat · LS AI Studio ReverseLab</em></p>
</div>

## Getting started

Open the [hosted portal](https://lonespawn.github.io/ls-portal/) or serve this folder as a static website. In LS AI Studio, open **Phone link → Add a device**, then scan the QR code or enter the pairing code in the portal. Send the reply code back to LS AI Studio to connect.

Both devices should be on the same Wi-Fi network or hotspot.

## Add a download

Downloads are a manually maintained list; the page does not fetch GitHub releases. Edit `downloads-data.js` and add an entry to `window.LS_DOWNLOADS`:

```js
window.LS_DOWNLOADS = [
  {
    application: "LS AI Studio",
    version: "1.6.0",
    filetype: "Windows installer (.exe)",
    description: "Optional details about this download.",
    link: "downloads/LS-AI-Studio-Setup.exe"
  }
];
```

Set `application`, `version`, and `filetype` to the details you want displayed. `description` is optional. The `link` can point to a file in the `downloads/` folder or to a hosted file URL. Add additional objects separated by commas.

## Project files

| File or folder | Purpose |
| --- | --- |
| `index.html` | Portal entry point |
| `app.js` | Portal interface and pairing behavior |
| `releases.html` | Downloads page |
| `downloads-data.js` | Manually maintained download entries |
| `downloads/` | Optional location for downloadable files |
| `screenshots/` | README screenshots |
| `links.js` | External project links |

## Publish

The site can be hosted on any static web host. To publish with GitHub Pages:

1. Push the site files to the repository.
2. In repository settings, choose **Pages** and select **GitHub Actions** as the source.
3. The included workflow publishes the site on pushes to the configured branch.

## License

This project is available under the MIT License. See [LICENSE](LICENSE).
