# Courtview development

- Work in a Git checkout of `jamesfrancisthompson/espn-fantasy-basketball`. Fetch the upstream branch before editing. Treat the installed Mac app and exported iPhone project as build outputs.
- Update the OpenSpec behavior before implementation. Verify affected features with `node --test`, strict OpenSpec validation, and the WebKit checks in `COURTVIEW.md` for interface changes. Use uv for Python.
- Commit each completed change with its tests and spec. Push the working branch to GitHub and verify that the remote branch points to the tested commit before reporting completion. If command-line credentials are unavailable, use the authenticated GitHub connection and fetch the result back into the checkout.
- Keep private league feeds, credentials, generated snapshots and device bundles local.
- Roll back a published change with `git revert <commit>`. Verify and push the revert. For a multi-commit rollback, revert dependent changes newest first. Rebuild or redeploy from the reverted source to update installed copies.
