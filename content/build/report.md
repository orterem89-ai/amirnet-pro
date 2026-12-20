# Content validation report (validator 1.0.0)

```json
{
  "vocab": {
    "total": 1041,
    "passed": 1041,
    "needs_review": 0,
    "failed": 0,
    "byLevel": [
      388,
      333,
      320
    ],
    "withIPA": 1041
  },
  "sc": {
    "total": 305,
    "passed": 305,
    "needs_review": 0,
    "failed": 0,
    "byDifficulty": [
      75,
      80,
      79,
      71
    ],
    "examPool": 100
  },
  "rs": {
    "total": 203,
    "passed": 203,
    "needs_review": 0,
    "failed": 0,
    "byDifficulty": [
      48,
      51,
      53,
      51
    ],
    "examPool": 67
  },
  "rc": {
    "total": 250,
    "passed": 250,
    "needs_review": 0,
    "failed": 0,
    "passages": 50,
    "examPassages": 8
  },
  "mockExams": {
    "full": 6,
    "short": 4
  }
}
```

## Automated checks

- Questions: 4 non-empty distinct options, exactly one key (index 0–3), Hebrew explanation, a Hebrew note for every distractor, English-only stem/options, known skill tag, difficulty 1–4, exactly one blank (SC), full-sentence options (RS), evidence sentence found verbatim in the passage (RC), exact and near-duplicate detection (token Jaccard ≥ 0.8), key-length outlier warning, answer-key balance.
- Vocabulary: required fields, Hebrew translation + Hebrew example translation present, example uses the word, unique headword, IPA generated from CMUdict.
- Passages: 150–700 words, ≥ 4 questions covering ≥ 3 question kinds, English only.
- Items that fail are excluded from the seed. Items with warnings are seeded as `needs_review`.
- Automated checks cannot prove linguistic correctness; every item was written and reviewed by the author, and the per-item record lives in the `content_validation` table.

## Issues

None.
