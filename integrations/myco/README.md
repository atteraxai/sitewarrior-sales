# Myco × SiteWarrior — secure research intake

No separate VPS API or paid service is required: the bridge uses the project's existing Supabase RPC gateway. The public key is already shipped in the CRM; the independent `SW_MYCO_TOKEN` only permits ping, intake and own receipt status. No existing CRM records can be read by the runner. New and updated research must be manually reviewed in the CRM. No WhatsApp/Instagram/email sending, scraping automation or autonomous sales changes are enabled.

## Deployment

1. Apply `supabase/003_myco.sql` to the SiteWarrior project only (Supabase SQL Editor). It is additive, creates two RLS-protected tables, and does not change existing leads or grant access to them. All database functions use explicit grants; no key is created until an admin requests one. Verify the migration before exposing the UI.
2. Publish the latest `dist/` through the existing GitHub Pages branch or Pages workflow. In the CRM use **Integrations → Open Myco**, or the **Myco** module. Admin and Sales can review; Admin alone can create/revoke keys. `Last seen` records a successful runner ping/submission. Queued records are not pipeline revenue.
3. On the Mac or a Linux/VPS machine that already runs your Myco agent and Node 20+, clone/update the repository and install the narrowly scoped CLI. From the repository directory:

```sh
mkdir -p "$HOME/.local/bin"
install -m 755 integrations/myco/sitewarrior-myco.cjs "$HOME/.local/bin/sitewarrior-myco"
export PATH="$HOME/.local/bin:$PATH"
command -v sitewarrior-myco
```

Ensure the Myco runner service also has that directory on PATH (restart only your runner if needed). Use WSL/Linux or a trusted Node installation on Windows. Do not grant the secret to a generic shell, curl or node command; approve only the dedicated `sitewarrior-myco` executable. Review the installed code before use. The CLI uses a fixed SiteWarrior API origin and refuses redirects.

4. In the Myco agent's machine/session, request the credential from the owner:

```sh
myco secret request SW_MYCO_TOKEN --for-command sitewarrior-myco --reason "Submit research to SiteWarrior review queue only"
```

This feature is documented for Myco hub and agent computers v0.25.17 or later: https://github.com/myco-ai/myco/blob/main/docs/secrets.md. In SiteWarrior as Admin, select **Create intake key**, copy the token shown once, then enter it into the Myco App credential request. Do not paste it into chat, email, logs, or any repository. Issue distinct keys for different runners (up to 5 active; 90-day expiry). Revoke in the CRM if no longer used. If Myco Secrets is unavailable, update Myco through its official release procedure or use a trusted owner-operated secret environment; never put the token into agent instructions. Do not disclose it to the agent.

5. Run:

```sh
myco secret run --with SW_MYCO_TOKEN -- sitewarrior-myco ping
```

Expect `{ "ok": true, "version": 1, "scope": "submit-and-own-receipts" }` and a Last seen timestamp in the CRM. Then give `AGENT_INSTRUCTIONS.md` to the research agent. It should produce real, evidence-backed leads locally and call:

```sh
myco secret run --with SW_MYCO_TOKEN -- sitewarrior-myco submit leads.json
myco secret run --with SW_MYCO_TOKEN -- sitewarrior-myco receipt RECEIPT_UUID
```

For a retry use the same event ID and identical data. An idempotent retry returns the prior receipt; modified evidence needs a new external ID. Batch max 100, body max 350 KB, 500 new rows per key per rolling 24h, 1000 pending workspace-wide. The queue retains reviewed items for audit; console shows up to 100 newest/pending-prioritized. Review a new candidate or choose a possible duplicate. Approve creates a New/Review/$0 lead with source evidence; merge only fills empty contact/identity fields and adds a research activity without changing protected sales fields. Rejected, suppressed or closed leads cannot be merged. Reject an unwanted candidate without creating a CRM lead. The bridge never sends outreach. Use separate test workspace or explicitly reject a clearly labelled test candidate.

## Verify / recover

`node tests/myco.cjs` runs local validation and stubbed transport tests. `supabase/004_myco_checks.sql` runs role/grant checks and transaction-scoped integration tests with rollback in a database that has a configured admin. No real key is issued or leaked by that check. Check the CRM `Last seen` after the actual owner's Myco ping. If a key has leaked, revoke it in SiteWarrior, revoke its copy in Myco, and issue another. A new key changes receipt ownership; exact matching against existing CRM records remains in effect. Myco itself has no direct CRM read access; broader two-way task dispatch requires a separate intentionally scoped integration and is not included.
