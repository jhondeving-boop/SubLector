# FM Subtitle Translator

> Real-time subtitle translation for your favorite learning platforms, with intelligent voice synthesis in Spanish.

Translate English subtitles to Spanish in real time across FrontendMasters, Scrimba, Udemy, Coursera, YouTube, and 20+ other platforms. Includes a customizable glossary, bilingual display mode, text-to-speech engine, and beautiful on-screen overlays.

## Features

- **Real-time translation** — Subtitles are translated instantly using Google Translate API as they appear
- **Bilingual mode** — Show original English above the Spanish translation
- **Intelligent overlay** — Customizable subtitle position, size, opacity, and theme (Glass, Netflix, High Contrast, Cyberpunk)
- **Text-to-speech** — Listen to translations with adjustable speed, pitch, and volume; auto-adapts to video playback speed
- **Custom glossary** — Define your own technical term mappings (e.g., _array_ → _arreglo_)
- **20+ supported platforms** — FrontendMasters, Udemy, Coursera, YouTube, Platzi, edX, LinkedIn Learning, Pluralsight, and more
- **Keyboard shortcuts** — Toggle translation, voice, and popup with customizable hotkeys
- **Smart detecion** — Automatically detects when a video starts or changes track

## Installation

### From Chrome Web Store

1. Go to the [Chrome Web Store link]()
2. Click **Add to Chrome**

### Manual installation (development)

1. Clone this repository:
   ```bash
   git clone https://github.com/yourusername/fm-subtitle-translator.git
   ```
2. Open Chrome and go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in the top right)
4. Click **Load unpacked** and select the `fm-subtitle-translator` folder
5. The extension icon should appear in your toolbar

## Usage

1. Navigate to any supported platform (e.g., FrontendMasters, Udemy)
2. Play a video with English subtitles enabled
3. Click the extension icon to configure:
   - Toggle automatic translation
   - Switch to bilingual mode
   - Activate voice narration
   - Customize the overlay appearance
   - Add custom terms to the glossary

### Keyboard shortcuts

| Shortcut | Action |
|----------|--------|
| `Ctrl+Shift+T` (Mac: `Cmd+Shift+T`) | Toggle translation on/off |
| `Ctrl+Shift+V` (Mac: `Cmd+Shift+V`) | Toggle voice on/off |
| `Ctrl+Shift+O` (Mac: `Cmd+Shift+O`) | Open control panel |

## Configuration

Click the extension icon to open the control panel:

| Tab | Settings |
|-----|----------|
| **Ajustes** | Translation toggle, bilingual mode, overlay, font size, position, theme, opacity |
| **Voz / Audio** | TTS toggle, voice selection, speed, volume, pitch (auto-syncs with video speed) |
| **Glosario** | Custom EN→ES term pairs with import/export |

All settings are persisted across sessions via `chrome.storage.sync`.

## Supported platforms

FrontendMasters · Scrimba · Udemy · Coursera · YouTube · Platzi · edX · LinkedIn Learning · Pluralsight · Codecademy · Khan Academy · egghead.io · Domestika · Skillshare · MasterClass · Laracasts · CodeSignal · LeetCode · freeCodeCamp · Microsoft Learn · MDN Web Docs · Twitch

## Contributing

Contributions are welcome! This is an open-source project and we'd love your help.

- **Report bugs** — Open an [issue](https://github.com/yourusername/fm-subtitle-translator/issues)
- **Suggest features** — Start a discussion or open a feature request
- **Submit PRs** — Fork the repo, create a branch, and open a pull request

### Development setup

```bash
git clone https://github.com/yourusername/fm-subtitle-translator.git
cd fm-subtitle-translator
```

No build step required — load the folder as an unpacked extension directly.

### Code style

- ES6 modules with IIFE patterns (Chrome extension compatible)
- Follow existing naming and formatting conventions in the codebase

## License

MIT — see [LICENSE](LICENSE)

---

<p align="center">
  Made with ❤️ for the Spanish-speaking developer community
</p>
