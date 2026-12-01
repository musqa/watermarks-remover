const $ = (id) => document.getElementById(id);
const drawings = {
  clean:
    '<path d="m6 15 9-10 5 5-9 10H8l-4-4zM10 11l5 5M14 20h7M3 5l1 2 2 1-2 1-1 2-1-2"/>',
  pen: '<path d="m4 17 12-12 3 3L7 20l-4 1zM14 7l3 3M14 21h7"/>',
  languages:
    '<path d="M2 5h12M8 3v2m3 0S10 12 3 15m2-7s2 5 7 7m1 5 5-12 5 12m-8-4h6"/>',
  text: '<path d="M3 5h18M3 10h13M3 15h18M3 20h11"/>',
  result: '<path d="M4 5h16M4 10h11m-11 5h5m5 1 3 3 5-7"/>',
  github:
    '<path d="M8 20c-4 1-4-2-5-3m13 5v-4c0-1-.3-1.6-.8-2 3.2-.3 5.8-1.5 5.8-6 0-1.2-.4-2.2-1.1-3 .2-.8.2-1.8-.2-2.9 0 0-1-.3-3.1 1.1a10 10 0 0 0-5.8 0C8.7 3.8 7.7 4.1 7.7 4.1c-.4 1.1-.4 2.1-.2 2.9a4.5 4.5 0 0 0-1.2 3c0 4.5 2.6 5.7 5.7 6-.4.4-.8 1.1-.8 2v4"/>',
  sliders:
    '<path d="M3 7h6m4 0h8M3 17h12m4 0h2"/><circle cx="11" cy="7" r="2"/><circle cx="17" cy="17" r="2"/>',
  shield:
    '<path d="m12 2 8 4v6c0 5-5 8-8 10-3-2-8-5-8-10V6z"/><path d="m8 12 3 3 5-6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M4 9h16M4 15h16"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  chevron: '<path d="m7 9 5 5 5-5"/>',
  layers: '<path d="m3 7 9-5 9 5-9 5zM3 12l9 5 9-5M3 17l9 5 9-5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  book: '<path d="M5 4h13v16H6a3 3 0 0 1 0-6h12M5 4v11m3-8h6"/>',
  briefcase:
    '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M8 7V4h8v3M2 12c6 4 14 4 20 0m-10 1v3"/>',
  swap: '<path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 3a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2"/>',
};
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-width": "1.65",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
    class: "icon",
  }))
    svg.setAttribute(k, v);
  svg.innerHTML = drawings[name];
  return svg;
}
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
for (const placeholder of document.querySelectorAll("i[data-icon]"))
  placeholder.replaceWith(icon(placeholder.dataset.icon));

const samples = [
  {
    title: "Team update",
    label: "English · Project email",
    icon: "mail",
    color: "",
    text: "Hi team,\n\nThe\u00a0revised field guide is ready for review. Please send your feed\u200bback on the photo\u00adgraphs by Friday.\n\nThanks,\nMara",
  },
  {
    title: "Editorial draft",
    label: "English · Copy editing",
    icon: "book",
    color: "paper",
    text: "The new exhibition open on Friday. Visitors can explore the first edition of the field guide and meets the team who made it.",
  },
  {
    title: "Client handoff",
    label: "German · Business note",
    icon: "briefcase",
    color: "field",
    text: "Guten Morgen,\n\nvielen Dank für Ihre Rückmeldung. Den aktualisierten Zeitplan für die Einführung finden Sie im Anhang. Bitte geben Sie uns bis Donnerstag Bescheid, ob der Termin für Sie passt.",
  },
];
const languages = {
  auto: "Detect language",
  en: "English",
  de: "German",
  fr: "French",
  es: "Spanish",
  it: "Italian",
  "en-gb": "English (UK)",
  "en-us": "English (US)",
};
const styles = {
  correct: "Corrections only",
  default: "Rephrase",
  business: "Business",
  casual: "Casual",
  academic: "Academic",
  simple: "Simple",
};
const options = {
  language: "auto",
  style: "correct",
  source: "auto",
  target: "de",
};
let config = { write: false, translate: false },
  configError = false,
  mode = "clean",
  revision = 0,
  timer,
  feedbackTimer;
let current = null,
  pending = false,
  failure = "",
  expanded = false;
const cache = new Map();

function flash(text) {
  clearTimeout(feedbackTimer);
  $("feedback").textContent = text;
  feedbackTimer = setTimeout(() => {
    $("feedback").textContent = "";
  }, 2800);
}
function payload() {
  const text = $("source").value;
  if (mode === "write")
    return { text, language: options.language, style: options.style };
  if (mode === "translate") {
    const request = { text, source: options.source, target: options.target };
    const context = $("translation-context").value;
    if (context.trim()) request.context = context;
    return request;
  }
  return { text };
}
function selectControl(id, label, entries) {
  const wrap = el("span", "select-wrap");
  const select = el("select");
  select.id = id === "source" ? "source-language" : id;
  select.setAttribute("aria-label", label);
  for (const [key, value] of entries) select.add(new Option(value, key));
  select.value = options[id];
  select.addEventListener("change", () => {
    options[id] = select.value;
    invalidate();
  });
  wrap.append(select, icon("chevron"));
  return wrap;
}
function controls() {
  $("context-panel").hidden = mode !== "translate";
  const src = $("source-settings"),
    dest = $("output-settings");
  src.replaceChildren();
  dest.replaceChildren();
  if (mode === "write") {
    src.append(
      selectControl(
        "language",
        "Writing language",
        ["auto", "en-gb", "en-us", "de"].map((k) => [k, languages[k]]),
      ),
    );
    dest.append(selectControl("style", "Writing edit", Object.entries(styles)));
  } else if (mode === "translate") {
    src.append(
      selectControl(
        "source",
        "Source language",
        ["auto", "en", "de", "fr", "es", "it"].map((k) => [k, languages[k]]),
      ),
    );
    dest.append(
      selectControl(
        "target",
        "Target language",
        ["de", "en-gb", "en-us", "fr", "es", "it"].map((k) => [
          k,
          languages[k],
        ]),
      ),
    );
    const swap = el("button", "tool square");
    swap.id = "swap";
    swap.title = "Swap languages";
    swap.setAttribute("aria-label", swap.title);
    swap.append(icon("swap"));
    swap.addEventListener("click", swapLanguages);
    dest.prepend(swap);
  }
  $("provider").replaceChildren(
    icon(mode === "clean" ? "shield" : "globe"),
    el("span", "", mode === "clean" ? "Local engine" : "DeepL API"),
  );
  $("output-title").textContent = {
    clean: "Cleaned text",
    write: "Revised text",
    translate: "Translation",
  }[mode];
  for (const k of ["clean", "write", "translate"])
    $("mode-" + k).setAttribute("aria-pressed", String(k === mode));
  $("run").textContent =
    mode === "write" ? "Submit to Write" : "Translate with DeepL";
}
function swapLanguages() {
  const from = (options.source === "auto" ? current?.detected : options.source)
    ?.toLowerCase()
    .split("-")[0];
  if (!["en", "de", "fr", "es", "it"].includes(from)) return;
  options.source = options.target.split("-")[0];
  options.target = from === "en" ? "en-gb" : from;
  if (current) $("source").value = current.text;
  clearContext();
  controls();
  invalidate();
}
function changedPassage(original, revised) {
  const left = Array.from(original),
    right = Array.from(revised);
  let start = 0,
    tail = 0;
  while (
    start < left.length &&
    start < right.length &&
    left[start] === right[start]
  )
    start++;
  while (
    start + tail < left.length &&
    start + tail < right.length &&
    left[left.length - tail - 1] === right[right.length - tail - 1]
  )
    tail++;
  return [
    left.slice(start, left.length - tail).join(""),
    right.slice(start, right.length - tail).join(""),
  ];
}
function drawDetails() {
  const box = $("change-list");
  box.replaceChildren();
  box.hidden = !expanded;
  $("changes").setAttribute("aria-expanded", String(expanded));
  if (!expanded || !current) return;
  if (mode === "clean") {
    for (const [group, counts] of Object.entries(current.summary || {})) {
      for (const [label, count] of Object.entries(counts)) {
        const row = el("div", "change-line");
        row.append(
          el("code", "", label),
          el(
            "span",
            "",
            (group === "removed" ? "Removed" : "Replaced") + " × " + count,
          ),
        );
        box.append(row);
      }
    }
  } else if (mode === "write") {
    const [before, after] = changedPassage($("source").value, current.text);
    for (const [name, value] of [
      ["Original passage", before],
      ["Revised passage", after],
    ]) {
      const row = el("div", "diff-part");
      row.append(el("strong", "", name), el("p", "", value || "(empty)"));
      box.append(row);
    }
  }
}
function blank(title, detail, graphic, setup = false) {
  $("empty-title").textContent = title;
  $("empty-detail").textContent = detail;
  $("empty-icon").replaceChildren(icon(graphic));
  $("connect").hidden = !setup;
}
function render() {
  const text = $("source").value,
    remote = mode !== "clean",
    allowed = !remote || config[mode];
  const count = Array.from(text).length;
  $("count").textContent =
    count.toLocaleString() + " character" + (count === 1 ? "" : "s");
  $("result").textContent = current?.text ?? "";
  $("result").hidden = !current;
  $("empty").hidden = Boolean(current);
  $("copy").disabled = !current || !current.text;
  $("download").disabled = !current;
  $("clear").disabled = !text;
  $("run").hidden = !remote;
  const sameLanguage =
    mode === "translate" && options.source === options.target.split("-")[0];
  $("run").disabled = !allowed || !text.trim() || pending || sameLanguage;
  const canReview =
    current &&
    ((mode === "clean" && current.changes > 0) ||
      (mode === "write" && current.text !== text));
  $("changes").hidden = !canReview;
  $("changes").firstChild.textContent = expanded
    ? "Hide changes"
    : "View changes";
  $("change-list").hidden = !expanded || !canReview;
  const swap = $("swap");
  if (swap)
    swap.disabled =
      options.source === "auto" &&
      !["en", "de", "fr", "es", "it"].includes(
        current?.detected?.toLowerCase(),
      );
  let status,
    detail,
    graphic = "check";
  if (failure) {
    status = "Request failed";
    detail = failure;
    graphic = "link";
    blank("Couldn’t finish this request", failure, "link");
  } else if (pending) {
    status = remote ? "Waiting for DeepL…" : "Cleaning text…";
    detail = remote
      ? "Your passage was submitted to DeepL."
      : "Processing on this device.";
    graphic = remote ? "globe" : "clean";
    blank(status, "The result will appear here.", graphic);
  } else if (remote && !allowed) {
    status = configError
      ? "Couldn’t read API configuration"
      : "DeepL connection needed";
    detail = "You can edit your draft before connecting an API account.";
    graphic = "link";
    blank(
      "Connect DeepL to use " + (mode === "write" ? "Write" : "Translate"),
      configError
        ? "Reload the editor to check the local server."
        : "The local server needs an API key with access to this feature.",
      "link",
      true,
    );
  } else if (current) {
    if (mode === "clean") {
      status = current.changes
        ? current.changes +
          " formatting change" +
          (current.changes === 1 ? "" : "s")
        : "No formatting changes";
      detail = "Processed on this device with the original Unicode cleaner.";
    } else {
      status = mode === "write" ? "Revision ready" : "Translation ready";
      const detected = current.detected?.toLowerCase();
      detail =
        detected && languages[detected]
          ? "Source language: " + languages[detected] + "."
          : "Processed by DeepL.";
    }
  } else {
    status =
      mode === "clean"
        ? "Local cleanup"
        : sameLanguage
          ? "Choose a different target language"
          : "Ready to submit";
    detail =
      mode === "clean"
        ? "Formatting is cleaned as you type."
        : "Only submitting sends your passage to DeepL.";
    graphic = mode === "clean" ? "shield" : "globe";
    blank(
      mode === "clean"
        ? "Your cleaned text appears here"
        : mode === "write"
          ? "Your revision appears here"
          : "Your translation appears here",
      mode === "clean"
        ? "Type a passage or choose a sample."
        : sameLanguage
          ? "Select different source and target languages."
          : "Review the settings and submit your passage.",
      mode === "clean" ? "text" : mode === "write" ? "pen" : "languages",
    );
  }
  $("status").textContent = status;
  $("processing-info").textContent = detail;
  $("status-icon").replaceChildren(icon(graphic));
  $("connection-state").textContent = configError
    ? "The editor could not read the local configuration."
    : config.write
      ? "A key is configured. DeepL checks plan access on submission."
      : config.translate
        ? "A translation key is configured. This key is ineligible for Write."
        : "No DeepL API key is configured.";
  drawDetails();
}
function invalidate(immediate = false) {
  clearTimeout(timer);
  revision++;
  pending = false;
  failure = "";
  expanded = false;
  const params = payload(),
    cached = cache.get(mode);
  current =
    cached && cached.key === JSON.stringify(params) ? cached.result : null;
  render();
  if (mode === "clean" && !current && params.text) {
    if (immediate) submit();
    else timer = setTimeout(submit, 170);
  }
}
async function submit() {
  if (
    !$("source").value ||
    (mode !== "clean" && (pending || $("run").disabled))
  )
    return;
  const token = ++revision,
    params = payload(),
    task = mode;
  pending = true;
  failure = "";
  current = null;
  expanded = false;
  render();
  try {
    const response = await fetch("/api/" + task, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(
        data.error || "The local server could not process the request.",
      );
    if (typeof data.text !== "string")
      throw new Error("The result was unreadable. Please retry.");
    if (token !== revision) return;
    current = data;
    cache.set(task, { key: JSON.stringify(params), result: data });
  } catch (error) {
    if (token !== revision) return;
    failure =
      error instanceof TypeError
        ? "Could not reach the local server."
        : error.message;
  }
  if (token === revision) {
    pending = false;
    render();
  }
}
for (const key of ["clean", "write", "translate"]) {
  $("mode-" + key).addEventListener("click", () => {
    if (mode === key) return;
    mode = key;
    controls();
    invalidate();
  });
}
$("changes").addEventListener("click", () => {
  expanded = !expanded;
  render();
});
$("source").addEventListener("input", () => invalidate());
function clearContext() {
  $("translation-context").value = "";
  $("context-heading").textContent = "Translation context (optional)";
  $("context-panel").open = false;
}
$("translation-context").addEventListener("input", () => {
  $("context-heading").textContent = $("translation-context").value.trim()
    ? "Translation context attached"
    : "Translation context (optional)";
  invalidate();
});
$("run").addEventListener("click", submit);
$("clear").addEventListener("click", () => {
  clearContext();
  $("source").value = "";
  cache.clear();
  invalidate();
  $("source").focus();
});
$("copy").addEventListener("click", async () => {
  if (!current) return;
  try {
    await navigator.clipboard.writeText(current.text);
    flash("Result copied.");
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("result"));
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    flash("Result selected. Use your keyboard to copy.");
  }
});
$("download").addEventListener("click", () => {
  if (!current) return;
  const url = URL.createObjectURL(
    new Blob([current.text], { type: "text/plain;charset=utf-8" }),
  );
  const link = el("a");
  link.href = url;
  link.download = "folio-" + mode + ".txt";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
for (const sample of samples) {
  const button = el("button", "sample"),
    tile = el("span", "sample-icon " + sample.color),
    caption = el("span");
  tile.append(icon(sample.icon));
  caption.append(el("strong", "", sample.title), el("small", "", sample.label));
  button.append(tile, caption);
  button.addEventListener("click", () => {
    $("source").value = sample.text;
    clearContext();
    invalidate(true);
    $("source").focus();
    flash(sample.title + " loaded.");
  });
  $("samples").append(button);
}
const dialog = $("setup-dialog");
for (const id of ["api-setup", "connect"])
  $(id).addEventListener("click", () => dialog.showModal());
$("close-setup").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  const box = dialog.getBoundingClientRect();
  if (
    event.target === dialog &&
    (event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom)
  )
    dialog.close();
});

$("source").value = samples[0].text;
controls();
invalidate(true);
try {
  const response = await fetch("/api/config");
  if (!response.ok) throw new Error();
  config = await response.json();
} catch {
  configError = true;
}
render();
