# Morning report

Good morning. Here is what the night shift did.

- Shift started: 2026-12-17T00:51:01.302Z
- Report written: 2026-12-17T09:30:36.263Z
- Model: Omega agents on minimax-cn:MiniMax-M3; code fixes drafted by Tirion
- Issues triaged: 10
- By type: bug 5, feature 2, docs 2, question 1
- Duplicates spotted: #5 -> #1
- Tirion draft fixes: #1 tests-pass (nightshift/fix-issue-1); #6 tests-pass (nightshift/fix-issue-6); #7 tests-pass (nightshift/fix-issue-7); #9 tests-pass (nightshift/fix-issue-9)
- Process restarts: 0

| Issue | Title | Type | Priority | Duplicate of | Tirion fix |
|---|---|---|---|---|---|
| #1 | Discount over 100% makes the total negative | bug | high |  | tests-pass |
| #2 | Add support for gift cards | feature | medium |  |  |
| #3 | Typo in README: 'shopping-cart helper' should mention inventory | docs | low |  |  |
| #4 | How do I format a price in euros? | question | low |  |  |
| #5 | Negative total when discount percentage is above 100 | bug | medium | 1 |  |
| #6 | reserve() allows stock to go negative | bug | high |  | tests-pass |
| #7 | Crash when items is undefined | bug | medium |  | tests-pass |
| #8 | Document the inventory functions | docs | low |  |  |
| #9 | formatPrice rounds badly for 1.005 | bug | medium |  | tests-pass |
| #10 | Feature request: bulk discount tiers | feature | medium |  |  |

Needs you: review the Tirion draft branches before merging. SonarQube is not connected yet, so no fix has been merged.

Full timeline: runs/night-shift.log
