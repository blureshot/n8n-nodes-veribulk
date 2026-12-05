# n8n-nodes-veribulk

This package adds [VeriBulk](https://veribulk.com/?utm_source=n8n&utm_medium=community_node&utm_campaign=veribulk_n8n) email verification to n8n.

Use it to verify addresses as they arrive in a workflow (form signups, CRM records, lead lists), run
bulk verification jobs, download filtered results and check your credit balance. VeriBulk checks
syntax, DNS, MX, disposable domains, role accounts and the mailbox, and labels
[catch-all domains](https://veribulk.com/catch-all-email-verification-api/?utm_source=n8n&utm_medium=community_node&utm_campaign=veribulk_n8n) as `catch_all`.

## Installation

Until the npm release is available, install the GitHub release in the custom nodes directory of a
self-hosted n8n instance:

```bash
mkdir -p ~/.n8n/nodes
cd ~/.n8n/nodes
npm install https://github.com/blureshot/n8n-nodes-veribulk/releases/download/v0.1.0/n8n-nodes-veribulk-0.1.0.tgz
```

Restart n8n after installation. Once the package is on npm, **Settings → Community Nodes → Install**
will accept the package name:

```text
n8n-nodes-veribulk
```

## Credentials

1. Create a [VeriBulk account](https://veribulk.com/?utm_source=n8n&utm_medium=community_node&utm_campaign=veribulk_n8n). New accounts start with 200 free credits.
2. In the dashboard open **API Keys and Webhooks** and create a key.
3. In n8n, create a **VeriBulk API** credential and paste the key.
4. Select **Save**. n8n validates the credential against the account endpoint.

Keep the key secret and never store it in workflow JSON, source control or browser-side code.

## Operations

| Resource | Operation | Description |
| --- | --- | --- |
| Email | Verify | Verify one address. Returns `status` (`valid`, `invalid`, `catch_all`, `disposable`, `unknown`), `reason`, `score`, `safe_to_send`, checks, provider, MX and typo suggestion. |
| Bulk Job | Create | Start a background job for a list of addresses. Duplicates are removed before credits are reserved. |
| Bulk Job | Get | Read status, progress and counts by job ID. |
| Bulk Job | Download Results | Get results as one item per row or as a binary CSV file. Filters: all, valid, safe, catch_all, invalid, unknown, partial. |
| Account | Get | Read credit balance, number of bulk jobs and webhook URL. |

One credit is used per unique address. `unknown` results are not charged for single checks and are
refunded automatically when a bulk job completes. See [pricing](https://veribulk.com/pricing/?utm_source=n8n&utm_medium=community_node&utm_campaign=veribulk_n8n).

## Example workflows

**Verify new signups before they reach your CRM**

1. Trigger: a form, webhook or CRM "new contact" node.
2. **VeriBulk → Email → Verify** with the email field mapped from the trigger.
3. **If** node on `{{$json.safe_to_send}}` (or `{{$json.status}}`): send valid contacts on, route
   `catch_all` to a review list and drop `invalid` and `disposable`.

**Clean a list in the background**

1. **VeriBulk → Bulk Job → Create** with addresses joined by new lines.
2. **Wait** node (or poll **Bulk Job → Get** in a loop until `status` is `completed`).
   You can also point the VeriBulk webhook (event `bulk.completed`) at an n8n **Webhook** trigger.
3. **VeriBulk → Bulk Job → Download Results** with filter **Safe** and output **One Item per Row**.

## Development

Node.js 22.22 or newer is required.

```bash
npm ci --ignore-scripts
npm run lint
npm test
```

The package has no runtime dependencies.

## Links

- [VeriBulk](https://veribulk.com/?utm_source=n8n&utm_medium=community_node&utm_campaign=veribulk_n8n) and [API documentation](https://veribulk.com/api-docs/?utm_source=n8n&utm_medium=community_node&utm_campaign=veribulk_n8n)
- [OpenAPI 3.1 spec](https://veribulk.com/openapi.yaml)
- Python SDK: [veribulk-python](https://github.com/blureshot/veribulk-python), Node.js SDK: [veribulk-node](https://github.com/blureshot/veribulk-node)
- Support: [support@veribulk.com](mailto:support@veribulk.com)
- Bug reports: [GitHub Issues](https://github.com/blureshot/n8n-nodes-veribulk/issues)

## License

[MIT](LICENSE.md)
