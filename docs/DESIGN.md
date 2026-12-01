# Folio text editor

## What the references show

Both English pages position a row of labeled mode buttons above the editor. Each button pairs a small icon with text. A filled neutral background identifies the current mode, and a thin border separates the other buttons from the white surface. The desktop workspace receives the most space, with auxiliary tools in a narrower region to its right. [DeepL Write](https://www.deepl.com/en/write) · [DeepL Translator](https://www.deepl.com/en/translator)

The public Write illustration shows one bordered editor split into two equally sized panes. Its toolbar places language above the source and style above the result. Edited words are underlined so readers can find a change in context. The Write page also names controls for displaying changes and choosing a writing style. [Write illustration](https://www.deepl.com/img/write/write_benefits.png) · [DeepL Write](https://www.deepl.com/en/write)

Translator’s page identifies separate source and target language selectors, source text, translation results, and secondary options for glossaries and formality. The primary task starts above the marketing sections. [DeepL Translator](https://www.deepl.com/en/translator)

Firecrawl captured both English pages on 2 December 2026 at a requested desktop viewport of 1440 × 1000. Its branding extraction reported a white background, near-black text (`#191919`), a Roboto-family font, and 8 px button corners on both pages. The full-page screenshots showed a verification dialog over both editors. The Write illustration supplies the unobscured two-pane reference. The captures established neither mobile behavior nor the precise layout of controls behind the dialog.

## Applying the patterns in Folio

| Component | Folio design |
| --- | --- |
| Header | Use Folio’s own wordmark. Keep the header compact so the text is visible at first load. The editor needs no hero image. |
| Modes | Give Clean, Write and Translate persistent text labels. Expose the selected mode to keyboard and screen-reader users. Keep the draft available while switching. |
| Editor | Put the editable source first and its result second. Align the pane headings and the first line of text. Use a fine divider and a shared outer border to keep comparisons readable. |
| Toolbar | Put input controls with the source. Keep result actions, such as copying the output, with the result. Reveal language selectors in Translate and writing options in Write. Keep cleanup details close to the affected text. |
| Small screens | Stack source above result in reading order. Wrap controls within their pane. Keep status and recovery actions visible when the provider is unavailable or returns an error. |

Use the project’s own typography, color tokens and iconography. A 4 px spacing grid, legible 16 px or larger editing text, visible focus rings, and a text label alongside the active mode provide a starting point for the implementation. Keep text selectable and give highlights a second cue such as an underline. The reference graphics are linked here for inspection. Folio ships its own assets.
