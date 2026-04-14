const pageTitleEl = document.getElementById("page-title");
const modeEl = document.getElementById("mode");
const keyEl = document.getElementById("api-key");
const generateBtn = document.getElementById("generate-btn");
const loadingEl = document.getElementById("loading");
const errorEl = document.getElementById("error");
const scriptSectionEl = document.getElementById("script-section");
const scriptPreviewEl = document.getElementById("script-preview");
const audioSectionEl = document.getElementById("audio-section");
const audioContainerEl = document.getElementById("audio-container");

let currentUtterance = null;
let currentScriptText = "";
let speechStartTime = 0;
let speechDuration = 0;
let isPaused = false;

const MODE_INSTRUCTIONS = {
  short:
    "Create a concise 1-2 minute narration-friendly summary with clear transitions.",
  podcast:
    "Create an engaging conversational podcast-style script with a warm tone and smooth flow. Keep it around 3-5 minutes.",
  full:
    "Create a full-length narration-ready script that preserves key detail and context while staying natural when spoken."
};

initPopup();

generateBtn.addEventListener("click", async () => {
  try {
    setLoading(true);
    clearError();
    hideOutput();

    const geminiKey = keyEl.value.trim();
    if (!geminiKey) {
      throw new Error("Add your Groq API key first.");
    }

    await chrome.storage.local.set({ groqApiKey: geminiKey });

    const activeTab = await getActiveTab();
    if (!activeTab?.id) {
      throw new Error("No active tab found.");
    }

    const pageData = await getArticleFromTab(activeTab.id);
    if (!pageData?.text) {
      throw new Error("Could not extract article text from this page.");
    }

    const script = await generateScriptWithGroq({
      apiKey: geminiKey,
      mode: modeEl.value,
      pageTitle: pageData.title || activeTab.title || "Untitled page",
      articleText: pageData.text
    });

    scriptPreviewEl.textContent = script;
    scriptSectionEl.classList.remove("hidden");

    renderSpeechControls(script);
    audioSectionEl.classList.remove("hidden");
  } catch (error) {
    showError(error.message || "Something went wrong.");
  } finally {
    setLoading(false);
  }
});

async function initPopup() {
  const stored = await chrome.storage.local.get(["groqApiKey"]);
  if (stored.groqApiKey) {
    keyEl.value = stored.groqApiKey;
  }

  try {
    const activeTab = await getActiveTab();
    pageTitleEl.textContent = activeTab?.title || "No page title found";
  } catch (_error) {
    pageTitleEl.textContent = "Unable to read page title";
  }
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

async function getArticleFromTab(tabId) {
  let response;

  try {
    response = await chrome.tabs.sendMessage(tabId, { type: "GET_ARTICLE_TEXT" });
  } catch (error) {
    const msg = error?.message || "";
    const missingReceiver = /Receiving end does not exist|Could not establish connection/i.test(msg);

    if (!missingReceiver) {
      throw error;
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["content.js"]
      });
      response = await chrome.tabs.sendMessage(tabId, { type: "GET_ARTICLE_TEXT" });
    } catch (_injectError) {
      throw new Error(
        "Cannot access this tab yet. Refresh the page once, then click Generate Audio again."
      );
    }
  }

  if (!response?.ok) {
    throw new Error(response?.error || "Failed to extract readable text from this page.");
  }

  return response;
}

async function generateScriptWithGroq({ apiKey, mode, pageTitle, articleText }) {
  const prompt = [
    "You are writing narration scripts for text-to-speech.",
    `Mode: ${mode}`,
    `Instruction: ${MODE_INSTRUCTIONS[mode] || MODE_INSTRUCTIONS.short}`,
    `Page Title: ${pageTitle}`,
    "Return only plain narration text. Do not include headings, markdown, or notes.",
    "",
    "Article text:",
    articleText.slice(0, 15000)
  ].join("\n");

  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "llama-3.3-70b-versatile",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.7,
      max_tokens: 2000
    })
  });

  const data = await response.json();
  if (!response.ok) {
    const message = data?.error?.message || "Groq request failed.";
    throw new Error(`Groq error: ${message}`);
  }

  const script = data?.choices?.[0]?.message?.content?.trim();
  if (!script) {
    throw new Error("Groq returned an empty script.");
  }

  return script;
}

function renderSpeechControls(scriptText) {
  currentScriptText = scriptText;
  audioContainerEl.innerHTML = "";

  const playerDiv = document.createElement("div");
  playerDiv.className = "audio-player";

  const controlsRow = document.createElement("div");
  controlsRow.className = "audio-controls";

  const playPauseBtn = document.createElement("button");
  playPauseBtn.textContent = "▶ Play";
  playPauseBtn.addEventListener("click", () => togglePlayPause(scriptText, playPauseBtn));

  const skipBackBtn = document.createElement("button");
  skipBackBtn.textContent = "⏮ -10s";
  skipBackBtn.className = "audio-secondary-button";
  skipBackBtn.addEventListener("click", () => skipBack(scriptText));

  const skipForwardBtn = document.createElement("button");
  skipForwardBtn.textContent = "+10s ⏭";
  skipForwardBtn.className = "audio-secondary-button";
  skipForwardBtn.addEventListener("click", () => skipForward(scriptText));

  const timeDisplay = document.createElement("span");
  timeDisplay.textContent = "0:00 / 0:00";
  timeDisplay.className = "audio-time";

  controlsRow.appendChild(playPauseBtn);
  controlsRow.appendChild(skipBackBtn);
  controlsRow.appendChild(skipForwardBtn);
  controlsRow.appendChild(timeDisplay);

  const progressContainer = document.createElement("div");
  progressContainer.className = "audio-progress";

  const progressSlider = document.createElement("input");
  progressSlider.type = "range";
  progressSlider.min = "0";
  progressSlider.max = "100";
  progressSlider.value = "0";
  progressSlider.setAttribute("aria-label", "Audio progress");
  progressSlider.addEventListener("input", () => {
    if (window.speechSynthesis.speaking || window.speechSynthesis.paused) {
      seekToPosition(scriptText, progressSlider, playPauseBtn);
    }
  });

  progressContainer.appendChild(progressSlider);

  playerDiv.appendChild(controlsRow);
  playerDiv.appendChild(progressContainer);

  audioContainerEl.appendChild(playerDiv);

  window.audioPlayerUI = {
    playPauseBtn,
    progressSlider,
    timeDisplay
  };
}

function togglePlayPause(scriptText, playPauseBtn) {
  try {
    clearError();
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      isPaused = true;
      playPauseBtn.textContent = "▶ Resume";
    } else if (isPaused && currentUtterance) {
      window.speechSynthesis.resume();
      isPaused = false;
      playPauseBtn.textContent = "⏸ Pause";
    } else {
      speakScript(scriptText);
      playPauseBtn.textContent = "⏸ Pause";
    }
  } catch (error) {
    showError(error.message || "Unable to control playback.");
  }
}

function skipBack(scriptText) {
  try {
    if (!currentUtterance) return;
    const elapsed = Date.now() - speechStartTime;
    const skipTo = Math.max(0, elapsed - 10000);
    seekToPercentage(scriptText, (skipTo / speechDuration) * 100, true);
  } catch (error) {
    showError(error.message || "Unable to skip.");
  }
}

function skipForward(scriptText) {
  try {
    if (!currentUtterance) return;
    const elapsed = Date.now() - speechStartTime;
    const skipTo = Math.min(speechDuration, elapsed + 10000);
    seekToPercentage(scriptText, (skipTo / speechDuration) * 100, true);
  } catch (error) {
    showError(error.message || "Unable to skip.");
  }
}

function seekToPosition(scriptText, slider, shouldResume = true) {
  try {
    seekToPercentage(scriptText, parseFloat(slider.value), shouldResume);
  } catch (error) {
    showError(error.message || "Unable to seek.");
  }
}

function seekToPercentage(scriptText, percentage, shouldResume = true) {
  if (!scriptText) return;

  window.speechSynthesis.cancel();
  isPaused = false;

  const clampedPercentage = Math.max(0, Math.min(100, percentage));
  const position = Math.floor((clampedPercentage / 100) * scriptText.length);
  const remainingText = scriptText.slice(position).trim();

  if (!remainingText) {
    stopSpeech();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(remainingText.slice(0, 10000));
  utterance.rate = 1;
  utterance.pitch = 1;
  utterance.volume = 1;

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice = voices.find((v) => /en(-|_)?(US|GB)/i.test(v.lang)) || voices[0];
  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  const offsetTime = (clampedPercentage / 100) * speechDuration;
  speechStartTime = Date.now() - offsetTime;

  setupUtteranceEvents(utterance);
  currentUtterance = utterance;

  window.speechSynthesis.speak(utterance);

  if (!shouldResume) {
    window.speechSynthesis.pause();
    isPaused = true;
  }
}

function setupUtteranceEvents(utterance) {
  utterance.onboundary = () => updateProgressBar();
  utterance.onend = () => {
    currentUtterance = null;
    isPaused = false;
    if (window.audioPlayerUI?.playPauseBtn) {
      window.audioPlayerUI.playPauseBtn.textContent = "▶ Play";
    }
    if (window.audioPlayerUI?.progressSlider) {
      window.audioPlayerUI.progressSlider.value = 100;
    }
    if (window.audioPlayerUI?.timeDisplay) {
      window.audioPlayerUI.timeDisplay.textContent = formatTime(speechDuration / 1000) + " / " + formatTime(speechDuration / 1000);
    }
  };
}

function speakScript(scriptText) {
  if (!("speechSynthesis" in window)) {
    throw new Error("This browser does not support SpeechSynthesis.");
  }

  stopSpeech();

  const utterance = new SpeechSynthesisUtterance(scriptText.slice(0, 10000));
  utterance.rate = 1;
  utterance.pitch = 1;
  utterance.volume = 1;

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice = voices.find((v) => /en(-|_)?(US|GB)/i.test(v.lang)) || voices[0];
  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  currentUtterance = utterance;
  speechStartTime = Date.now();
  speechDuration = estimateSpeechDuration(scriptText);

  setupUtteranceEvents(utterance);

  window.speechSynthesis.speak(utterance);

  if (window.audioPlayerUI?.playPauseBtn) {
    window.audioPlayerUI.playPauseBtn.textContent = "⏸ Pause";
  }
}

function updateProgressBar() {
  if (!speechDuration || !window.audioPlayerUI) return;

  const elapsed = Date.now() - speechStartTime;
  const percentage = Math.min(100, (elapsed / speechDuration) * 100);

  if (window.audioPlayerUI.progressSlider) {
    window.audioPlayerUI.progressSlider.value = percentage;
  }

  if (window.audioPlayerUI.timeDisplay) {
    window.audioPlayerUI.timeDisplay.textContent = `${formatTime(elapsed / 1000)} / ${formatTime(
      speechDuration / 1000
    )}`;
  }

  if (percentage < 100) {
    requestAnimationFrame(updateProgressBar);
  }
}

function estimateSpeechDuration(scriptText) {
  const words = (scriptText || "").trim().split(/\s+/).filter(Boolean).length;
  const wordsPerMinute = 165;
  return Math.max(3000, (words / wordsPerMinute) * 60 * 1000);
}

function formatTime(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safeSeconds / 60);
  const secs = safeSeconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function stopSpeech() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    currentUtterance = null;
    isPaused = false;
    speechStartTime = 0;
    speechDuration = 0;
    currentScriptText = "";
    if (window.audioPlayerUI?.playPauseBtn) {
      window.audioPlayerUI.playPauseBtn.textContent = "▶ Play";
    }
  }
}

function setLoading(isLoading) {
  generateBtn.disabled = isLoading;
  loadingEl.classList.toggle("hidden", !isLoading);
}

function showError(message) {
  errorEl.textContent = message;
  errorEl.classList.remove("hidden");
}

function clearError() {
  errorEl.textContent = "";
  errorEl.classList.add("hidden");
}

function hideOutput() {
  scriptSectionEl.classList.add("hidden");
  audioSectionEl.classList.add("hidden");
  scriptPreviewEl.textContent = "";
  audioContainerEl.innerHTML = "";
  currentUtterance = null;
  currentScriptText = "";
  speechStartTime = 0;
  speechDuration = 0;
  isPaused = false;
}
