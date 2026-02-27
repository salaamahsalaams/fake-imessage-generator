# Fake iMessage Story Generator

Generate fake iMessage conversations with animations, sound effects, and video export. Built for creating Instagram Reels / TikTok content at 1080x1920 (9:16).

## Features

- Sent & received text messages with iMessage-style bubbles
- Image and animated GIF support
- Typing indicator with sound effects
- iMessage send/receive sound effects
- Light / dark mode, blue (iMessage) / green (SMS) bubble colors
- Spring animation for message entry
- Download as `.webm` video with audio
- Adjustable playback speed (0.5x – 3x)
- Drag-and-drop message reordering

## Running Locally

This is a static site — no build step or npm required. You just need a local HTTP server (opening `index.html` directly via `file://` won't work because of audio loading and Web API restrictions).

### Option 1: Python (pre-installed on most systems)

```bash
# Python 3
cd "Fake Text"
python -m http.server 8000

# Python 2
python -SimpleHTTPServer 8000
```

Then open **http://localhost:8000**

### Option 2: Node.js

```bash
# Install serve globally (one time)
npm install -g serve

# Run
cd "Fake Text"
serve .
```

### Option 3: VS Code

Install the **Live Server** extension, then right-click `index.html` → **Open with Live Server**.

## Browser Requirements

- **Chrome 94+** or **Edge 94+** required for video download (uses WebCodecs API)
- GIF animation uses the ImageDecoder API (same browser requirement)
- Preview playback works in any modern browser
