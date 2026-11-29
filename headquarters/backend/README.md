# Headquarters preorder dashboard

Independent Apps Script project: `1Fz1gUcJ37ZJdTxZHADPjPeleGFfeM66jvajuXeUnVcSK08UHvNnqWADX`.

- Upload Code.gs, HQ.html and appsscript.json to that project.
- Set `HQ_ADMIN_PIN` in that project's Script Properties. Never commit its value.
- Enable the advanced Google Sheets API v4 service with identifier `Sheets`; keep the readonly OAuth scope.
- Run `checkHeadquartersConnections` as the company deployment account to authorize read-only spreadsheet access and verify all seven stores.
- Deploy a web app executing as the company account. Orders are never included in doGet, static files, or JSONP. Every private RPC validates the HQ session before reading spreadsheets.
- Stable entry point: https://newleave8.github.io/lagrillia-menu/hq/
- Deployment: https://script.google.com/macros/s/AKfycbx2w5H2fT5LxlN5EnC80w9t3HWmYqRUz81X7SDfM5U7jxXE6ALPDYJ6Lqw1c38ub12Bdg/exec
- Default: this month, reservation date, all stores, non-deleted orders. Submission-date and status filters are optional. Max period 366 days. All matching orders contribute to aggregates; lists are paginated by 50.
- Failed store reads are explicitly listed and excluded from displayed totals. Invalid amounts are flagged and excluded from amount/average calculations.
- Headquarters cannot change store orders, acknowledgement status, or notifications. The OAuth manifest requests only spreadsheets.readonly.
- No automatic refresh; the user explicitly queries current data. Times use Asia/Seoul.
- Authentication: separate HQ password, server-side 16-hour sessions, 10 failed attempts per 15 minutes. Client session token is held in sessionStorage only. Logout revokes the server session.

Tests: `node test.cjs`. Uses synthetic orders only; no live customer data is copied to the repository.
