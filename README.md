# FlagProof

FlagProof turns a release audience into repeatable checks against Flagsmith. Give it the cohorts that should see a feature, the cohorts that should stay off, and optional expected configuration values. It evaluates each case using the same Flags API applications use, highlights mismatches, and lets a reviewer approve the evidence after a fresh run.

**Toggle Wars · Track 02 — AI Agents and Feature Flags.** FlagProof is a deterministic developer tool. Its JSON output and exit codes also let a coding agent or CI job run a rehearsal and show the reviewer the exact cases that failed.

## Run locally

Requirements: Node.js 22 or later.

    npm start

Open `http://127.0.0.1:4173`. Select **Offline demo · broad targeting** and run it to see two unintended exposures. Select **Offline demo · corrected targeting** and rerun to see the same five cases pass. Enter a reviewer name and approve the evidence. Download the JSON to see the initial results, fresh recheck and review timestamp.

## Reproduce the live Flagsmith demo

1. Create a Flagsmith project and use a dedicated rehearsal environment. The cloud dashboard works, as does the [official Docker setup](https://docs.flagsmith.com/deployment-self-hosting/hosting-guides/docker).
2. Create the `instant_refunds` boolean feature with its environment default **off**.
3. Create a segment called `Instant refunds beta`. Configure its initial audience with a single `beta` equals `true` rule. In the rehearsal environment, give that segment a flag override that turns `instant_refunds` **on**.
4. Copy `.env.example` to `.env` and enter the rehearsal environment's **client-side SDK key** under `FLAGSMITH_ENV_KEY`. Use the default cloud URL or set `FLAGSMITH_API_URL=http://localhost:8000/api/v1/` for local Flagsmith. Start or restart FlagProof, select **Live Flagsmith environment**, and run the rehearsal.
5. Check the two exposed cohorts: a free beta account in India and a pro beta account outside India. Edit the segment so **all three rules** must match: `beta` equals `true`, `plan` equals `pro`, and `region` equals `IN`. Keep the flag default off and the segment override on.
6. Rerun in live mode through the same browser tab. All five cases should pass and the comparison should show two fixed cases. Approve evidence and export the receipt.

The built-in contract uses synthetic `rehearsal-*` identifiers. Each request sends an identity and its traits as transient through Flagsmith's [Flags API](https://docs.flagsmith.com/integrating-with-flagsmith/flagsmith-api-overview/flags-api). An HTTP error or missing flag blocks the rehearsal. Use unique synthetic identifiers and a dedicated environment so existing identity overrides cannot interfere with the demo.

## CLI and custom contracts

Edit the **Audience contract** field in live mode or pass a JSON file to the CLI.

    npm run check -- contracts/instant-refunds.json
    npm run check -- contracts/instant-refunds.json --demo=broken
    npm run check -- contracts/instant-refunds.json --demo=fixed

Use `node --env-file-if-exists=.env cli.mjs contracts/instant-refunds.json` when you need clean JSON on stdout. Exit codes are `0` for passing, `1` for mismatches, and `2` for configuration or evaluation errors.

Each case has an `id`, `label`, `traits` and `expected.enabled`. Add `expected.value` to check a remote config value exactly, and `reason` to explain the cohort. The sample includes both positive and negative cases. Add one case per supported boundary, including missing traits where the intended default matters.

FlagProof reads evaluated flag states using the client-side key. The reviewer approves a timestamped snapshot for rollout review. Flag configuration changes happen separately in Flagsmith. Reports stay in memory for the 15-minute review window, and the downloaded JSON is the portable record. The browser comparison shows the change since the previous run of the same contract, environment and source in the current tab. Results cover the provided cases at evaluation time.

## Verify

    npm test

Tests cover targeting, remote values, transient request construction, missing or unavailable flags, input validation, and the approval flow.
