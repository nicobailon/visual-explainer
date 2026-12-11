---
name: generate-slides
description: Generate a slide deck as a self-contained HTML page
---

Read the [Visual Explainer core skill](../../SKILL.md). Resolve `references/` paths from the core skill directory.

Use the text after the invocation if the argument placeholder remains unexpanded.

Make a slide deck for: $ARGUMENTS

Follow `references/slides.md`. If `$ARGUMENTS` has `--pptx`, remove the flag and follow its PPTX section; if the exporter is not installed, deliver the HTML deck and say what is missing.
