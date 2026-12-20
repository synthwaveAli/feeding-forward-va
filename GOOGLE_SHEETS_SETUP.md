# Volunteer Registration Setup

The website is ready for sheet-backed registration, but the Google Apps Script
must be deployed from the Google account that owns the volunteer spreadsheet.
The website keeps registration disabled whenever availability cannot be verified,
rather than displaying unverified counts or claiming that a signup was saved.

## Deploy From Google Sheets

1. Open the private Google Sheet where volunteer registrations should be stored.
2. Select **Extensions > Apps Script** to create or open a script bound to that sheet.
3. Replace the script contents with `google-apps-script.js` from this project and save.
4. Select **Deploy > New deployment > Web app**. For an existing deployment, use
   **Deploy > Manage deployments > Edit > New version** instead.
5. Set **Execute as** to your account and **Who has access** to **Anyone**.
   Authorize spreadsheet access when Google prompts you. No email-sending
   permission is needed. Do not publish the spreadsheet
   itself; the web app exposes only session counts, not volunteer details.
6. Deploy and copy the web app URL ending in `/exec`. Set
   `window.GOOGLE_SHEET_WEB_APP_URL` near the bottom of `index.html` to that URL
   if it differs from the current one. Do not use the development `/dev` URL.
7. Open the `/exec` URL in a signed-out or private browser. It must return JSON
   containing `ok: true` and a `sessions` array, not HTML or a sign-in screen.
8. Reload the website. Availability should load and Register should become enabled
   when fewer than five registrations exist.

## Verify Registration

- Deploy the updated Apps Script and website together to restore direct registration.
  Updating the existing deployment keeps the `/exec` URL unchanged. A deployment
  still running the email-code version will not save a direct signup.
- Submit one signup with an email address you control. Confirm the new row in
  the private `Responses` tab before relying on the integration. No email code is
  sent or required; a successful submission reserves the spot immediately.
- The columns are `name`, `email`, `role`, `session`, `Submitted At (Eastern Time)`,
  in that order. Keep this order and the header row if editing existing data.
- Timestamps use Eastern Time (`America/New_York`), including daylight saving
  time, and display like `3/19/2026 3:00 pm`.
- Counts are calculated from rows matching the session name exactly. Existing
  rows count toward the five-person limit. Remove an entire registration row to
  cancel it; clearing only its name or email does not free the spot.
- The page refreshes availability every 30 seconds and when it becomes visible
  again. A successful signup also immediately uses the counts returned by Sheets.
- A server-side script lock serializes the capacity check and write. The sixth
  signup is rejected even if multiple visitors submit at the same time.
- Repeat signups with the same email for the same session are rejected.
- Connection errors leave the form filled in and do not claim success. If a
  response is lost after a write, check the sheet; retrying the same email will
  not add a duplicate.

## Registration Access

The public form validates email format but does not verify inbox ownership or
provide bot protection. Existing registrations remain unchanged.

If the email-code version was previously deployed, its pending requests do not
become registrations. In Apps Script **Project Settings > Script Properties**,
delete only entries whose keys start with `volunteer-verification:` to remove
leftover pending details and codes. The current script no longer uses them.

## Update Existing Sheets

1. Make a backup copy of the spreadsheet before removing the source column.
2. Replace the code in the bound Apps Script project with the updated
  `google-apps-script.js` and save.
3. Choose `cleanUpRegistrationSheet` from the function dropdown and click **Run**.
  This removes column E only when its header is `source`, converts existing ISO
  timestamps to Eastern Time, and labels column E `Submitted At (Eastern Time)`.
  Registration details and counts are preserved. Running cleanup again is safe.
4. Immediately select **Deploy > Manage deployments > Edit > New version > Deploy**
  so new registrations also use the five-column format. Updating the existing
  deployment keeps the website URL unchanged. Avoid taking signups between
  cleanup and redeployment, since the old version still writes six columns.
  The latest backend refuses new writes while a legacy `source` header remains,
  rather than placing a timestamp in the wrong column.

## Session Changes

January 3, 2027 is the only active session; the August 22 and November 21 sessions have been removed.
Existing earlier registrations in the spreadsheet are preserved and do not count
toward January availability. When changing a session, update both its button's
`data-session` in `index.html` and the matching
key in `VOLUNTEER_SESSIONS` in `google-apps-script.js`, then redeploy Apps Script.
The capacity is five volunteers per session.

## Local Checks

Run `node --test registration.test.js` and `node --check script.js`.
These tests mock Google services; a live deployment still needs the checks above.
Open `index.html` directly in a browser to preview the site.