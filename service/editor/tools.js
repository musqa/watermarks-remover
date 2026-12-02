const actions = {
  inspect: {
    title: "Inspect contents",
    run: "Inspect",
    help: "Read formatting and metadata findings. Images also run through any configured image scorer.",
  },
  clean: {
    title: "Clean a copy",
    run: "Clean",
    help: "Download a separate copy. Plain text uses the configured rewrite strategy, which may call a remote model. For formatting alone, use Text cleanup.",
  },
  detect: {
    title: "Check for watermarks",
    run: "Check for watermarks",
    help: "Run the configured detectors. Remote detector services can receive your input. Availability and coverage vary by format.",
  },
  watermark: {
    title: "Generate marked text",
    run: "Generate text",
    help: "Generate text from a prompt with the service’s configured watermark generator. The generator can run locally or on a separate server.",
  },
};

const toolGroups = {
  tools: "File utilities",
  pixel_backends: "Image and video processing",
  scorers: "Scoring",
  text_detectors: "Text detectors",
  text_generators: "Text generators",
  harnesses: "Research tools",
};

function node(tag, className = "", text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function control(tag, id, type) {
  const input = node(tag);
  input.id = id;
  if (type) input.type = type;
  return input;
}

function select(id, choices) {
  const menu = control("select", id);
  for (const [value, label] of choices) menu.add(new Option(label, value));
  return menu;
}

function field(label, input) {
  const wrap = node("div", "ft-field");
  const title = node("label", "", label);
  title.htmlFor = input.id;
  wrap.append(title, input);
  return wrap;
}

function button(label, id) {
  const result = node("button", "ft-button", label);
  result.type = "button";
  if (id) result.id = id;
  return result;
}

function disclosure(title) {
  const details = node("details", "ft-details");
  details.append(node("summary", "", title));
  return details;
}

function fileSize(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KiB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MiB";
}

function optionsFor(action) {
  const area = node("div", "ft-settings");
  const get = {};
  const register = (key, label, input, read = () => input.value) => {
    area.append(field(label, input));
    get[key] = read;
  };
  const dropdown = (key, label, choices) =>
    register(key, label, select("tool-" + key, choices));
  const boolean = (key, label, initial = false) => {
    const input = control("input", "tool-" + key, "checkbox");
    input.checked = initial;
    const labelNode = node("label", "ft-check");
    labelNode.append(input, document.createTextNode(label));
    area.append(labelNode);
    get[key] = () => (input.checked === initial ? undefined : input.checked);
  };
  const text = (key, label, placeholder) => {
    const input = control("input", "tool-" + key, "text");
    input.placeholder = placeholder;
    register(key, label, input, () => input.value.trim());
  };
  const number = (key, label, min, max, step) => {
    const input = control("input", "tool-" + key, "number");
    if (min !== null) input.min = min;
    if (max !== null) input.max = max;
    input.step = step;
    register(key, label, input, () =>
      input.value === "" ? undefined : input.valueAsNumber,
    );
  };
  const group = (name) => area.append(node("h4", "", name));

  if (action === "inspect") {
    boolean(
      "detect",
      "Include text watermark detectors (may contact configured services)",
    );
  }
  if (action === "clean") {
    group("Images and media");
    dropdown("metadata", "Metadata handling", [
      ["", "Service default"],
      ["keep", "Keep unrelated metadata"],
      ["strip", "Strip all supported metadata"],
    ]);
    dropdown("remove_pixel", "Pixel processing", [
      ["", "Keep original pixels"],
      ["ctrlregen", "CtrlRegen"],
      ["diffusion", "Diffusion purification"],
    ]);
    boolean("remove_audio_watermark", "Re-encode audio for watermark removal");
    group("Documents");
    dropdown("deep_images", "Embedded images", [
      ["", "Service default"],
      ["never", "Skip"],
      ["lossless", "Lossless only"],
      ["auto", "Automatic"],
      ["always", "Always process"],
    ]);
    dropdown("clean_attachments", "PDF attachments", [
      ["", "Service default"],
      ["never", "Skip"],
      ["auto", "Automatic"],
      ["always", "Always process"],
    ]);
    dropdown("also_layer_a_text", "Clean embedded and rewritten text", [
      ["", "Service default"],
      ["true", "Yes"],
      ["false", "No"],
    ]);
    group("Text");
    boolean("normalize_spaces", "Normalize unusual spaces", true);
    boolean("nfkc", "Normalize compatibility characters (NFKC)");
    boolean(
      "aggressive_homoglyphs",
      "Replace look-alike characters more aggressively",
    );
    text("strategy", "Rewrite strategy", "e.g. paraphrase@0.8,mlm@0.2");
    text("style", "Writing style", "Optional instruction for the rewrite");
    group("Detection");
    boolean("detect_before", "Run configured detectors before cleanup");
    boolean("detect_after", "Run configured detectors after cleanup");
  }
  if (action === "watermark") {
    dropdown("scheme", "Watermark scheme", [
      ["", "Service default"],
      ["synthid", "SynthID"],
      ["kgw", "KGW"],
      ["exp", "EXP"],
      ["unigram", "Unigram"],
      ["sir", "SIR"],
    ]);
    const keys = control("input", "tool-keys", "password");
    keys.placeholder = "Optional comma-separated integers";
    keys.autocomplete = "off";
    register("keys", "SynthID key sequence", keys, () => {
      if (!keys.value.trim()) return undefined;
      const parts = keys.value.split(",").map((value) => value.trim());
      if (
        !parts.every(
          (value) =>
            /^-?\d+$/.test(value) && Number.isSafeInteger(Number(value)),
        )
      ) {
        throw new Error("Enter the key sequence as comma-separated integers.");
      }
      return parts.map(Number);
    });
    number("seed", "Seed", null, null, "1");
    number("max_new_tokens", "Maximum new tokens", 1, 8192, "1");
    number("min_length", "Minimum length", 0, 8192, "1");
    number("temperature", "Temperature", "0", null, "any");
    number("top_p", "Top-p", "0", "1", "any");
    text("model", "Hugging Face model ID", "e.g. facebook/opt-125m");
    text("device", "Inference device", "e.g. cpu or cuda:0");
    text("config", "Generator configuration name", "e.g. SynthID.json");
    boolean("offline", "Use locally available models only");
  }
  function read() {
    const values = {};
    for (const [key, fn] of Object.entries(get)) {
      const value = fn();
      if (value === undefined || value === "") continue;
      if (key === "metadata") {
        if (value === "strip") values.strip_all_metadata = true;
        if (value === "keep") values.keep_non_ai_metadata = true;
      } else if (key === "also_layer_a_text") {
        values[key] = value === "true";
      } else {
        values[key] = value;
      }
    }
    for (const key of ["temperature", "top_p"]) {
      if (key in values && values[key] <= 0)
        throw new Error("Temperature and top-p must be greater than zero.");
    }
    return values;
  }
  return { area, read };
}

async function encoded(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(
        new Error("The browser could not read this file. Select it again."),
      );
    reader.onload = () =>
      resolve(reader.result.slice(reader.result.indexOf(",") + 1));
    reader.readAsDataURL(blob);
  });
}

function download(blob, name) {
  const link = node("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function outputName(name, result, generated) {
  const safe =
    (name || "output")
      .split(/[\\/]/)
      .pop()
      .replace(/[\x00-\x1f]/g, "_") || "output";
  const dot = safe.lastIndexOf(".");
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  if (generated) return stem + "-marked.txt";
  const ext = result.report?.audio_mark_removal?.available
    ? ".m4a"
    : dot > 0
      ? safe.slice(dot)
      : "";
  return stem + "-cleaned" + ext;
}

function asBlob(base64) {
  if (typeof Uint8Array.fromBase64 === "function")
    return new Blob([Uint8Array.fromBase64(base64)]);
  const binary = atob(base64);
  return new Blob([Uint8Array.from(binary, (char) => char.charCodeAt(0))]);
}

function jsonReport(container, value, title = "Report details") {
  const details = disclosure(title);
  details.addEventListener("toggle", () => {
    if (!details.open || details.querySelector("pre")) return;
    const json = JSON.stringify(
      value,
      (k, v) =>
        ["keys", "keys_used"].includes(k) && v != null ? "(hidden)" : v,
      2,
    );
    details.append(node("pre", "ft-json", json));
  });
  container.append(details);
}

function detectionDescription(item) {
  if (!item.available)
    return (
      "Unavailable" +
      (item.error || item.reason ? " · " + (item.error || item.reason) : "")
    );
  if (item.is_watermarked === true) return "Watermark detected";
  if (item.is_watermarked === false)
    return "No watermark detected by this check";
  if (item.status === "insufficient_length") return "Too little text to score";
  if (item.detector === "stylometry" && item.density_tier)
    return "Style heuristic · " + item.density_tier;
  if (item.score != null) return "Score " + item.score;
  if (typeof item.confidence === "number")
    return "Confidence " + item.confidence;
  if (item.error) return item.error;
  return item.status || "Check completed";
}

function appendList(container, title, values, collapsed = false) {
  if (!values?.length) return;
  const section = collapsed ? disclosure(title) : container;
  if (collapsed) container.append(section);
  else section.append(node("h4", "", title));
  const list = node("ul", "ft-lines");
  for (const value of values)
    list.append(
      node("li", "", typeof value === "string" ? value : JSON.stringify(value)),
    );
  section.append(list);
}

function showFailure(container, message, report) {
  let summary = message;
  if (
    report?.error_code === "unconfigured" ||
    /no text watermark generator configured/i.test(message)
  )
    summary =
      "This installation needs a text watermark generator. Open Service and optional tools for setup.";
  if (
    /Layer B (?:strategy needs|rewrite is required|'mlm' step requires)/i.test(
      message,
    )
  )
    summary =
      "The selected rewrite strategy needs an additional model or service. For formatting changes alone, use Text cleanup.";
  container.append(node("p", "ft-error", summary));
  if (report) jsonReport(container, report, "Error details");
}

function showDetectors(card, title, detectors) {
  const rows = detectors.map(
    (item) =>
      (item.detector || item.name || "Detector") +
      " · " +
      detectionDescription(item),
  );
  if (rows.length) appendList(card, title, rows);
  else
    card.append(
      node("p", "ft-muted", title + " · No configured detector ran."),
    );
}

function resultCard(result, name, action) {
  const card = node("article", "ft-item");
  const title = node("div", "ft-item-head");
  title.append(
    node("h3", "", name || "Unnamed input"),
    node(
      "span",
      "ft-label",
      result.ok
        ? result.report?.format?.toUpperCase() || result.kind || "Completed"
        : "Failed",
    ),
  );
  card.append(title);
  if (!result.ok) {
    showFailure(
      card,
      result.error || "This input could not be processed.",
      result,
    );
    return card;
  }
  const report = result.report || {};
  if (report.note) card.append(node("p", "ft-muted", report.note));
  const hits = (report.hits || []).map(
    (h) =>
      h.label +
      " · " +
      h.count +
      (h.count === 1 ? " occurrence" : " occurrences"),
  );
  appendList(card, "Formatting findings", hits);
  appendList(card, "Findings", report.findings);
  appendList(card, "Changes", report.actions);
  const detectors = result.detections || report.text_detectors;
  if (Array.isArray(detectors) && detectors.length)
    showDetectors(card, "Detector results", detectors);
  if (report.text_detectors?.before)
    showDetectors(card, "Before cleanup", report.text_detectors.before);
  if (report.text_detectors?.after)
    showDetectors(card, "After cleanup", report.text_detectors.after);
  if (report.synthid)
    showDetectors(card, "Image watermark check", [
      { detector: "SynthID", ...report.synthid },
    ]);
  if (report.synthid_before)
    showDetectors(card, "Before cleanup", [
      { detector: "SynthID", ...report.synthid_before },
    ]);
  if (report.synthid_after)
    showDetectors(card, "After cleanup", [
      { detector: "SynthID", ...report.synthid_after },
    ]);
  const signals = result.suspicious?.classes;
  if (signals?.provenance?.present)
    card.append(
      node(
        "p",
        "ft-muted",
        "Provenance credentials or AI-related metadata found.",
      ),
    );
  if (signals?.stylometry?.present)
    card.append(
      node(
        "p",
        "ft-muted",
        "The writing-style heuristic flagged this sample. Its score is an estimate.",
      ),
    );
  if (
    action === "inspect" &&
    !hits.length &&
    !report.findings?.length &&
    !report.note &&
    !result.suspicious?.verdict
  ) {
    card.append(
      node("p", "ft-muted", "No findings reported by the checks that ran."),
    );
  }
  if (action === "detect" && !detectors?.length)
    card.append(node("p", "ft-muted", "No detector ran for this format."));
  if (result.synthid_probe_failed)
    card.append(node("p", "ft-error", "The SynthID check could not complete."));
  if (report.changed === false)
    card.append(
      node("p", "ft-muted", "The service reported no changes to this file."),
    );
  appendList(card, "Findings after cleanup", report.post_findings);
  if (report.stats) {
    card.append(
      node(
        "p",
        "ft-muted",
        (report.stats.removed_count || 0) +
          " characters removed · " +
          (report.stats.replaced_count || 0) +
          " replaced in the Unicode pass",
      ),
    );
  }
  appendList(card, "Processing notes", report.notes, true);
  const generated = typeof result.watermarked_text === "string";
  if (generated)
    card.append(node("pre", "ft-generated", result.watermarked_text));
  if (generated || typeof result.cleaned === "string") {
    const save = button(
      generated ? "Download marked text" : "Download cleaned copy",
    );
    save.classList.add("ft-save");
    save.addEventListener("click", () => {
      try {
        const blob = generated
          ? new Blob([result.watermarked_text], {
              type: "text/plain;charset=utf-8",
            })
          : asBlob(result.cleaned);
        download(blob, outputName(name, result, generated));
      } catch {
        const message =
          card.querySelector(".ft-error") || node("p", "ft-error");
        message.textContent = "The service returned unreadable file data.";
        card.append(message);
      }
    });
    card.append(save);
  }
  // Outputs have their own presentation. Do not duplicate an entire file in a JSON viewer.
  const { cleaned, watermarked_text, ...metadata } = result;
  jsonReport(card, metadata);
  return card;
}

export function initTools(container) {
  const shell = node("div", "ft-shell");
  const form = node("form", "ft-card ft-form");
  const set = node("fieldset", "ft-controls");
  const heading = node("h2", "", "Inputs");
  const action = select(
    "tool-action",
    Object.entries(actions).map(([key, spec]) => [key, spec.title]),
  );
  const source = select("tool-input-mode", [
    ["files", "Files"],
    ["text", "Pasted text"],
  ]);
  const selectors = node("div", "ft-selectors");
  selectors.append(field("Action", action), field("Input", source));
  const help = node("p", "ft-muted");
  const drop = node("div", "ft-drop");
  const files = control("input", "tool-files", "file");
  files.multiple = true;
  files.setAttribute("aria-label", "Choose files");
  drop.append(node("strong", "", "Choose or drop files"), files);
  const folderArea = node("div", "ft-drop");
  const folder = control("input", "tool-folder", "file");
  if ("webkitdirectory" in folder)
    source.add(new Option("Folder", "folder"), 1);
  folder.setAttribute("webkitdirectory", "");
  folder.multiple = true;
  folder.setAttribute("aria-label", "Choose a folder");
  folderArea.append(
    node("strong", "", "Choose a folder"),
    folder,
    node(
      "p",
      "ft-muted",
      "Process the files in this folder and its subfolders as a batch. For the recursive audit report, use the command-line tools.",
    ),
  );
  const queue = node("div", "ft-queue");
  const pasted = control("textarea", "tool-text");
  pasted.rows = 6;
  pasted.placeholder = "Paste the passage you want to process…";
  const pasteArea = field("Text to process", pasted);
  const settings = disclosure("Options");
  settings.id = "tool-options";
  const run = button("Inspect", "tool-submit");
  run.type = "submit";
  run.classList.add("ft-primary");
  const status = node("p", "ft-status");
  status.id = "tool-status";
  status.setAttribute("role", "status");
  const runline = node("div", "ft-runline");
  runline.append(run, status);
  set.append(
    heading,
    selectors,
    help,
    drop,
    folderArea,
    queue,
    pasteArea,
    settings,
    runline,
  );
  form.append(set);

  const out = node("section", "ft-card ft-output");
  const outHead = node("div", "ft-outhead");
  outHead.append(node("h2", "", "Results"));
  const results = node("div", "ft-results");
  results.id = "tool-results";
  out.append(outHead, results);
  shell.append(form, out);
  const service = disclosure("Service and optional tools");
  service.classList.add("ft-service");
  const serviceButtons = node("div", "ft-links");
  const caps = button("Check available tools", "tool-capabilities");
  const health = button("Service health");
  const schema = button("API schema");
  const docs = node("a", "ft-doc-link", "Setup and command-line tools");
  docs.href = "https://github.com/musqa/watermarks-remover#readme";
  docs.target = "_blank";
  docs.rel = "noopener noreferrer";
  serviceButtons.append(caps, health, schema, docs);
  const serviceOutput = node("div", "ft-service-output");
  serviceOutput.setAttribute("aria-live", "polite");
  service.append(serviceButtons, serviceOutput);

  const auth = node("form", "ft-auth");
  auth.hidden = true;
  const tokenInput = control("input", "tool-token", "password");
  tokenInput.autocomplete = "off";
  tokenInput.required = true;
  const retry = button("Unlock and retry");
  retry.type = "submit";
  auth.append(field("Service access token", tokenInput), retry);
  container.replaceChildren(auth, shell, service);
  const selections = { files: [], folder: [] };
  let settingsState,
    token = "",
    retryTask,
    limits,
    busy = false;

  function showEmpty() {
    results.replaceChildren(
      node(
        "p",
        "ft-muted ft-empty",
        "Results will appear here after you run a tool.",
      ),
    );
  }
  function updateRun() {
    run.disabled =
      busy ||
      (source.value === "text"
        ? pasted.value.length === 0
        : selections[source.value].length === 0);
  }
  function setBusy(value) {
    busy = value;
    set.disabled = value;
    for (const b of [health, caps, schema]) b.disabled = value;
    updateRun();
  }
  function refreshSelection() {
    const picked = selections[source.value] || [];
    drop.hidden = source.value !== "files";
    folderArea.hidden = source.value !== "folder";
    pasteArea.hidden = source.value !== "text";
    queue.replaceChildren();
    if (picked.length) {
      const names = disclosure(
        picked.length +
          (picked.length === 1 ? " file selected" : " files selected") +
          " · " +
          fileSize(picked.reduce((n, file) => n + file.size, 0)),
      );
      names.addEventListener("toggle", () => {
        if (!names.open || names.querySelector("ul")) return;
        const list = node("ul", "ft-lines");
        for (const file of picked)
          list.append(
            node(
              "li",
              "",
              (file.webkitRelativePath || file.name) +
                " · " +
                fileSize(file.size),
            ),
          );
        names.append(list);
      });
      queue.append(names);
    }
    updateRun();
  }
  function refreshAction() {
    const spec = actions[action.value];
    help.textContent = spec.help;
    run.textContent = spec.run;
    settingsState = optionsFor(action.value);
    settings.hidden = !settingsState.area.childElementCount;
    settings.open = false;
    settings.replaceChildren(
      node("summary", "", "Options"),
      settingsState.area,
    );
  }
  function newInput() {
    showEmpty();
    status.textContent = "";
    refreshSelection();
  }
  source.addEventListener("change", newInput);
  files.addEventListener("change", () => {
    selections.files = Array.from(files.files);
    newInput();
  });
  folder.addEventListener("change", () => {
    selections.folder = Array.from(folder.files);
    newInput();
    if (!selections.folder.length)
      status.textContent = "The folder contains no files.";
  });
  pasted.addEventListener("input", newInput);
  settings.addEventListener("input", newInput);
  action.addEventListener("change", () => {
    refreshAction();
    newInput();
  });
  for (const event of ["dragover", "dragleave", "drop"]) {
    drop.addEventListener(event, (e) => {
      e.preventDefault();
      drop.classList.toggle("ft-dragging", event === "dragover");
      if (event === "drop" && !busy) {
        if (
          Array.from(e.dataTransfer.items).some(
            (item) => item.webkitGetAsEntry?.()?.isDirectory,
          )
        ) {
          status.textContent =
            "Choose Folder in the Input menu to process a folder.";
          return;
        }
        selections.files = Array.from(e.dataTransfer.files);
        files.value = "";
        newInput();
      }
    });
  }

  async function api(path, body) {
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const response = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body,
    });
    if (response.status === 401) {
      token = "";
      auth.hidden = false;
      tokenInput.focus();
      throw new Error("Enter the service access token to continue.");
    }
    const data = await response.json();
    if (!response.ok || data.ok === false) {
      const error = new Error(
        data.error || "Service request failed (" + response.status + ").",
      );
      error.report = data;
      throw error;
    }
    return data;
  }

  async function processInputs() {
    if (busy) return;
    if (!form.reportValidity()) return;
    const operation = action.value;
    const isPaste = source.value === "text";
    const inputs = isPaste
      ? [
          new File([pasted.value], "passage.txt", {
            type: "text/plain;charset=utf-8",
          }),
        ]
      : selections[source.value].slice();
    if (!inputs.length) return;
    setBusy(true);
    showEmpty();
    status.textContent = "Processing…";
    retryTask = processInputs;
    try {
      const options = settingsState.read();
      const { keys, detect, ...other } = options;
      if (!limits) limits = (await api("/capabilities")).limits;
      if (limits?.batch_files && inputs.length > limits.batch_files)
        throw new Error(
          "The service accepts up to " +
            limits.batch_files +
            " files in one batch. Choose fewer files or a smaller folder.",
        );
      const large =
        limits?.file_bytes &&
        inputs.find((file) => file.size > limits.file_bytes);
      if (large)
        throw new Error(
          large.name +
            " exceeds the " +
            fileSize(limits.file_bytes) +
            " per-file limit.",
        );
      const base64Size = inputs.reduce(
        (sum, file) => sum + 4 * Math.ceil(file.size / 3),
        0,
      );
      if (
        limits?.body_bytes &&
        !(isPaste && operation === "watermark") &&
        base64Size > limits.body_bytes
      )
        throw new Error(
          "These inputs exceed the service request limit. Choose fewer or smaller files.",
        );
      const entries = [];
      for (const file of inputs) {
        const entry = { name: file.name };
        if (isPaste && operation === "watermark") entry.text = pasted.value;
        else entry.file = await encoded(file);
        if (operation === "clean" || operation === "watermark")
          entry.options = other;
        if (operation === "watermark" && keys) entry.keys = keys;
        entries.push(entry);
      }
      const batch = entries.length > 1 || source.value === "folder";
      const body = batch ? { files: entries } : entries[0];
      if (operation === "inspect" && detect) body.detect = true;
      const json = JSON.stringify(body);
      if (limits?.body_bytes && new Blob([json]).size > limits.body_bytes)
        throw new Error(
          "This request exceeds the service size limit. Choose fewer or smaller files.",
        );
      const data = await api("/" + operation + (batch ? "/batch" : ""), json);
      const items = batch ? data.results : [data];
      if (!Array.isArray(items) || items.length !== inputs.length)
        throw new Error("The service returned an incomplete batch report.");
      const cards = items.map((item, index) =>
        resultCard(
          item,
          inputs[index].webkitRelativePath || inputs[index].name,
          operation,
        ),
      );
      const successful = items.filter((item) => item.ok).length;
      results.replaceChildren(...cards);
      status.textContent =
        successful +
        " of " +
        items.length +
        " completed" +
        (successful < items.length
          ? " · " + (items.length - successful) + " failed"
          : "") +
        ".";
    } catch (error) {
      status.textContent = "Processing failed.";
      results.replaceChildren();
      showFailure(results, error.message, error.report);
    } finally {
      setBusy(false);
    }
  }
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    processInputs();
  });
  auth.addEventListener("submit", (e) => {
    e.preventDefault();
    token = tokenInput.value.trim();
    tokenInput.value = "";
    auth.hidden = true;
    retryTask?.();
  });

  async function readService(path) {
    if (busy) return;
    setBusy(true);
    retryTask = () => readService(path);
    serviceOutput.textContent = "Checking service…";
    try {
      const data = await api(path);
      serviceOutput.replaceChildren();
      if (path === "/health") {
        serviceOutput.append(
          node("p", "", "Service running · " + data.version),
        );
      } else if (path === "/capabilities") {
        limits = data.limits;
        for (const [key, label] of Object.entries(toolGroups)) {
          if (!data[key]) continue;
          const group = node("section", "ft-cap-group");
          group.append(node("h4", "", label));
          const lines = node("ul", "ft-lines");
          for (const [name, available] of Object.entries(data[key]))
            lines.append(
              node(
                "li",
                "",
                name + " · " + (available ? "Available" : "Unavailable"),
              ),
            );
          group.append(lines);
          serviceOutput.append(group);
        }
        if (limits)
          serviceOutput.append(
            node(
              "p",
              "ft-muted",
              "Limits · " +
                fileSize(limits.file_bytes) +
                " per file · " +
                limits.batch_files +
                " files per batch",
            ),
          );
        jsonReport(serviceOutput, data, "Capability details");
      } else {
        serviceOutput.append(
          node("pre", "ft-json", JSON.stringify(data, null, 2)),
        );
      }
    } catch (error) {
      serviceOutput.replaceChildren(node("p", "ft-error", error.message));
    } finally {
      setBusy(false);
    }
  }
  caps.addEventListener("click", () => readService("/capabilities"));
  health.addEventListener("click", () => readService("/health"));
  schema.addEventListener("click", () => readService("/openapi.json"));
  refreshAction();
  refreshSelection();
  showEmpty();
}
