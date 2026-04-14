# EchoStream MVP (Chrome Extension, MV3)

EchoStream is a minimal Chrome extension that:
- extracts text from the current article page,
- uses Gemini to generate a narration-ready script (based on selected mode),
- uses browser-native Text-to-Speech (SpeechSynthesis) for playback.

## Files

- `manifest.json` - MV3 config
- `popup.html` - popup UI
- `popup.css` - popup styles
- `popup.js` - popup logic (Gemini + browser TTS pipeline)
- `content.js` - article extraction logic from current page

## User flow implemented

1. Open an article page
2. Click extension icon
3. See current page title
4. Choose mode:
   - Short Summary
   - Podcast Style
   - Full Length
5. Click **Generate Audio**
6. Extension extracts article text:
   - `article`
   - else `main`
   - else joins all `p` text
7. Gemini generates narration script based on selected mode
8. Browser SpeechSynthesis narrates script text
9. Playback controls are shown in popup

## Local setup

1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/).
2. Open Chrome and go to `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select this folder.
5. Open any article page, click EchoStream extension icon.
6. Paste Gemini API key in popup.
7. Select mode and click **Generate Audio**.

## Browser test guide (recommended)

### 1) Load extension cleanly

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and choose this project folder
4. Pin **EchoStream MVP** to the toolbar

### 2) Test on a real article page

Use pages that have substantial text and normal HTML structure (`article`, `main`, or many `p` tags), for example blog/news pages.

1. Open an article page
2. Click EchoStream icon
3. Confirm the popup shows the page title
4. Paste Gemini API key
5. Pick a mode (`short`, `podcast`, `full`)
6. Click **Generate Audio**

Expected:
- Script preview appears
- Speech controls appear
- Playback starts when pressing play

### 3) Quick validation checklist

- [ ] `short` mode produces a concise output
- [ ] `podcast` mode sounds conversational
- [ ] `full` mode is longer and detailed
- [ ] Clicking Generate twice refreshes script/audio correctly
- [ ] Reloading popup keeps API key (stored in local extension storage)

### 4) Negative tests (important)

- Open a nearly empty page (or image-only page): expect readable error message
- Open browser internal page (`chrome://...`): extension cannot read it; expect graceful failure
- Remove API key and click Generate: expect "Add your Gemini API key first."

### 5) Debug if something fails

1. In `chrome://extensions`, click **Inspect views** under EchoStream popup for popup logs
2. On target webpage, open DevTools Console for content script errors
3. Confirm internet access to:
   - `https://generativelanguage.googleapis.com`
4. Ensure site audio is not muted and your OS/browser output device is correct

### 6) Re-test after changes

After editing files:

1. Go to `chrome://extensions`
2. Click **Reload** on EchoStream
3. Refresh the target webpage tab once (important)
4. Re-open popup and repeat the test checklist

## Notes about API keys and architecture

### Current MVP (client-side)

- Article extraction runs in `content.js` (client-side).
- Gemini call runs in `popup.js` (client-side).
- Speech playback runs in `popup.js` using browser-native SpeechSynthesis.
- Gemini key is stored in Chrome local extension storage for convenience.

### What should move server-side later

- Gemini API calls (to avoid exposing key in client).
- Prompt shaping/rate limiting/logging.
- Caching generated scripts/audio.
- Access control and abuse prevention.

For production, move AI API calls to a backend proxy and keep secrets off the client.
