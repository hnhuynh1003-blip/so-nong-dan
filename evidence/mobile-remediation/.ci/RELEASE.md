# Rice First verification and release

The workflow runs on a standard Ubuntu GitHub-hosted runner for this public repository. Before enabling it, the owner checks Actions storage headroom and confirms that paid overage is disabled or blocked by the account budget. Then set repository Actions variable `RICE_FIRST_CI_FREE_APPROVED` to `true`. Screenshots and logs use synthetic data and the uploaded artifact expires after three days.

## Baseline bootstrap

Push the CI files to `ci/rice-first-bootstrap`. This branch runs the current test harness against the exact deployed baseline `16de58f629de6d1045f35bf66ae030a381399d48`. After enabling a previously skipped run, push a CI-file change on that branch to start fresh verification. A skipped job is never a pass. Read the job conclusion and open the downloadable evidence from the run. Advance engineering to the CI commit only after the baseline run passes. Keep the deployment ref at its current SHA throughout bootstrap.

## Subsequent Work releases

1. Use ChatGPT Work and GitHub to prepare an engineering commit. Runtime changes require a new release identifier shared by the app and worker, plus matching worker asset hashes. Use a regular push to `engineering/rice-mobile-v1`.
2. Require a successful **Verify exact Rice First source** job from the push event. Match the run `head_sha` and the source SHA in `release-integrity.json` to the exact proposed commit. Check the service-worker hash, all three suite results, and five screenshots in the evidence. A canceled, skipped or missing job blocks promotion.
3. Keep device acceptance with Owner. After the release is authorized, read the current engineering and preview refs. Confirm the proposed commit is still the approved engineering SHA and descends from the current preview SHA.
4. Use the GitHub ref update with the preview SHA as the expected old value and with force disabled to advance `preview/rice-first-v0.1` directly to the verified commit. A different SHA, squash, merge commit or cherry-pick requires its own qualifying CI run. On a moved preview ref, recheck before proposing promotion.
5. Read back the preview SHA and confirm the existing Pages deployment completed at that SHA. Preserve the existing Pages publishing source and URL.

The verification workflow has read-only repository access and contains no publishing job.

RF-01 requires a fresh bootstrap push after the repository variable is configured. Check that the verification job starts before treating the approval condition as confirmed.
