# Parser reboot proposal for real Azure exam PDFs

## Executive summary

The current parser is failing for structural reasons, not just because the regexes need tuning. For real Azure exam-study PDFs, a pipeline based on `PyMuPDF page.get_text("blocks")` + page-level text concatenation + simple regexes is too lossy. It destroys layout signals, assumes stable textual markers, and cannot reliably separate question stem, options, answer, explanation, references, headers, footers, and pagination noise.

**Firm recommendation:** pivot away from “pure text heuristics” to a **hybrid pipeline**:

1. **layout-aware extraction first** (machine text when available, OCR only when needed),
2. **question candidate segmentation with geometry + rules**,
3. **schema normalization with a constrained LLM fallback for ambiguous cases**,
4. **human review for low-confidence items**.

Do **not** invest more iterations in the current architecture beyond minimal debugging support.

---

## 1) Diagnosis of the current approach

### What the code does today

Current parser flow:

- `parser_extractor/pymupdf_text.py`
  - uses `page.get_text("blocks")`
  - sorts blocks by `(y, x)`
  - concatenates block text into one page string
- `parser_normalizer/questions.py`
  - detects questions using `^\s*(?:question\s+)?\d+[\).:-]`
  - detects options with `^[A-D][\).:-]`
  - detects inline options/answers with regex
  - derives confidence from presence of options/answer/explanation/references

### Why it fails on real exam PDFs

#### A. It collapses document layout too early

The extractor converts each page into a single flat string. At that point the system loses:

- line grouping fidelity,
- column/region boundaries,
- indentation hierarchy,
- relative proximity between stem/options/answer/explanation,
- header/footer/page-number separation,
- font/style cues.

For exam PDFs, those signals are often the difference between:

- option text vs explanation text,
- answer key vs body text,
- page footer vs reference line,
- question continuation vs next question.

#### B. `blocks` order is not the same as semantic reading order

PyMuPDF docs explicitly note that text extraction order can differ from natural reading order, and coordinate sorting only helps in many cases, not all. That is fine for generic text access, but not enough for precise exam-item segmentation.

#### C. The normalizer assumes a narrow surface format

The regexes expect things like:

- numbered questions at line start,
- options starting with `A)`/`A.`/`A-`,
- explicit `Answer:` / `Explanation:` labels.

Real exam PDFs commonly violate those assumptions:

- question numbers may be inline, stylized, or separated from the stem,
- options can wrap across lines or be flattened by extraction,
- answer/explanation may appear in side regions or after ad/footer text,
- references and page chrome can look like content,
- some pages are mixed image + text layers.

#### D. It has no page-chrome/noise filtering

The debug output already shows contamination from:

- `Community vote distribution`
- external URLs
- `8/465`

That means the parser is consuming footer/navigation/site artefacts as question content.

#### E. It has no real multi-page question handling

The page loop treats pages as mostly independent and looks for question markers page by page. Real dumps often split:

- stem on one page,
- options on next page,
- explanation later,
- answer key separated from the item.

#### F. It has no OCR or image-layer fallback

The system reports `ocrAvailable: false`. If the PDF is scanned, partially rasterized, or has a poor text layer, the parser is structurally blind.

#### G. Confidence is not tied to extraction evidence quality

The confidence score is currently presence-based, not evidence-based. A malformed extraction can still look superficially complete.

### Evidence from the repo

- Sample debug: 10 pages -> only 3 detected questions, all low confidence.
- Warnings: pages 1-7, 9-10 report “no question markers found”.
- The 3 detected “questions” on page 8 are actually procedural text/noise, with `options=[]`.
- References field is polluted by footer/web artefacts.

**Conclusion:** the failure is primarily an **information-loss and representation problem**, not a minor regex bug.

---

## 2) Real alternatives used in practice

### Alternative A — Better local deterministic parser (layout-aware, no LLM by default)

**Stack idea**
- `pdfplumber` / `pdfminer.six` for character-, word-, and line-level extraction
- geometry-aware grouping
- explicit page-chrome filtering
- state machine for question assembly
- optional OCR adapter only when machine text is weak

**How it works**
- Extract words/chars with bounding boxes.
- Rebuild lines using spacing/indentation/font cues.
- Detect recurring header/footer zones across pages and suppress them.
- Segment candidate question regions using numbering patterns + vertical gaps + indentation.
- Attach wrapped option lines to the current option.
- Detect answer/explanation/reference sections using both text and position.

**Pros**
- Best maintainability among local-only approaches.
- Cheap at runtime on Raspberry for born-digital PDFs.
- Transparent and debuggable.
- Good base even if an LLM is added later.

**Cons**
- Still fragile across highly heterogeneous PDF layouts.
- High engineering effort to reach robust coverage.
- Weak for scanned/raster-heavy PDFs unless OCR is added.

**Expected quality**
- Medium to good on consistent born-digital PDFs after iteration.
- Poor to medium on mixed/scanned PDFs without OCR.

**Raspberry cost**
- Low to medium.

**Time-to-value**
- Moderate.

---

### Alternative B — Local hybrid pipeline: layout + OCR + rules

**Stack idea**
- primary extraction: `pdfplumber`/PyMuPDF word-level or line-level
- OCR fallback: `OCRmyPDF` + Tesseract, or `docTR`
- optional layout model: `unstructured` hi_res / `unstructured-inference` / Layout Parser
- rules/state machine for exam-item assembly

**How it works**
- For each page, classify whether machine text is trustworthy.
- If not, OCR the page/document.
- For hard layouts, run layout detection to get text blocks/regions.
- Merge page elements into candidate item regions.
- Normalize to schema with rules first.

**Pros**
- Much more robust than text-only heuristics.
- Handles both born-digital and scanned PDFs.
- Keeps extraction local.
- Good long-term ownership if accuracy target is “solid + reviewable”.

**Cons**
- More moving parts.
- OCR and layout models increase install/runtime complexity.
- Deep-learning layout models may be heavy on Raspberry CPU.

**Expected quality**
- Good on many real PDFs if carefully tuned.
- Better recall than Alternative A.

**Raspberry cost**
- Medium to high depending on OCR/layout model choice.

**Time-to-value**
- Moderate if started with OCR as conditional fallback and layout models only for difficult pages.

---

### Alternative C — Hybrid with LLM normalization on top of layout/OCR extraction

**Stack idea**
- deterministic extraction for words/lines/regions
- OCR when needed
- candidate chunking per question region
- constrained LLM step to produce strict JSON schema
- validation + retry + review queue

**How it works**
- First obtain the best possible page/question chunk with geometry and OCR.
- Then ask an LLM to map ambiguous chunks into:
  - questionText
  - options
  - finalAnswer
  - explanation
  - references
- Reject invalid JSON and low-evidence outputs.
- Keep deterministic fallback for easy cases.

**Pros**
- Highest time-to-value for messy PDFs.
- Best at repairing ambiguous boundaries and wrapped options.
- Lets engineering effort focus on chunking/validation instead of endless regex growth.

**Cons**
- Requires careful prompt/schema control.
- Risk of hallucination if the chunk is noisy.
- Adds provider or local-model dependency.
- Needs strong confidence/audit strategy.

**Expected quality**
- High if chunking is good.
- Bad if used directly on whole raw pages without layout cleanup.

**Raspberry cost**
- Low locally if LLM is remote; high if local vision/text model is attempted on Pi.

**Time-to-value**
- Fastest path to “actually useful” if remote LLM use is acceptable.

---

### Alternative D — Managed document AI + project-specific post-processing

**Stack idea**
- Azure AI Document Intelligence `prebuilt-layout`
- project-specific question assembler + validator
- optional LLM normalization after layout extraction

**How it works**
- Send pages/documents to Azure layout analysis.
- Receive structured text/regions/tables/selection marks/roles.
- Reconstruct question items from the returned structure.

**Pros**
- Strong OCR + layout extraction quality.
- Offloads hardest document-understanding layer.
- Particularly aligned with the Azure ecosystem.

**Cons**
- External cost and latency.
- Data leaves the local machine.
- Vendor dependency.
- Still not an “exam-question extractor” out of the box; custom assembly remains necessary.

**Expected quality**
- High for extraction substrate.
- End-to-end quality still depends on your assembler.

**Raspberry cost**
- Low local compute, but cloud cost exists.

**Time-to-value**
- Fast for proof-of-concept, provided cloud use is acceptable.

---

## 3) Comparative view

| Alternative | Quality potential | Raspberry local cost | OCR dependency | LLM dependency | Complexity | Maintainability | Time-to-value | Main risk |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A. Layout-aware deterministic local | Medium-Good | Low-Medium | Optional | No | Medium | High | Medium | Long tail of edge cases |
| B. Local hybrid layout+OCR+rules | Good | Medium-High | Yes/conditional | No | High | Medium | Medium | Ops/runtime complexity on Pi |
| C. Layout/OCR + constrained LLM normalization | Good-High | Low local / external cost | Usually conditional | Yes | Medium-High | Medium | Fast | hallucination / provider coupling |
| D. Azure Document Intelligence + assembler | Good-High | Low local / cloud cost | Built in | Optional | Medium | Medium | Fast | cloud dependency/privacy/cost |

---

## 4) Recommendation

## Recommended direction: **Alternative C with an A/B-style deterministic backbone**

More concretely:

- Build a **better deterministic extraction substrate first** (word/line/geometry, page-noise suppression, candidate segmentation).
- Add **conditional OCR** for weak/no text-layer pages.
- Use a **constrained LLM normalization step only for ambiguous candidate chunks**, not for whole-document free-form parsing.

This is the best balance for this repo because:

1. The current pure-heuristic path is already showing classic diminishing returns.
2. A deterministic substrate is still required for auditability and cost control.
3. An LLM is the most practical way to recover structured fields from messy-but-bounded question chunks.
4. Full managed cloud layout is useful as a benchmark/fallback, but I would not make it the default architecture unless cloud dependency is acceptable from day one.

### Practical recommendation by priority

1. **Primary path:** local layout-aware extraction + optional OCR + LLM normalization fallback.
2. **Benchmark path:** compare against Azure Document Intelligence on a small private evaluation set.
3. **Avoid:** continuing to tune page-level regexes over flattened text as the main strategy.

---

## 5) Target architecture

## Stage 0 — Ingestion
- Store uploaded PDF locally.
- Generate document fingerprint.
- Create parse job + artifact directory.

## Stage 1 — Document diagnostics
Per page/doc, compute:
- machine-text availability,
- text density,
- repeated header/footer candidates,
- image-heavy vs text-heavy classification,
- confidence that direct extraction is trustworthy.

Output: `document_diagnostics.json`

## Stage 2 — Extraction substrate
Adapters behind one interface:
- `machine_text_adapter` (preferred): `pdfplumber` and/or richer PyMuPDF extraction (`words`, `dict`, spans)
- `ocr_adapter` (conditional): OCRmyPDF/Tesseract or docTR
- optional `layout_adapter`: unstructured hi_res / Azure DI for benchmark or difficult documents

Unified output format should be something like:

```json
{
  "pages": [
    {
      "pageNumber": 1,
      "elements": [
        {
          "type": "line",
          "text": "Question 12 ...",
          "bbox": [x0, y0, x1, y1],
          "source": "machine_text",
          "font": {"size": 11.0, "weight": "bold"}
        }
      ]
    }
  ]
}
```

## Stage 3 — Page chrome suppression
Detect and remove recurring non-content regions:
- page numbers,
- site navigation,
- footer URLs,
- “community vote” style noise,
- repeated branding.

Use both:
- repeated text similarity across pages,
- repeated bbox zones near top/bottom margins.

## Stage 4 — Candidate question segmentation
Build candidate question groups using:
- numbering markers,
- vertical spacing,
- indentation changes,
- font/style cues,
- answer/explanation keywords,
- cross-page continuation logic.

Output: `question_candidates.json`

## Stage 5 — Structured normalization
Two-pass normalization:

### Pass 1: deterministic
- attach wrapped option lines,
- identify answer/explanation/reference blocks,
- assign source pages and ordinal spans,
- compute evidence metrics.

### Pass 2: constrained LLM fallback
Only for candidates that fail deterministic rules or remain low-confidence.

Requirements:
- strict JSON schema,
- cite source lines/pages used,
- no inference beyond provided chunk,
- reject unsupported fields,
- automatic validation/retry once.

## Stage 6 — Validation and scoring
Checks:
- has stem,
- has 2+ options when MCQ expected,
- answer labels exist in options,
- explanation/reference contamination score,
- overlap with footer/noise patterns,
- suspiciously long references/options.

Status outcomes:
- `parsed_high_confidence`
- `parsed_needs_review`
- `parse_failed`

## Stage 7 — Review UX
Show:
- original chunk text,
- page image/snippet,
- extracted fields,
- confidence reasons,
- quick correction tools.

This is critical: even a good pipeline will need review on edge cases.

---

## 6) Roadmap by phases

### Phase 1 — Stop the bleeding (1-3 days)
Goal: make the parser observable and benchmarkable, not “fix accuracy” yet.

- Freeze current parser as baseline.
- Define evaluation set (10-30 privately held pages/questions).
- Add gold-label scoring dimensions:
  - question recall,
  - exact option recall,
  - answer accuracy,
  - explanation presence,
  - noise contamination.
- Save intermediate artifacts per page:
  - raw blocks,
  - lines/words,
  - candidate segments,
  - normalized output.

### Phase 2 — Rebuild the extraction substrate (3-6 days)
Goal: replace flat page text with geometry-aware extraction.

- Introduce a new extractor interface.
- Implement `pdfplumber`-based word/line extraction.
- Preserve bbox/font/line metadata.
- Add recurring header/footer detection.
- Add cross-page continuation support.

### Phase 3 — Deterministic question assembler (4-7 days)
Goal: get a solid non-LLM baseline.

- Implement candidate question segmentation.
- Implement option wrapping/attachment rules.
- Separate answer/explanation/reference sections.
- Score against the evaluation set.

Target: materially better recall/precision than the current parser before adding LLM.

### Phase 4 — OCR fallback (2-5 days)
Goal: cover rasterized and weak-text PDFs.

- Add diagnostics to detect bad text layers.
- Integrate OCRmyPDF/Tesseract first as the simplest fallback.
- Only OCR pages/docs that need it.
- Re-run the same assembler on OCR output.

### Phase 5 — LLM normalization fallback (3-5 days)
Goal: reduce the long tail of ambiguous formatting.

- Introduce low-confidence routing to LLM.
- Use strict schema + validation.
- Log prompt input/output artifacts safely.
- Compare with deterministic-only baseline.

### Phase 6 — Benchmark managed layout service (optional, 1-3 days)
Goal: know whether Azure DI materially outperforms the local stack.

- Run the same evaluation subset through Azure Document Intelligence.
- Compare quality/cost/latency.
- Decide whether it becomes:
  - benchmark only,
  - fallback path,
  - or primary extractor.

---

## 7) Risks and mitigations

### Risk: endless regex churn
**Mitigation:** declare page-level flat-text regex parsing as legacy; all new work targets structured intermediate representations.

### Risk: OCR/layout stack too heavy for Raspberry Pi
**Mitigation:**
- make OCR conditional,
- prefer born-digital extraction first,
- avoid heavyweight layout models on-device by default,
- reserve cloud/layout benchmarks for difficult cases.

### Risk: LLM hallucinating answers or explanations
**Mitigation:**
- never run LLM on full raw document blindly,
- only normalize bounded candidate chunks,
- require strict schema validation,
- store supporting source text/pages,
- gate low-confidence outputs to review.

### Risk: no objective sense of improvement
**Mitigation:** create a small gold evaluation set and score every parser version.

### Risk: privacy/legal concerns with cloud extraction
**Mitigation:** keep local-first default; treat Azure DI/remote LLM as optional benchmark/fallback paths behind explicit config.

### Risk: maintainability collapse from too many adapters
**Mitigation:** define one canonical intermediate document model and keep adapters thin.

---

## 8) Recommended next step

**Next step I recommend:** do **Phase 1 + Phase 2** next, not more regex tuning.

Concretely:
1. create a small evaluation corpus,
2. introduce a geometry-aware extractor interface,
3. implement `pdfplumber` line/word extraction,
4. add header/footer suppression,
5. re-run scoring,
6. only then decide how much LLM/OCR is truly needed.

If you want fastest path to useful results, add the LLM fallback immediately after the new extractor lands.

---

## 9) Sources / documentation

### Current stack / extraction limitations
- PyMuPDF text recipes: https://pymupdf.readthedocs.io/en/latest/recipes-text.html
- PyMuPDF text extraction details: https://pymupdf.readthedocs.io/en/latest/app1.html
- PyMuPDF `Page.get_text` / ordering notes: https://pymupdf.readthedocs.io/en/latest/page.html

### Layout-aware local extraction
- pdfplumber README/docs: https://github.com/jsvine/pdfplumber
- Raw README: https://raw.githubusercontent.com/jsvine/pdfplumber/stable/README.md

### OCR / layout pipelines
- OCRmyPDF introduction: https://ocrmypdf.readthedocs.io/en/latest/introduction.html
- docTR docs: https://mindee.github.io/doctr/latest/
- Unstructured partitioning docs: https://docs.unstructured.io/open-source/core-functionality/partitioning
- unstructured-inference: https://github.com/Unstructured-IO/unstructured-inference
- Layout Parser: https://layout-parser.github.io/

### Managed cloud option
- Azure AI Document Intelligence layout model: https://learn.microsoft.com/en-us/azure/ai-services/document-intelligence/prebuilt/layout?view=doc-intel-4.0.0

---

## Bottom line

This project should **pivot now** from flat-text heuristics to a **hybrid extraction architecture**. The current MVP parser is not underperforming because it is unfinished; it is underperforming because its representation is too weak for the problem.

If the goal is a parser that genuinely works on real Azure exam PDFs, the most credible path is:

**layout-aware extraction -> conditional OCR -> deterministic assembly -> constrained LLM fallback -> review queue**.
