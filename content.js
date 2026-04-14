chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "GET_ARTICLE_TEXT") {
    return;
  }

  try {
    const title = (document.title || "").trim();
    const text = extractArticleText();

    if (!text) {
      sendResponse({ ok: false, error: "No readable text found on this page." });
      return;
    }

    sendResponse({ ok: true, title, text });
  } catch (error) {
    sendResponse({ ok: false, error: error.message || "Article extraction failed." });
  }
});

function extractArticleText() {
  const fromArticle = getTextFromSelector("article");
  if (fromArticle) {
    return fromArticle;
  }

  const fromMain = getTextFromSelector("main");
  if (fromMain) {
    return fromMain;
  }

  const paragraphs = Array.from(document.querySelectorAll("p"))
    .map((node) => normalizeText(node.innerText))
    .filter((text) => text.length > 40);

  return normalizeText(paragraphs.join("\n\n"));
}

function getTextFromSelector(selector) {
  const node = document.querySelector(selector);
  if (!node) {
    return "";
  }
  return normalizeText(node.innerText);
}

function normalizeText(text) {
  return (text || "").replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
