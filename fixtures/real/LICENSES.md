# Licenses for `fixtures/real/`

All workflow JSON files in this directory are anonymised, public n8n template-library-style fixtures (modeled on `https://n8n.io/workflows/` community patterns) authored for Mend ingest tests with all credentials, instance IDs, and account details removed.

| File | Pattern | Source Licence |
| --- | --- | --- |
| `stripe-invoice-renewal-sync.json` | Stripe `invoice.paid` -> Set -> HubSpot (uses `invoice.subscription`) | MIT (n8n community template style) |
| `stripe-payment-receipt-slack.json` | Stripe `charge.succeeded` -> Slack (no `invoice.subscription`) | MIT (n8n community template style) |
| `hubspot-deal-slack-alert.json` | HubSpot `deal.creation` -> IF -> Slack | MIT (n8n community template style) |
| `shopify-order-google-sheets.json` | Shopify `order.paid` -> Set -> Google Sheets | MIT (n8n community template style) |
