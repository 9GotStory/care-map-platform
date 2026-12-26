# D1 backup and restore

Every command here acts on a **remote** database. Find each database ID in `cloudflare.config.ts`.

## Undo a recent change with Time Travel

[Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) is always on and needs no setup. On the Free plan you can restore a database to any minute of the last 7 days.

Record a bookmark before a risky migration:

```bash
pnpm exec cf d1 time-travel get-bookmark <database-id>
```

Restore to that bookmark, or to a point in time:

```bash
pnpm exec cf d1 time-travel restore <database-id> --bookmark <bookmark>
pnpm exec cf d1 time-travel restore <database-id> --timestamp "2027-01-15T09:30:00+07:00"
```

A restore overwrites the database in place and cancels running queries. It prints the previous bookmark, which you can restore to undo it.

## Keep a copy outside of D1 with a SQL export

Use an export for anything older than the Time Travel window. `cf d1` has no export command yet, so call the [export API](https://developers.cloudflare.com/api/resources/d1/subresources/database/methods/export/) with an API token that has **Account** > **D1** > **Edit** permission:

```bash
export CLOUDFLARE_ACCOUNT_ID=<account-id>
export CLOUDFLARE_API_TOKEN=<api-token>
DATABASE_ID=<database-id>

api="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/d1/database/$DATABASE_ID/export"
body='{"output_format":"polling"}'

# Poll until the export completes: an export that is not polled is cancelled.
while true; do
  result=$(curl --fail --silent --show-error "$api" \
    --header "Authorization: Bearer $CLOUDFLARE_API_TOKEN" --json "$body" |
    jq --exit-status .result) || break
  status=$(jq --raw-output .status <<<"$result")
  if [ "$status" = complete ]; then
    url=$(jq --raw-output '.result.signed_url // .signed_url' <<<"$result")
    curl --fail --silent --show-error --output backup.sql "$url" && echo "Saved backup.sql"
    break
  elif [ "$status" = error ]; then
    jq --raw-output .error <<<"$result" >&2
    break
  fi
  body=$(jq --compact-output '{output_format: "polling", current_bookmark: .at_bookmark}' <<<"$result")
  sleep 2
done
```

- **Other requests to the database wait** while an export runs, so export outside working hours.
- **`backup.sql` contains real data.** Store it somewhere access-controlled and never commit it.
- **Virtual tables** such as full-text search indexes are not included in a standard export.

To export on a schedule into R2 storage, see Cloudflare's [Export and save D1 database](https://developers.cloudflare.com/workflows/examples/backup-d1/) guide.
