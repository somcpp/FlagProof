# FlagProof submission demo

Use the live Flagsmith rehearsal environment from the README. Keep the dashboard and FlagProof open side by side. Target about 75 seconds.

| Time | Show | Say |
|---|---|---|
| 0–10 s | Flagsmith segment with the `beta = true` rule and the override turned on | “We're rolling instant refunds out to invited Pro merchants in India. This rule only checks whether someone is in the beta.” |
| 10–28 s | Run FlagProof in live mode. Point to the two failing rows. | “FlagProof sends five synthetic identities through Flagsmith. The free merchant and the US merchant both receive the feature. The release is blocked.” |
| 28–44 s | In Flagsmith, add `plan = pro` and `region = IN` as required rules and save. | “I can fix this in the rollout config. The expected audience stays the same.” |
| 44–60 s | Rerun. Show five passes and two fixed cases. | “Same five identities, same contract. The two leaks are gone, and the invited Pro merchant in India still has access.” |
| 60–75 s | Approve the evidence and download the JSON. | “Approval runs every check again. The receipt records what Flagsmith returned, when we checked it, and who approved the evidence.” |

## Submission description

FlagProof catches feature flag targeting mistakes before rollout. Define representative identities and their expected flag state, run the checks against Flagsmith, and see exactly which users gained or lost access unexpectedly. A reviewer can approve a passing run after a fresh recheck and export the evidence. The same contract runs from the command line for CI or coding agents.
