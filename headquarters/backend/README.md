# Headquarters preorder dashboard

Independent Apps Script project: `1Fz1gUcJ37ZJdTxZHADPjPeleGFfeM66jvajuXeUnVcSK08UHvNnqWADX`.

- Upload Code.gs, Analytics.gs, HQ.html and appsscript.json to that project. The live project currently bundles Code.gs + Analytics.gs in its Code.gs file.
- Set `HQ_ADMIN_PIN` in that project's Script Properties. Never commit its value.
- Enable the advanced Google Sheets API v4 service with identifier `Sheets`; keep the readonly OAuth scope.
- Run `checkHeadquartersConnections` as the company deployment account to authorize read-only spreadsheet access and verify all seven stores.
- Deploy a web app executing as the company account. Orders are never included in doGet, static files, or JSONP. Every private RPC validates the HQ session before reading spreadsheets.
- Stable entry point: https://newleave8.github.io/lagrillia-menu/hq/
- Deployment: https://script.google.com/macros/s/AKfycbx2w5H2fT5LxlN5EnC80w9t3HWmYqRUz81X7SDfM5U7jxXE6ALPDYJ6Lqw1c38ub12Bdg/exec
- Default: this month, reservation date, all stores, non-deleted orders. Submission-date and status filters are optional. Max period 366 days. All matching orders contribute to aggregates; lists are paginated by 50.
- Failed store reads are explicitly listed and excluded from displayed totals. Invalid amounts are flagged and excluded from amount/average calculations.
- Headquarters cannot change store orders, acknowledgement status, or notifications. The OAuth manifest requests only spreadsheets.readonly.
- Reports refresh on explicit queries. Unconfirmed-order warnings refresh every 60 seconds only while the HQ page is visible, and on return to the page; browser suspension can delay refresh. Times use Asia/Seoul.
- Authentication: separate HQ password, server-side 16-hour sessions, 10 failed attempts per 15 minutes. Client session token is held in sessionStorage only. Logout revokes the server session.

Tests: `node test.cjs`. Uses synthetic orders only; no live customer data is copied to the repository.

## Reporting upgrade (version 2+)
- Unconfirmed warnings use the selected store, all dates, and `신규` state, independently of report date/state filters. Thresholds: 5/10/20/30/60 minutes, default 10. Today reservations first, then future, then past; 20 per page. Invalid/future submission timestamps are flagged, not guessed.
- `세트 · 메뉴 분석` loads details lazily with the same report filters, aggregating every matching order rather than only the visible order page.
- Set classification: exact current category `세트` defaults to set. Every other menu stays unknown unless explicitly classified in HQ. Per-store/menu overrides (`set`/`other`) are stored only in HQ Script Properties, with optimistic conflict detection; reverting to automatic deletes only this override. Store spreadsheets remain untouched. Current classification is applied to historical order snapshots; it is not a historical category audit.
- Set share denominator: reconciled orders with known set presence/absence. A set-containing order is known even with other unknown menus; no-set orders with any unknown menu are excluded. Missing/invalid details or order/detail sum mismatches are excluded from set metrics and flagged.
- Menu ranking aggregates identical trimmed menu names; line amounts include options. It uses valid detail rows, with reconciliation warnings when needed. Quantity is menu units, not guests.
- Paid-option ranking aggregates identical group + option names, using the price stored at submission; zero-price options are excluded. Uses totalQuantity directly, or per-menu quantity times menu quantity when totalQuantity is absent. Missing/broken price/quantity/JSON is flagged and excluded. Option share denominator is orders from sources whose detail read succeeded; including missing or invalid details is explicitly flagged.
- Menu/option names open a paginated matching-order list; opening details never acknowledges store orders.
- All metrics are expected preorder amounts, not actual settled sales or causal proof of upselling.

Validation: `node test.cjs` and `node ui-test.cjs` (synthetic fixtures only). Live seven-store connection diagnostic passed on 2026-11-29. Public and editor-test webapp navigation are blocked in the cloud browser by Google's “현재 파일을 열 수 없습니다” response; authenticated live screen testing remains pending.
