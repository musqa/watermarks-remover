const byId = (id) => document.getElementById(id);
const source = byId("source");
const result = byId("result");
const showMarkers = byId("show-markers");
const status = byId("status");
const copy = byId("copy");
const download = byId("download");
const selection = byId("selection");

const example =
  "Guten Morgen,\n\ndie\u00a0Unterlagen für Freitag sind fertig. Danke für die Rück\u200bmeldung zum Pro\u00adjektplan.\n\nViele Grüße\nMara";
const badges = new Map([
  ["U+00A0", "no-break space"],
  ["U+200B", "zero-width space"],
  ["U+00AD", "soft hyphen"],
  ["U+FEFF", "byte order mark"],
  ["U+2060", "word joiner"],
  ["U+200C", "non-joiner"],
  ["U+200D", "joiner"],
  ["U+202F", "narrow no-break space"],
]);
const countText = (n) => n.toLocaleString("en-US");
const characters = (value) => {
  const count = Array.from(value).length;
  return countText(count) + (count === 1 ? " character" : " characters");
};

let report = null;
let selected = -1;
let revision = 0;
let debounce;
let request;
let isExample = true;
let toastTimer;
let toolsReady = false;
let toolsLoading = false;

function notify(message) {
  clearTimeout(toastTimer);
  byId("feedback").textContent = message;
  toastTimer = setTimeout(() => {
    byId("feedback").textContent = "";
  }, 3000);
}

function markerDescription(marker) {
  const name = marker.label.toLowerCase();
  const action =
    marker.after === " "
      ? "replaced with a regular space"
      : marker.after
        ? "replaced with “" + marker.after + "”"
        : "removed";
  return name + " (" + marker.codepoint + "), " + action;
}

function selectMarker(index, focusSource = true) {
  if (!report || !showMarkers.checked || !report.markers.length) return;
  const markers = report.markers;
  const previous = result.querySelector(".marker.selected");
  if (previous) {
    previous.classList.remove("selected");
    previous.tabIndex = -1;
  }
  selected = (index + markers.length) % markers.length;
  const button = byId("mark-" + selected);
  const first = byId("mark-0");
  if (first && selected !== 0) first.tabIndex = -1;
  button.classList.add("selected");
  button.tabIndex = 0;
  const marker = markers[selected];
  const lines = source.value.slice(0, marker.start).split("\n");
  byId("selection-detail").textContent =
    "Change " +
    countText(selected + 1) +
    " of " +
    countText(report.changes) +
    " · " +
    markerDescription(marker) +
    " · line " +
    countText(lines.length) +
    ", column " +
    countText(Array.from(lines.at(-1)).length + 1);
  selection.hidden = false;
  byId("previous").disabled = byId("next").disabled = markers.length === 1;
  if (focusSource) source.focus({ preventScroll: true });
  source.setSelectionRange(marker.start, marker.end);
  button.scrollIntoView({ block: "nearest", inline: "nearest" });
}

function render() {
  result.replaceChildren();
  selected = -1;
  selection.hidden = true;
  byId("legend").hidden = !report?.markers.length || !showMarkers.checked;
  byId("result-count").textContent = report ? characters(report.text) : "";
  copy.disabled = download.disabled = !report;
  result.classList.toggle("empty", !report);
  if (!report) {
    result.textContent = source.value
      ? ""
      : "Your clean copy will appear here.";
    return;
  }
  if (!showMarkers.checked || !report.markers.length) {
    result.textContent = report.text;
    return;
  }
  const fragment = document.createDocumentFragment();
  let cursor = 0;
  let offset = 0;
  for (const [index, marker] of report.markers.entries()) {
    // Source and browser selection offsets both count UTF-16 code units.
    const position = marker.start + offset;
    fragment.append(report.text.slice(cursor, position));
    const button = document.createElement("button");
    button.type = "button";
    button.id = "mark-" + index;
    button.className = "marker " + marker.action;
    button.dataset.badge = badges.get(marker.codepoint) ?? marker.codepoint;
    button.tabIndex = index === 0 ? 0 : -1;
    button.title = markerDescription(marker);
    button.setAttribute(
      "aria-label",
      "Find change " + (index + 1) + " in the original: " + button.title,
    );
    button.addEventListener("click", () => selectMarker(index));
    button.addEventListener("keydown", (event) => {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      selectMarker(index + (event.key === "ArrowRight" ? 1 : -1), false);
      byId("mark-" + selected).focus();
    });
    fragment.append(button);
    cursor = position;
    offset += marker.after.length - (marker.end - marker.start);
  }
  fragment.append(report.text.slice(cursor));
  result.append(fragment);
}

async function clean(version, text) {
  const controller = new AbortController();
  request = controller;
  try {
    const response = await fetch("/api/clean", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });
    const data = await response.json();
    if (version !== revision) return;
    if (!response.ok)
      throw new Error(data.error || "Could not clean this text.");
    report = data;
    render();
    let message = data.changes
      ? countText(data.changes) +
        (data.changes === 1 ? " formatting change" : " formatting changes")
      : "No formatting changes";
    if (data.markers_truncated)
      message +=
        " · First " +
        countText(data.markers.length) +
        " marked. Copy and download include every change.";
    if (!data.text) message += " · The clean copy is empty.";
    status.textContent = message;
  } catch (error) {
    if (version === revision && error.name !== "AbortError") {
      status.textContent =
        error.message === "Failed to fetch"
          ? "Could not reach Folio. Check the local server and try again."
          : error.message;
      byId("retry").hidden = false;
    }
  } finally {
    if (request === controller) request = null;
  }
}

function update(delay = 160) {
  clearTimeout(debounce);
  request?.abort();
  const version = ++revision;
  const text = source.value;
  report = null;
  byId("retry").hidden = true;
  byId("source-count").textContent = characters(text);
  byId("origin-label").hidden = !isExample;
  byId("example").hidden = Boolean(text);
  byId("clear").disabled = !text;
  render();
  status.textContent = text ? "Checking formatting…" : "Ready for text";
  if (text) debounce = setTimeout(() => clean(version, text), delay);
}

source.addEventListener("input", () => {
  isExample = false;
  update();
});
byId("retry").addEventListener("click", () => update(0));
byId("example").addEventListener("click", () => {
  source.value = example;
  isExample = true;
  update(0);
});
byId("clear").addEventListener("click", () => {
  source.value = "";
  isExample = false;
  update();
  source.focus();
});
showMarkers.addEventListener("change", render);
byId("previous").addEventListener("click", () => selectMarker(selected - 1));
byId("next").addEventListener("click", () => selectMarker(selected + 1));
copy.addEventListener("click", async () => {
  if (!report) return;
  try {
    await navigator.clipboard.writeText(report.text);
    notify("Clean text copied");
  } catch {
    notify("Clipboard unavailable. Use Download to save the clean text.");
  }
});
download.addEventListener("click", () => {
  if (!report) return;
  const url = URL.createObjectURL(
    new Blob([report.text], { type: "text/plain;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "folio-clean.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
});

async function navigate() {
  const files = location.hash === "#files";
  byId("text-view").hidden = files;
  byId("files-view").hidden = !files;
  byId(files ? "nav-text" : "nav-files").removeAttribute("aria-current");
  byId(files ? "nav-files" : "nav-text").setAttribute("aria-current", "page");
  document.title = "Folio · " + (files ? "File tools" : "Text cleanup");
  if (!files || toolsReady || toolsLoading) return;
  toolsLoading = true;
  const panel = byId("files-panel");
  try {
    const { initTools } = await import("/tools.js");
    panel.replaceChildren();
    await initTools(panel);
    toolsReady = true;
  } catch {
    const retry = document.createElement("button");
    retry.className = "quiet";
    retry.textContent = "Retry";
    retry.addEventListener("click", navigate);
    panel.replaceChildren("Could not load file tools. ", retry);
  } finally {
    toolsLoading = false;
  }
}

const guide = byId("guide-dialog");
byId("guide").addEventListener("click", () => guide.showModal());
byId("close-guide").addEventListener("click", () => guide.close());
guide.addEventListener("click", (event) => {
  if (event.target === guide) guide.close();
});
window.addEventListener("hashchange", navigate);
source.value = example;
update(0);
navigate();
