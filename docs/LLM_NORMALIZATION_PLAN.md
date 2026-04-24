# LLM Normalization Plan (bounded block cleaner)

## Goal
Use an LLM only as a **bounded cleaner/structurer** for already segmented question candidates that remain noisy or ambiguous after deterministic extraction + canonical segmentation.

This is **not** a document-level parser and **not** a replacement for the canonical pipeline.

## Recommended integration point
Insert a new optional stage **after candidate assembly and before final normalization/persistence**:

`extractor -> canonical model -> segmentation -> candidate assembly -> deterministic pre-clean -> llm normalization (gated) -> validation -> confidence/review decision -> persistence/export`

### Why here
- The upstream pipeline already narrows scope to a question-sized block, which reduces hallucination risk and cost.
- The LLM can focus on cleanup/structure instead of raw PDF reconstruction.
- We preserve the deterministic path as the default and keep provenance from the assembled candidate.
- Validation can reject invalid outputs before they contaminate persisted normalized questions.

## Gating policy
Run the LLM only for candidates that match at least one of these signals:
- multiple-choice structure appears present but deterministic assembly leaves noisy or partial fields
- answer/explanation/reference contamination is detected inside `questionText` or options
- repeated ExamTopics chrome/vote/discussion noise survives deterministic cleanup
- confidence is below threshold but the candidate still looks salvageable

Do **not** run the LLM when:
- deterministic output is already high-confidence and schema-complete
- the candidate is too incomplete to anchor safely
- the input appears to contain multiple unrelated questions and cannot be split confidently

Recommended first-pass policy:
- one LLM attempt per candidate
- no auto-retry with prompt drift in v1
- invalid JSON or schema failure => mark `needs_review`
- low-confidence but valid cleanup => keep output with review flags

## Recommended strict schema
Keep the schema flat and small.

```json
{
  "question_text": "string",
  "options": [
    { "label": "A", "text": "string" }
  ],
  "correct_answers": ["A"],
  "explanation": "string",
  "references": ["string"],
  "review_flags": ["noise_removed"]
}
```

### Field rules
- `question_text`: cleaned stem only; no answer/explanation/reference/vote chrome
- `options`: empty array allowed if truly absent, but do not invent options
- `correct_answers`: labels only (`A`, `B`, etc.); empty array if not explicit
- `explanation`: cleaned explanatory text only; empty string if absent
- `references`: cleaned references only; empty array if absent
- `review_flags`: controlled flags indicating uncertainty or notable cleanup actions

### Suggested review flags (closed set)
- `noise_removed`
- `answer_inferred_from_block`
- `references_ambiguous`
- `explanation_ambiguous`
- `multiple_questions_suspected`
- `options_incomplete`
- `needs_human_review`

## Why not allow `multiple_questions` in v1
Recommendation: **do not** make `multiple_questions` part of the primary schema in this first version.

### Reasoning
- It expands the output from one candidate => one record into one candidate => many records, which complicates validation, scoring, persistence, and review.
- It can mask upstream segmentation defects instead of exposing them.
- It creates difficult provenance questions for source spans, ordinals, and confidence.

### v1 handling instead
If the model detects likely mixed questions, keep a single-object response and require:
- best-effort extraction of the dominant question only **if clearly anchored**
- `review_flags` including `multiple_questions_suspected` and usually `needs_human_review`
- no invention of missing sibling questions

If real samples show this is too limiting, add a separate v2 rescue path returning `questions[]`, but keep it out of the main contract for now.

## Recommended prompt (English)

```text
You are a careful data-cleaning function for exam-question blocks.

Your task is to convert one already-segmented raw question block into a single clean JSON object.

Rules:
1. Return JSON only. No markdown. No prose.
2. Output must match this exact shape:
   {
     "question_text": string,
     "options": [{ "label": string, "text": string }],
     "correct_answers": [string],
     "explanation": string,
     "references": [string],
     "review_flags": [string]
   }
3. Do not invent content.
4. If a field is missing or unclear, use an empty string or empty array.
5. Remove irrelevant noise such as vote counts, UI chrome, discussion prompts, page headers/footers, and duplicated site text.
6. Keep only the actual question stem in `question_text`.
7. Keep only answer choices in `options`.
8. Put answer labels in `correct_answers` only when explicitly supported by the block.
9. Put supporting rationale in `explanation` only when explicitly present.
10. Put citations or links in `references` only when explicitly present.
11. If the block seems to mix multiple questions, do not invent separate questions. Extract only the clearest single question if possible and add `multiple_questions_suspected` to `review_flags`.
12. Add `needs_human_review` whenever the block is ambiguous, incomplete, or contaminated.

Allowed review_flags:
- noise_removed
- answer_inferred_from_block
- references_ambiguous
- explanation_ambiguous
- multiple_questions_suspected
- options_incomplete
- needs_human_review

Example 1
INPUT:
Question #12 Topic 3
You need to configure Azure storage access. Which two actions should you perform? Each correct answer presents part of the solution.
A. Create a managed identity
B. Enable anonymous blob public access
C. Assign the Storage Blob Data Reader role
D. Rotate the tenant ID weekly
Correct Answer: A,C
Explanation:
Managed identities can authenticate to Azure resources. RBAC assignment grants the required data-plane access.
Reference:
https://learn.microsoft.com/azure/storage/blobs/authorize-access-azure-active-directory
Most Voted

OUTPUT:
{"question_text":"You need to configure Azure storage access. Which two actions should you perform? Each correct answer presents part of the solution.","options":[{"label":"A","text":"Create a managed identity"},{"label":"B","text":"Enable anonymous blob public access"},{"label":"C","text":"Assign the Storage Blob Data Reader role"},{"label":"D","text":"Rotate the tenant ID weekly"}],"correct_answers":["A","C"],"explanation":"Managed identities can authenticate to Azure resources. RBAC assignment grants the required data-plane access.","references":["https://learn.microsoft.com/azure/storage/blobs/authorize-access-azure-active-directory"],"review_flags":["noise_removed"]}

Example 2
INPUT:
QUESTION 44
A company plans to use Azure Policy. Drag and drop the effects to the correct descriptions.
A. Append
B. Audit
C. Deny
Answer: B
Reference: Microsoft Learn - Policy effects
Show Suggested Answer
Discussion 12 comments

OUTPUT:
{"question_text":"A company plans to use Azure Policy. Drag and drop the effects to the correct descriptions.","options":[{"label":"A","text":"Append"},{"label":"B","text":"Audit"},{"label":"C","text":"Deny"}],"correct_answers":["B"],"explanation":"","references":["Microsoft Learn - Policy effects"],"review_flags":["noise_removed","needs_human_review"]}

Example 3
INPUT:
Question 51
You need to select a service. A. Azure Functions B. Azure Kubernetes Service
Correct Answer: A
Question 52
You need to configure backup retention.
A. 7 days
B. 30 days

OUTPUT:
{"question_text":"You need to select a service.","options":[{"label":"A","text":"Azure Functions"},{"label":"B","text":"Azure Kubernetes Service"}],"correct_answers":["A"],"explanation":"","references":[],"review_flags":["multiple_questions_suspected","needs_human_review"]}

Now clean this input block.
```

## Tradeoffs

### Simpler schema benefits
- easier JSON validation and repair rejection
- easier downstream mapping to existing normalized question contract
- lower prompt complexity
- fewer ways for the model to fail structurally

### Simpler schema costs
- less expressive for partial provenance, uncertainty by field, and multi-question rescue cases
- review flags compress nuance into a small vocabulary
- some mixed blocks will still need manual review instead of automatic recovery

### Why this is still the right v1
The current bottleneck is not lack of expressive output richness; it is unreliable cleanup and structure on noisy candidate blocks. A constrained schema maximizes survivability and makes failures obvious instead of silently clever.

## Risks
- The model may still over-clean and drop meaningful wording.
- `correct_answers` may be extracted from contaminated text that belongs to a neighboring question.
- Mixed-question blocks may look valid enough to pass schema validation while still being semantically wrong.
- References and explanations can bleed into each other when the source block is badly assembled.

## Mitigations
- Keep the input bounded to one assembled candidate block plus minimal metadata.
- Validate strictly against the schema and reject unknown fields.
- Preserve raw candidate artifacts for audit.
- Feed LLM output into confidence scoring rather than bypassing it.
- Mark suspicious outputs for review even when JSON is valid.

## Exact first step for implementer
Add a design-only contract package for the new stage without calling any model yet:
1. define `llm_normalization` as an optional stage between candidate assembly and final normalization
2. add the strict schema above as a versioned contract in docs/code contracts
3. add prompt text as a versioned template artifact
4. define gating rules + failure handling in the parse job contract
5. add fixtures representing noisy single-question, contaminated-answer, and mixed-question candidate blocks for future tests

No provider wiring, no API client, and no runtime invocation in this first implementation pass.
