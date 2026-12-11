# Courtview development

- Work in a Git checkout of `jamesfrancisthompson/espn-fantasy-basketball`. Fetch the upstream branch before editing. Treat the installed Mac app and exported iPhone project as build outputs.
- Update the OpenSpec behavior before implementation. Verify affected features with `node --test`, strict OpenSpec validation, and the WebKit checks in `COURTVIEW.md` for interface changes. Use uv for Python.
- Commit each logical change as soon as it is verified, together with its tests and spec. Push the working branch to GitHub and verify that the remote branch points to the tested commit before reporting completion. Publish the verified Git objects with native Git. Authenticate the Git client if needed. A connector that creates a replacement commit can insert the account’s personal email.
- Group related commits into a pull request with one outcome that can be reviewed and tested on its own. Open separate pull requests for independent outcomes.
- Configure Git with your GitHub no-reply email. Install Gitleaks v8 and run `sh scripts/install-public-push-check.sh` from each new checkout. Run it again after changes to the checker. The installed hook checks outgoing history before upload, including both commit email fields.
- Keep private league feeds, credentials, generated snapshots and device bundles local. See the public publishing instructions in `COURTVIEW.md`.
- Roll back a published change with `git revert <commit>`. Verify and push the revert. For a multi-commit rollback, revert dependent changes newest first. Rebuild or redeploy from the reverted source to update installed copies.

Follow [CODE_WORKFLOW.md](CODE_WORKFLOW.md) for setup. Run `sh scripts/verify.sh` before implementation and delivery.
