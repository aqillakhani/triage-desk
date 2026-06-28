# Evaluation report

_Generated 2026-06-28T15:57:32.144Z · model `claude-haiku-4-5` · 40 golden tickets._

## Headline

| Metric | Value |
| --- | --- |
| Category accuracy | **80.0%** (32/40) |
| Category macro-F1 | 0.78 |
| Priority accuracy | **90.0%** (36/40) |
| Priority macro-F1 | 0.84 |
| Reply quality (LLM judge) | **4.50/5** over 40 replies |
| Total eval cost | $0.15977 |
| Classify latency p50 | 2106ms |

## Category: per-class precision / recall

| Class | Precision | Recall | Support |
| --- | ---: | ---: | ---: |
| Billing | 100.0% | 57.1% | 7 |
| Bug | 100.0% | 90.0% | 10 |
| How-To | 62.5% | 100.0% | 5 |
| Account/Access | 57.1% | 66.7% | 6 |
| Feature-Request | 100.0% | 100.0% | 5 |
| Outage | 50.0% | 100.0% | 2 |
| Other | 100.0% | 60.0% | 5 |

## Priority: per-class precision / recall

| Class | Precision | Recall | Support |
| --- | ---: | ---: | ---: |
| P0 | 100.0% | 100.0% | 5 |
| P1 | 70.0% | 87.5% | 8 |
| P2 | 75.0% | 50.0% | 6 |
| P3 | 100.0% | 100.0% | 21 |

## Misclassifications

| Ticket | Field | Expected | Predicted |
| --- | --- | --- | --- |
| g03 | category | Bug | Outage |
| g03 | priority | P2 | P1 |
| g06 | priority | P1 | P2 |
| g09 | category | Billing | How-To |
| g11 | category | Billing | Account/Access |
| g19 | category | Account/Access | How-To |
| g20 | category | Account/Access | Outage |
| g22 | priority | P2 | P1 |
| g37 | category | Other | How-To |
| g38 | category | Other | Account/Access |
| g39 | priority | P2 | P1 |
| g40 | category | Billing | Account/Access |

> Note: a few golden tickets are deliberately ambiguous (multi-issue or terse), so < 100% accuracy is expected and healthy.
