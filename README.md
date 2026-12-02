# TIPS Exporter (Chrome extension)

TIPS Exporter keeps a local library of XENTRY TIPS LIs and attachments up to date. It runs inside your logged-in TIPS tab, checks recent index changes, and downloads only changed or missing files into their existing folders. New PDFs undergo required cleanup of `D7MASALL`, download/print stamps and metadata before saving. Older versions and attachments are preserved.

**Contents:** [Install](#install) · [Case Inspector](#case-inspector) · [WhS rating](#whs-rating) · [Shared index folder](#shared-index-folder) · [Saved documents folder](#saved-documents-folder-and-verification) · [LI Library layout](#li-library-layout) · [On the TIPS page](#on-the-tips-page-last-sync-and-refresh) · [What a sync requests](#what-a-sync-requests-from-tips) · [Attachments from earlier versions](#attachments-from-earlier-versions) · [Download LI documents](#download-li-documents) · [PDF scrubbing](#automatic-pdf-scrubbing) · [Bulk export](#advanced-bulk-export) · [Troubleshooting](#troubleshooting) · [For developers](#for-developers)

**Version 1.23.1:** library sync saves each LI's details file again. Since 1.16.0, a sync into the documents folder saved new versions as PDF only (`LI…_v3.pdf` without `LI…_v3.json`), although it reads that topic data anyway. In the [LI Library layout](#li-library-layout) the newest version's `LI…_vN.json` is now saved beside its PDF, at no extra request. LIs whose newest version is missing it are caught up by the normal sync with one small request each and no downloads, within **Most documents to request in one sync**. An existing details file is never replaced, and earlier versions' details files are not fetched.

**Version 1.23.0:** the separate **TIPS Reader – Ratings** extension is now part of TIPS Exporter. Hidden workshop-support ratings are shown on cases with a **Hidden** label, and a **WhS rating** panel in the left filter column shows average ratings per case opener and a team ranking. Its saved rating log carries over; remove the separate extension after updating. See [WhS rating](#whs-rating).

**Version 1.22.4:** folder access that Chrome resets (after a restart, or when the last extension page closes unless *Allow on every visit* was chosen) is renewed with one click: Library shows **Allow folder access**, which opens a small window that asks for the index and documents folders and resumes saving the index. Choose *Allow on every visit* when Chrome asks so it does not ask again. Also, automatic sync catches up as soon as a TIPS tab that Chrome put to sleep in the background is shown again (Chrome freezes or discards background tabs to save energy and memory, and a sleeping tab cannot run the 10-minute check). Every timer check now records its outcome, so *automatic sync overdue* names the reason: tab asleep, no TIPS tab open, documents folder needs access, TIPS busy, or the background timer not running.

**Version 1.22.3:** automatic library sync no longer stops after the sync when TIPS opens if the index folder needs access again (for example after a Chrome restart); progress is kept in Chrome until access returns. The sync indicator turns amber and says *automatic sync overdue* (with the reason when known) instead of staying green when two intervals pass without a sync.

**Version 1.22.2:** Folder settings is always clickable, and the index folder no longer drops out with *"message channel closed before a response was received"*. A TIPS tab that does not answer (for example a frozen background tab) is now reported with a clear message within 10 seconds instead of stalling the request, a tab lock left behind by a stopped extension worker expires after 90 seconds, and a closed channel on load is retried once.

**Version 1.22.1:** fixes the missing Cases tab when the early inspector startup is missed. Inspector scripts also initialize with the drawer; Cases remains visible with recovery instructions if startup fails.

**Version 1.22.0:** adds a passive [Case Inspector](#case-inspector) for case metadata, rating candidates, communication candidates, and searchable API captures. No extra permissions or backend requests.

**Version 1.21.0:** the documents folder can be the library that **LI Organizer** builds, and a sync asks TIPS for less.

| Change | In short | Details |
|---|---|---|
| LI Library layout | Newest version in the document folder, earlier ones in **Older versions**, new documents in group folders. The previous version is moved down when a new one arrives. | [LI Library layout](#li-library-layout) |
| Last-sync indicator | An entry in the Reader's grey bar shows when TIPS was last checked and what was found. | [On the TIPS page](#on-the-tips-page-last-sync-and-refresh) |
| Page refresh | After a sync saves new or changed documents, the TIPS page reloads once. | [On the TIPS page](#on-the-tips-page-last-sync-and-refresh) |
| Limit per sync | **Most documents to request in one sync**, 50 by default. | [What a sync requests](#what-a-sync-requests-from-tips) |
| Fewer repeat requests | One attachment under several names counts as one; an attached PDF that cannot be cleaned is no longer retried on every sync. | [What a sync requests](#what-a-sync-requests-from-tips) |
| No `(Requested)` label | New document folders and the folders inside ZIP downloads are named `LI number - Title`. Existing labelled folders are still recognised and are not renamed. | [What's inside each zip](#whats-inside-each-zip) |
| Tests without Node | The folder-module tests can run in headless Chrome. | [For developers](#for-developers) |

**Compatibility:** an index CSV written by 1.21.0 has no new columns and opens in 1.20.2 or later. The new settings (layout, limit, page refresh) are stored per browser, not in the index.

**Version 1.20.4 (QA fixes):**
- Saving an attachment from an earlier version could freeze the TIPS tab. This happened when its long filename clashed with a current attachment. The version tag is now kept and only the name before it is shortened.
- With auto-approve and auto-continue on, an LI that always failed (for example, topic data returning HTTP 404) produced new batch ZIPs without end. Auto-continue now stops when a batch saves nothing.
- HTTP 429 and 408 responses are retried, honouring `Retry-After`, instead of being treated as final. Before, a rate-limited PDF could mark its LI exported without the file.
- Earlier-version attachments are now read from v1 when a document folder is newly created. Before, the shared index log skipped them. An earlier-version attachment that TIPS no longer serves, or that cannot be scrubbed, is reported once. Library sync no longer retries the whole LI for it on every run.
- PDF cleanup now ignores spacing and kerning for every rule, not only `D7MASALL`. This covers user IDs and custom strings drawn one character at a time.
- Re-saving the index CSV with different line endings or quoting is no longer reported as "changed outside this installation".
- When automatic sync starts without folder access, the missing permission is now reported. Before, sync silently did nothing.
- Other fixes:
  - Empty attachments are skipped instead of failing the LI.
  - Titles starting with an apostrophe survive a CSV save and load.
  - Topic IDs with leading zeros are kept as written.
  - Folder names ending in `.{a}.{b}` are made fully portable.
  - Settings no longer overwrites unsaved edits while a sync updates its status.
  - The page-size value reported by the page is capped at 500.

**Compatibility:** versions 1.20.1 and earlier reject an index CSV that contains the `prior_attachments_checked` column, which 1.20.2 added. Use 1.20.2 or later on every PC that shares an index folder.

**Version 1.20.3:** **Folder repair options** is laid out as a panel. Each action is a full-width button with its description underneath, the actions are separated by dividers, and expandable sections show an open/closed arrow.

**Version 1.20.2:** the record of which earlier versions were checked for removed attachments is now saved in the portable index CSV, in the new optional `prior_attachments_checked` column. Before this, it lived only in the extension's browser storage. Loading an update from a different folder or choosing the documents folder again wiped that storage, and **Get attachments from earlier versions** started over. Checks made by earlier 1.20.x versions that are still in this browser are kept, and each LI is copied into the CSV the next time it is processed.

**Version 1.20.1:** fixes `Failed to execute 'getFileHandle' on 'FileSystemDirectoryHandle': Name is not allowed.` Chrome's folder API refuses some names that Windows accepts: `~` anywhere, invisible characters such as zero-width spaces, soft hyphens and direction marks, leading dots, `.lnk`/`.url`/`.local`/`.scf` endings, and reserved names such as `CON` or `desktop.ini`. New files and folders now get a portable name: `Debris~1.png` is saved as `Debris_1.png`, invisible characters are dropped, and `link.url` becomes `link_url`. An identical copy you already saved under the old `~` name is recognised and not saved again. LIs that failed with this error are retried on the next sync or catch-up run.

**Version 1.20.0:** attachments that a later revision removed are now saved too. Photos and files that only older versions of an LI listed (for example thermostat debris photos dropped in v25 of a 33-version LI) are found by reading each earlier version's topic data once, and are saved in **Attachments and Links** beside the current ones. This applies to every ZIP download and to Library sync. For documents already in your library, run **Library → Folder repair options → Get attachments from earlier versions** once. See [Attachments from earlier versions](#attachments-from-earlier-versions).

**Version 1.19.0:** automatic Library sync now repeats in the background every **10 minutes** by default. Change **Check every (minutes)** in **⚙ → Automatic library sync** or **Folder settings → Documents folder**. One browser-wide schedule coordinates open TIPS tabs and skips busy runs. New PDFs still receive required cleanup, older files are preserved, and manual ZIP tools remain under Advanced.

## Install

1. Download this repository with **Code → Download ZIP** and extract it to a permanent folder. Open the extracted repository folder that contains `manifest.json`.
2. In Chrome, open `chrome://extensions` and switch on **Developer mode** (top right).
3. Click **Load unpacked** and select the extracted folder that directly contains `manifest.json`. The extension card must show **1.23.1**.
4. Optional: pin the extension to the toolbar (puzzle icon, then the pin).

Needs Chrome 111 or newer.

**Updating:** unzip the new release to the same place (replacing the files), click the reload icon on TIPS Exporter in `chrome://extensions`, and reload the TIPS tab. Your folder selections, session settings, custom scrub rules, progress and recent downloads are kept. Required PDF cleanup is enforced even if an older installation had disabled scrubbing. The previous all-data-files default switches to PDFs/attachments only on the first upgrade; custom file selections are preserved. You can re-enable any data files under **⚙ → Advanced ZIP contents**. A batch or interrupted download prepared under an older PDF cleanup policy or layout must be prepared again; completed export progress is unchanged.

## Case Inspector

After updating the extension, reload your XENTRY tab, open **TIPS Exporter → Cases**, and open a case normally. Visit its communication/history sections to capture the responses they load.

- **Overview:** rating candidates and returned metadata with their exact JSON field paths and source request. Zero is a real returned value; absent/null ratings are **Unavailable**. Unknown rating scales are not converted to stars.
- **Communication:** candidate message/comment/reply fields, including additional entries if the server sends them. A field-name match does not prove a message is internal, hidden, or otherwise absent from the normal page.
- **Raw data:** expandable request/response JSON, method, URL, HTTP status and timing. Search filters captured records across their fields. **Copy JSON** and **Export JSON** include all matching records in the selected context.
- **Case / page context:** defaults to the current route. Captured requests remain grouped by the page where they started, even when responses finish after navigation. Select an earlier context to inspect it. This is contextual attribution, not verified ownership of every returned object.
- **Pause capture** stops retaining new responses and cancels pending observer reads; **Clear all captures** removes the tab's capture history. Neither changes the case or sends a backend request.

Capture observes the page's same-origin `/tips/<service>/api/` fetch/XHR calls while viewing cases, plus case-service/case endpoints elsewhere. It does not capture WebSockets, service-worker-only requests, file downloads, cross-origin services, or server-to-server communication. Authentication/current-user endpoints are excluded. Unknown endpoints outside this scope are not probed.

Bodies must be JSON and no larger than 256 KiB. The observer reads at most 16 body streams concurrently, each for at most 10 seconds; omissions have an explicit reason. Each world keeps a bounded mirror of up to 100 records / 2 MiB serialized data. Old records are evicted with a visible counter. Individual strings are capped at 16,000 characters and sanitization at 5,000 values / 20 levels; truncations are marked in the captured JSON. Summary lists and message previews also have display limits. Raw data shows the retained JSON, but cannot restore omitted or truncated data.

Headers/cookies are not collected. Named authentication fields, bearer strings and signed URL parameters are redacted before the page bridge and again at the viewer boundary. This is **not a general personal-data scrubber**: case text, names, vehicle identifiers and other personal information may remain in copied/exported JSON. Captures stay in this tab's memory until you explicitly export/copy them; reload or tab closure clears them.

The Inspector can only show information XENTRY returns to your browser. It cannot retrieve backend-only messages or fields withheld by the server. The initial schemas are heuristic because saved HTML/MHTML does not include the original API response bodies. Live XENTRY verification is still required to confirm actual rating/message field names.

## WhS rating

TIPS Exporter includes what the separate **TIPS Reader – Ratings** extension did. Nothing needs to be switched on: reload the TIPS tab after updating.

- **Hidden ratings are shown.** When a case's workshop-support rating has been set but XENTRY hides it from your view, TIPS shows the stars anyway, with a grey **Hidden** label beside them. Hover over the label to see the rating. Only the copy of the case data that your own TIPS tab already received is changed; nothing is sent to XENTRY and the case itself is not modified.
- **WhS rating panel.** A panel at the bottom of the Reader's left filter column shows average WhS ratings per case opener.
  - **Person:** pick an opener (yourself by default) to see their average for this month, 6 months, 12 months and all time. **By month** lists each month.
  - **Team:** everyone ranked by average for 6 months, 12 months or all time. Openers with fewer than 3 rated cases are greyed and listed last. Click a name to open their Person view.
  - **↻** checks for new ratings now. The panel also checks on its own every 10 minutes while the tab is visible.
- **Save log to CSV…** keeps a copy of the rating log in a CSV file you pick (`case_id, rating, date, opener, modified`). It is rewritten whenever a rating is added. Chrome may ask you to allow the file again after a restart: click **Reconnect**. Choosing an existing CSV merges its ratings in.

**What it requests:** the first time, the panel reads your team's whole case list once and opens each case to read its rating, four at a time. After that it reads only the newest page of the case list and opens just the cases changed since the last check, which is usually none. Cases you open in the Reader are picked up without extra requests. The rating log holds rated cases only.

**Where it is stored:** the rating log (`trr.log.v1`), the last-check mark and the panel's view settings are kept in the XENTRY site's local storage in this browser, under the same names the separate extension used, so its log carries over. Clearing XENTRY's site data removes them; the CSV copy is kept.

**If you used the separate extension:** remove **TIPS Reader – Ratings** in `chrome://extensions`. While it is still installed, its panel is shown and TIPS Exporter's stays out of the way, so the two never sync at the same time.

The [Case Inspector](#case-inspector) shows a revealed rating as visible (`wsRatingVisibility: true`), as the Reader receives it.

## Shared index folder

1. Open **Library → Folder settings**. You can also open **Extension options** from the extension's Chrome Details page.
2. Click **Choose folder…** in the extension Settings tab. Select a permanent folder, such as `Documents\TIPS-Index`, outside the extension's installation folder, and allow read/write access.
3. Select the existing progress CSV in **Index filename**, or keep `_progress_log_all_documents.csv` to create a new one. When there are several CSV files, choose the index from the filename suggestions.
4. Click **Use this folder and index**. An existing index is validated and loaded automatically. If that filename does not exist, the current browser index/progress is written there, including an empty index if you have not built one yet.

The file is checked before loading the index when TIPS opens. Building an index, checking for new topics, importing a log, and approving a batch automatically update the same CSV. Preparing or discarding a batch does not mark its topics as exported. The CSV records LI numbers, versions, titles, index order, modification dates, exported/pending status, batch numbers and export dates; it does not copy session credentials or extension settings.

**Future versions:** updating the same unpacked extension in place retains the folder selection. A separate installation can select the same folder and CSV to restore progress. Chrome requires a folder picker; typing an absolute Windows path cannot grant access. If Chrome expires or revokes access, choose **Allow folder access** and then **Check & sync** in the folder Settings tab. Chrome may offer a persistent permission choice.

**When something goes wrong:** folder status appears in Library and Settings. If permission is lost, the folder is unavailable, or a write fails, the newer progress stays in Chrome and auto-continue pauses. Restore access and choose **Check & sync** to save that pending progress. A missing configured index is not silently recreated; reconnect its folder/file to initialize it from the browser copy.

If the file was changed elsewhere and the browser also has unsaved changes, both copies are retained and a conflict is shown. Save the browser copy with **Bulk export → Save log** before deciding which one to keep. **Reload folder index** explicitly adopts the file and replaces cached progress after confirmation. Disconnect leaves the browser copy available. Finish or discard an active/prepared/interrupted export before switching or reloading the index source. An older tab cannot overwrite progress committed by another tab; review the newer index if a stale-tab message appears.

The selected index CSV is updated in place. Library updates save directly to the documents folder; Advanced ZIP exports use Chrome's download location. Shared folder storage is intended for one active exporter installation at a time; it is not a multi-user database or a live filesystem watcher. Use **Check & sync** or reload TIPS to adopt changes made while the page was already open.

## Saved documents folder and verification

1. Open **Library → Folder settings → Choose documents folder…**.
2. Choose the **parent containing your LI/GI document folders**, including any batch subfolders. Select your archive, not the extension installation folder or an individual LI folder.
3. Set the attachment subfolder used inside each LI; the default is **Attachments and Links**. Click **Use this documents folder**.
4. In **Library**, click **Scan & verify** to compare the folder with the loaded index/progress log. Use the shared index folder above, or import a log under Advanced first.
5. Click **Sync now** to check recent TIPS changes and save indexed changes and missing files in one step. **Download indexed documents missing from this folder** is on by default; turn it off to update only folders already present. **Folder repair options → Update saved documents** uses the loaded index directly without a new search.

The inventory lists saved and missing PDF versions, empty/invalid PDFs, duplicate LI/GI folders, documents outside the index, and missing or size-changed indexed attachments. It distinguishes folders **marked exported but missing** from **pending documents not yet saved**. Required-document/version totals exclude known PDF exceptions; the full catalogue total stays visible. Download the complete **inventory CSV** for every document, its folder path, exceptions, local attachments, and discrepancies. Scans and folder updates preserve exported/pending status.

**Local attachment inventory:** use **Scan & verify** once after upgrading. It recursively reads the configured attachment subfolder and records relative filenames, byte sizes, and last-modified times in the main progress CSV's optional `attachment_inventory` column. New paths are added; previous paths and expected sizes remain even if a file disappears or changes size. A scan does not silently accept a missing or changed file as the new baseline. No separate scanner or TIPS requests are needed. These records travel with the index to future installations. If no index folder is connected, they remain in Chrome and are included by **Save log**; connect an index folder for automatic CSV saves.

**Verification scope:** filenames, required versions from v1 through the indexed version, and a nonempty PDF header. This does not validate every PDF page. Attachment scans compare names and sizes; they do not hash contents or establish whether additional attachments exist online. Selected updates fetch the current attachment list and compare downloaded contents only when the document has an indexed version/date change, a missing required current PDF, missing tracked attachments, or a retryable/interrupted update. Repairing only an older PDF gap skips unchanged current attachments.

**Index errors and exceptions:** the optional `document_exceptions` CSV column stores document-version errors with a reason and date. Confirmed unavailable versions (including version-PDF 404 responses) and PDFs rejected as encrypted, damaged, unsupported, or unreadable become exclusions for that exact version. They leave the routine download list and required coverage counts. A document with every expected version excluded leaves the required-document denominator only if it has no attachment expectations or retryable errors; PDF exceptions never hide missing attachments. The catalogue and bulk progress are retained. Network/session errors, attachment download errors, write failures, and missing scrub-engine errors remain retryable and actionable. An attached PDF that is encrypted or unreadable is reported without making the document retryable. Each future folder update records new failures, refreshes retried errors, and clears resolved errors. Scan discrepancies such as duplicate folders remain in the inventory report.

Existing unavailable-version history and recognized errors in the last saved folder-update summary migrate locally on upgrade. **Retry excluded versions** requests only the excluded PDF versions, with one topic-metadata request per selected document and no attachment downloads. It can create a missing document folder for a successful retry. Successful saves clear matching exceptions; unsuccessful retries refresh their date/reason. Retry-only success does not clear unrelated attachment errors or mark other pending changes complete. An invalid existing PDF is preserved and must be moved aside before a replacement can be saved. The exception list and exported inventory remain available for review. Older nine-column CSVs still import normally; use 1.17.0 or later to open extended logs.

**Preserving files:** LI numbers identify existing folders even when titles have changed. A new `LI…_v5.pdf` goes beside v1–v4 in that same folder (with [LI Library layout](#li-library-layout) on, v5 stays in the folder and v4 moves to **Older versions**). Valid saved PDFs are skipped. Invalid existing PDFs are reported and preserved; move one aside manually and update again to replace it. A changed `photo.jpg` is added as `photo (v5).jpg`, then `photo (v5-2).jpg` if needed. Identical contents already saved under the original name or a version name are skipped. Removed upstream attachments and unrelated files stay. Duplicate LI folders and mixed container/topic locations are excluded from updates until you resolve the ambiguity. Loose PDFs never hide LI folders nested underneath.

**Incremental updates:** manual and automatic updates use the same selection rules. The local scan and loaded index identify new versions, missing files, newer modification dates, and previous interrupted/failed updates. All other documents are skipped without TIPS requests. Selected documents use the indexed topic ID and version directly, with no separate per-document search. The progress counter counts only selected documents; the result reports how many unchanged documents were skipped. If nothing needs downloading, the repair action makes zero TIPS requests. **Sync now** still makes the recent index-search requests, but no per-document requests. An existing archive is compared with an offline index baseline, without an initial attachment-download sweep. The baseline persists across reloads and is separate from actual attachment verification. Scrub-rule changes alone do not select unchanged documents.

**Automatic updates:** enabled by default for a connected documents folder. The **Automatically sync** switch controls both startup checks and background polling. Set **Check every (minutes)** under **⚙ → Automatic library sync** or in the documents-folder Settings section; the default is **10**, and accepted values are whole minutes from **1 to 1440**. Changing the interval restarts the countdown. Turning off automatic sync cancels its alarm; **Sync now** remains available.

Chrome's background alarm checks for recent index changes, then downloads only selected changes and gaps, including missing topic folders when **Download indexed documents missing from this folder** is enabled. A logged-in TIPS tab must remain open; the drawer can be closed and the tab can stay in the background. The extension does not open tabs or log you in. It uses one suitable tab per check and skips an interval when a scan, download, prepared ZIP, or another check is busy. A recent successful manual or automatic check postpones the next check by the interval, avoiding duplicate startup requests. A disconnected or inaccessible documents folder is skipped. After a detected session expiry, that tab stops automatic requests until a reload or successful manual sync.

The schedule uses the [Chrome alarms API](https://developer.chrome.com/docs/extensions/reference/api/alarms) and the `alarms` permission. Missing alarms are restored when the extension worker starts. Chrome may delay alarms; a sleeping computer is not woken, and missed intervals are not replayed as a burst. There are no downloads while Chrome is closed or no usable TIPS tab is open. The index search retains the two-week overlap and existing request pacing. Complete unchanged documents still receive no individual requests, known excluded versions stay excluded, and same-version attachment edits are detected when the index modification date changes. Changes not reflected in that version/date cannot be discovered without a live attachment check; there is no full attachment sweep.

**Scrubbing and interruptions:** new PDFs and PDF attachments receive required cleanup plus your additional scrub rules before saving. Existing PDFs are not rewritten when rules change. Stop waits for the current network request, cancels remaining work, and keeps completed files. A lost session, revoked access, or worker restart produces a retryable error. Restore your session or choose **Allow documents access**, then update again. The extension cleans its own uncommitted empty placeholders and skips completed files. Avoid editing the archive from another application or extension installation during an update; tab coordination only covers this installation.

Folder handles persist across updates to the same installation. A new installation must select the index and documents folders again; portable exceptions and attachment expectations are restored from the index, and a local scan inventories new files. Scans support 8 nested container levels, 8 nested attachment levels, and 100,000 entries; choose a more specific archive folder if a limit is reached. Each downloaded file is limited to 512 MiB. Folder updates save PDFs and attachment files; optional metadata and links lists remain ZIP export features. If the index disk is temporarily unavailable, metadata stays in Chrome awaiting synchronization. Conflicting or stale index saves never discard unacknowledged exception records.

## LI Library layout

Use this when the documents folder is the library built by LI Organizer (for example `G:\LI Library`). Without it, that library is misread: each **Older versions** subfolder looks like a second copy of its document, and those documents are reported as duplicates and skipped.

```
LI Library/
    54 Electrical and instruments/
        LI54.71-P-080956 - 174 with MB.OS 2.1.1 OR Later - Driver Assistance System Limited/
            LI54.71-P-080956_v8.pdf          newest version
            Older versions/
                LI54.71-P-080956_v1.pdf … _v7.pdf
            Attachments and Links/
                U142791 with Error ID 107.png
```

1. Open **Library → Folder settings → Choose documents folder…** and select the library folder itself (the one holding the group folders).
2. **LI Library layout** is ticked automatically when group folders are found. Keep **Earlier-versions subfolder** at `Older versions` unless your library uses another name.
3. Click **Use this documents folder**, then **Scan & verify** in Library.

What automatic sync then does for each changed document:

| Situation | Result |
|---|---|
| A new version (v9) appears in TIPS | `…_v9.pdf` and its details file `…_v9.json` are saved in the document folder; `…_v8.pdf` (and `…_v8.json`) move to **Older versions**. |
| The newest version has no details file (`…_v9.pdf` but no `…_v9.json`) | `…_v9.json` is saved beside it. This takes one small request for the topic data; no PDF or attachment is downloaded. |
| An earlier version is missing | It is downloaded and filed in **Older versions**. |
| A version is already in **Older versions** | Skipped; nothing is downloaded. |
| New or changed attachments | Saved in **Attachments and Links**; existing files are kept and a changed file gets a versioned name. |
| A document that is not in the library yet | A folder `LI number - Title` is created in its group folder, which is created too if needed. |

**Details files.** `LI…_vN.json` holds the version's TIPS topic data (title, dates, attachment list, revision history); tools such as CUL Reader read it. Only the newest version's details file is fetched: earlier versions keep whatever details files they already have. A details file already in the document folder or in **Older versions** is never replaced, and one is saved only once that version's PDF is in the folder. Archives that don't use the LI Library layout get PDFs and attachments only, as before.

Moving is done as copy, check, then remove, so an interruption never loses a file: at worst an earlier version is still beside the newest one and is filed by the next update. If **Older versions** already holds a different file with the same name, both files are left where they are. An invalid PDF is never moved. Files whose names don't follow `LI…_vN.pdf` (for example `…_v7 (2).pdf`) are left alone.

A library whose document folders sit directly in the selected folder, with no group folders, gets new documents there too.

**Working with LI Organizer.** LI Organizer builds and tidies the library; the extension keeps it current. Both use the same folder names (`Older versions`, `Attachments and Links`, group folders such as `54 Electrical and instruments`), so running LI Organizer after a sync is safe: it finds the files already where it would put them.

- LI Organizer keeps two different files with one name as `guide.pdf` and `guide (2).pdf`. A PDF attachment often exists twice this way: the original download and the copy this extension cleaned. The extension accepts either as the expected file (see [What a sync requests](#what-a-sync-requests-from-tips)).
- After LI Organizer has merged or moved a lot of files, the index may expect files that are no longer there. Connect the library, run **Scan & verify**, and check the inventory before the first sync. Keep **Automatically sync** off until the scan shows nothing unexpected.
- Group folder names come from a fixed list of main groups; a group without a known name is created as its number alone (`06`). An existing group folder is always used, whatever it is called after the number.

## On the TIPS page: last sync and refresh

**Last-sync indicator.** The Reader's grey bar under the header (the one with "No vehicle specified" on the left and the Reader version on the right) gets one more entry. It is a normal part of that bar, not an overlay, and is put back if the Reader redraws the bar. Click it to open the exporter.

| It shows | When |
|---|---|
| `Last sync today 11:32 (4 min ago) · nothing new` | The last check of TIPS found no changes. |
| `Last sync today 11:32 (4 min ago) · 2 new, 1 updated` | What the last check found. |
| `… · automatic sync off` / `… · no library folder` | Automatic sync is unticked, or no documents folder is connected. |
| `Checking TIPS for new documents…` / `Syncing library… 3/12` | A check or a folder update is running. |
| `New documents saved · click to refresh this page now` | A page refresh is waiting for you (see below). |
| `Sync paused · log in to TIPS again` | The session expired. |
| `TIPS Exporter · not synced yet` | No check has run in this browser. |

The time is that of the last check of TIPS (manual or automatic), shared by every open TIPS tab. A page without that bar shows no indicator.

**Page refresh after new documents.** When a sync has saved new or changed documents, the TIPS page reloads once so the Reader's own lists show them.

- It waits while you are typing in a field, have the exporter drawer, a version list or the **New in TIPS** dialog open, or a download, scan or check is running. It tries again every 15 seconds; meanwhile the indicator offers a manual refresh.
- Each check causes at most one reload per tab, so a reload can never loop. Other open TIPS tabs reload once the tab that did the sync has finished.
- If you are only reading a topic, the page still reloads. Untick **Library → Refresh the TIPS page after new documents are saved** to switch this off.

## What a sync requests from TIPS

A sync makes the recent-changes search (usually one request) and then requests only the documents selected below. Everything else is skipped without a request.

| A document is selected when | Note |
|---|---|
| The index has a newer version or a newer modification date than the folder | Normal updates. |
| A required version PDF is missing | Versions marked unavailable are not required. |
| LI Library layout only: the newest version's details file (`…_vN.json`) is missing | One topic-data request; nothing else is downloaded. |
| An attachment the index expects is missing | See "one attachment, several names" below. |
| Its last update was interrupted or failed for a temporary reason | Network, session or write errors. |
| It is indexed but has no folder, and **Download indexed documents missing from this folder** is on | |

- **Most documents to request in one sync** (Library screen) is a ceiling for one manual or automatic run. It starts at **50**. The rest are left for the next sync, and the result says how many were held back. Set it to 0 for no limit.
- **One attachment, several names.** `guide.pdf`, `guide (v5).pdf` (a changed file this extension saved) and `guide (2).pdf` (how Windows and LI Organizer name a second file called `guide.pdf`) are one family. If any of them has the size the index expects, the attachment is not missing, and identical contents are never saved under another name of the family. So a duplicate you clear away is not downloaded again.
- **An attached PDF that cannot be cleaned** (encrypted or unreadable) is left out and listed in the result, but it no longer marks the document for retry on every sync. It is tried again when the document next changes. A missing PDF engine still counts as temporary.
- **A document's own PDF that cannot be cleaned**, or a version TIPS no longer has, becomes an exclusion for that version, as before.

**If a sync keeps selecting documents that have not changed,** the index and the folder disagree. Run **Scan & verify** and download the inventory CSV to see which files are reported missing. The index's `attachment_inventory` column lists the files it expects for each document; it only ever gains entries, so files removed or renamed outside the extension stay expected (within the name-family rule above).

## Attachments from earlier versions

TIPS lists only the attachments of the version you request. When a revision drops an attachment, the newest topic data no longer mentions it, but the older versions still do and their download links keep working. **⚙ → Attachments → Attachments removed in earlier versions** (on by default) makes every download path read each earlier version's topic data and save those files.

- **One extra request per earlier version.** An attachment that several versions list (same attachment ID) is downloaded once. A version that TIPS no longer has (HTTP 404) is skipped and is not an error.
- **Names.** Earlier files go in the same **Attachments and Links** folder and keep their own names. If a name is already taken, the file gets the last version that listed it: `photo.png` (current) and `photo (v24).png` (earlier). Duplicate-name handling in the documents folder treats `photo (v24).png` and `photo.png` as one family, so a copy with identical contents is never saved twice.
- **ZIP downloads.** With **Include attachments** ticked in the version picker, earlier attachments are included whichever versions you tick. The picker now also offers the checkbox when the current version has no attachments of its own. The optional links CSV labels earlier files with the versions that had them, e.g. `C (v1-v24 only)`.
- **Library sync.** The index CSV records which earlier versions have already been read for each LI (`prior_attachments_checked`), so the record survives a reinstall or choosing the folder again. When a new version arrives, sync reads only the versions it hasn't checked yet, usually just the previous one. If an earlier-version read or download fails, that LI is checked again next time.
- **Existing library.** Routine syncs don't sweep LIs that haven't changed. Run **Library → Folder repair options → Get attachments from earlier versions** once. It goes through LIs that have more than one version and haven't been checked, reads their earlier versions, saves only the missing attachments, and requests no PDFs. It paces between documents like other updates. Stop keeps finished LIs, and running it again skips the LIs it already checked.
- Turn the setting off to go back to current-version attachments only. The catch-up button is then disabled.

## Opening and closing

- In TIPS, open the **⋮** menu at the bottom of the left rail and choose **TIPS Exporter**.
- Or press **Alt+Shift+E** (change it at `chrome://extensions/shortcuts`), or click the extension's toolbar icon.

The exporter slides in from the right like a TIPS topic and dims the page. Close it with **✕**, by clicking the dimmed page, or with **Esc**. Downloads keep running while it's closed; the **⋮** button then shows a small badge (blue while working or waiting for you, green for a few seconds after a zip is saved), and the **TIPS Exporter** menu item shows the same status.

## Download LI documents

There are four ways, and they all produce the same zip.

**Type the numbers** (**Advanced → Single LI**)
1. Enter one or more LI numbers, e.g. `LI42.10-P-078779`, separated by spaces, commas or new lines. Once the bulk index is built, a unique ending such as `078779` also works.
2. Click **Look up** (or press Ctrl+Enter). Each entry is checked live in TIPS, so you always get the current version. The drawer shows the version and how many prior versions each has, and explains any entry it couldn't use.
3. Click **Download N**. The progress shows each document and the step it's on. **Cancel download** saves nothing.

**Use your current TIPS search.** Run a search in TIPS as usual (free text, function group, symptom, fault code…). The **Advanced → Single LI** tab then offers **Your current TIPS search → Use search**, which lists every topic that search found (up to 300) ready to download. For bigger searches, narrow them down or use Bulk export.

**From the search results.** Every row in the TIPS results list gets a small **download** icon on its right edge. Clicking it opens a list of that topic's versions, newest first, with the date each was published (and the current version's reason for change):
- the current version is ticked; tick older ones too, or use **All** / **Current only**;
- untick **Include attachments** to leave out the attachments and links;
- click **Download**. Esc, **Cancel** or clicking elsewhere closes the list without downloading.

The zip name includes the LI number and shortened title, e.g. `LI42.10-P-078779 - Brake vibration_v5.zip` (the current version), `…_v3_v5.zip` or `…_no-attachments.zip`. Picking every version with attachments saves `LI42.10-P-078779 - Brake vibration.zip`.

**From the open topic.** A download button (with a small blue dot) appears in the topic's toolbar next to **Print**. It opens the same list of versions.

The zip is saved to your Downloads folder as `<LI number> - <Title>.zip`, or `TIPS_selection_<date>_<n>docs.zip` for several. Entries that were skipped are listed (and written to `_errors.txt` in the zip); **Fix** puts them back in the box.

**Recent downloads** keeps your last 10 downloads in this browser. **Check for updates** asks TIPS whether any of them has a newer version since you downloaded it; those are marked, with a **Download update** button. The ↻ button downloads the same documents again. Single-LI downloads never change bulk-export progress.

## Automatic PDF scrubbing

Required for every download path: Single LI, search results, the open-topic toolbar, recent downloads, bulk batches, and new documents-folder files. It processes the current PDF, selected prior versions, and PDF attachments before saving them. PDF attachments are recognized by filename, response content type, or PDF file header. Other attachments retain their original bytes and names. Files inside attached ZIP archives are not unpacked or scrubbed.

Under **⚙ → PDF scrubbing**:

- **Required PDF cleanup** cannot be disabled. `D7MASALL` is always removed, even if the optional session-user rule is off or custom text is empty.
- **Remove the detected session user ID** is on by default and uses the User shown in Settings.
- **Remove download / print timestamps** is required. It matches separate date-and-time blocks such as `02-10-2026 13:55:18`, US-style and ISO-style numeric dates, plus labelled download/print dates with optional times. Standalone revision dates are kept.
- **Additional text to remove** accepts one entry per line or comma-separated entries, matched without regard to case. These rules supplement the fixed `D7MASALL` rule. Click **Save** after editing this text; changing a scrub checkbox also saves it.

The scrubber always removes the PDF Info dictionary (author, title, producer, creator, dates and other fields), file ID, embedded XMP, PieceInfo application data and LastModified fields. It rewrites the PDF and drops unreachable objects so the replaced content streams and old metadata are not retained in the output. The PDF library is bundled in the extension; processing uses no CDN or external service and requests no additional extension permissions.

The scrubber keeps the supplied tool's text-block matching: all text in a matching `BT…ET` block is removed. Font and graphics-state operators are preserved so later text keeps its original appearance. Separate page-number and copyright blocks remain; if a PDF combines those with a matched ID in one block, all of that block's text is removed. This is not OCR or a general redaction tool: text drawn as an image or outlines, unusual font encodings, annotations, and data in non-PDF exports are outside its matching rules. No claim is made that arbitrary PDF attachments are fully anonymized. JSON/CSV exports are unchanged; configure them under **Advanced ZIP contents**.

**If a PDF cannot be processed**, including encrypted or damaged PDFs, it is omitted, with its filename and a reason in the existing errors display and `_errors.txt` / `_batch_NNN_errors.txt`. The original PDF is never substituted silently. Other files continue exporting. Affected bulk topics remain pending and auto-continue stops so the same failure does not loop. Export summaries show the number of PDFs scrubbed and text blocks removed, without logging the removed text or metadata values.

Scrub rules are fixed for an active/prepared/interrupted download. Finish or discard that download before changing them. Prepared ZIPs and interrupted downloads from older versions, or with different active scrub rules, must be prepared again; they are not approved with unprocessed PDFs. Your bulk progress and recent-download history remain intact.

## Advanced: bulk export

The **Bulk export** tab works through the whole catalogue in batches you approve one by one.

**Getting started**
- **First time:** click **Build index**. It reads the list of all topics from TIPS (run any search in TIPS first so the exporter can match the Reader's page size).
- **Continuing on another PC or after a reinstall:** select your existing folder and index CSV under **⚙ → Index folder**. Without a configured folder, click **Import log** and pick `_progress_log_all_documents.csv` from inside your newest batch zip. Progress, batch numbers and the next batch are restored.

Then click **Prepare batch N**. When it's ready, review the summary (size, attachments, prior versions, errors) and click **Approve & download** or **Discard**.

| Control | What it does |
|---|---|
| Prepare batch N | Builds a zip of the next *batch-size* pending documents, in topic-number order (about 2–4 minutes for 25). |
| Pause / Cancel | Stops between documents. Cancel discards the partial batch; its documents stay pending. |
| Approve & download | Saves the zip and marks those documents as exported. |
| Discard | Throws away the prepared zip; its documents stay pending. |
| Auto-continue | On by default: after each download, the next batch starts preparing (you still approve each one). |
| Auto-approve | Off by default. When on, every batch downloads without asking. |
| Check for new topics whenever TIPS loads | On by default. Every time TIPS is opened, reloaded or refreshed, the quick **Check new** runs by itself once your session is detected (usually one request). It stays silent when nothing changed; otherwise the **New in TIPS** popup opens and the drawer message starts with *When TIPS loaded*. Needs an index. |
| Check new | Reads only the most recently changed topics (newest first) and stops once it reaches topics already in your index, usually one request. Adds new topics at the end and re-queues exported topics that have a newer version. **Shift+click** compares every topic instead (the old, slow check). |
| Build / Rebuild index | Reads the full topic list. Rebuilding re-sorts everything and can shift batch numbers — use **Check new** unless you're starting over. |
| Import log / Save log | Restores progress from a CSV, or saves it to one. The log is also inside every batch zip. |

**New in TIPS popup (without a connected library).** Whenever TIPS loads and the automatic check finds new topics or new versions, a small **New in TIPS** window (in the TIPS look) lists them: LI number, title, date, and *New* or *v1 → v2* (with whether you had exported the old version). Click a topic to open it in TIPS, **Prepare N documents** to start a batch with them, or **Later** / Esc to close. Nothing new: no popup. The check looks back two weeks before the newest topic in your index, to catch topics that were published late.

Progress is tracked per document, so changing the batch size never skips or repeats anything. Failed documents stay pending and are picked up by the next batch. A document where only some files failed for a temporary reason (server or network trouble) is marked *incomplete*: it stays pending and is tried again in the next batch, up to 3 times; after that it counts as exported and the missing files are listed in that batch's errors file. Versions TIPS doesn't have are listed once and don't hold a document back.

## Interruptions, size and file names

- **If your XENTRY session ends mid-download,** the documents already finished are kept. The drawer shows **Download interrupted – N of M done**: log in again in the same tab (keep it open), then click **Resume** to continue where it stopped, or **Discard**.
  The exporter recognises an expired session whether TIPS answers with an error, redirects to the login page (also on another domain), or shows the login page instead of the document – and tells it apart from a network outage.
- **Reloading the page keeps your work:** a batch waiting for approval and an interrupted download are stored in the browser (IndexedDB) and come back after a reload or a fresh login, ready to approve or resume. Only a download that is actively running is lost on reload (Chrome asks first).
- **Zips stop at 400 MB,** because a zip is built in memory before it's saved. A bulk batch that reaches the limit is offered for review with what it has; the rest stay pending for the next batch. A single-LI download lists what didn't fit, and **Fix** puts those back in the box.
- **Folder and file names are shortened** (topic titles to 45 characters plus the LI number, attachment names to 60, keeping the extension) so that unzipped paths stay well under Windows' 260-character limit.

## Request pacing

- **Index and search replays** use the same page size as the Reader's own search (learned from your searches in the tab; shown under **⚙**), one page every 0.3 s.
- **Between documents** the exporter waits a random time within the range under **⚙** (2–5 seconds by default), also between auto-continued batches. The progress line counts the wait down; Pause and Cancel work during it.

## What's inside each zip

The default single-topic ZIP matches this example:

```
LI00.00-P-066047 - Odor like crayon or vinegar entering the pass/
    Attachments and Links/
        workshop instruction_EN.pdf
    LI00.00-P-066047_v1.pdf
    LI00.00-P-066047_v2.pdf
    LI00.00-P-066047_v3.pdf
    LI00.00-P-066047_v4.pdf
    LI00.00-P-066047_v5.pdf
    LI00.00-P-066047_v6.pdf
    LI00.00-P-066047_v7.pdf
```

Every topic in a selection or bulk batch uses the same layout. Folders are written first, then files in natural numeric order (`v1`, `v2`, … `v10`). ZIP viewers can apply their own sort order. PDFs keep their original LI/version filenames, and downloaded attachments keep their filenames subject to Windows-safe shortening and duplicate-name handling. Missing or failed PDFs are recorded in an errors text file.

Under **⚙ → Advanced ZIP contents**, use **All**, **CSV only**, **JSON only**, **None**, or individual checkboxes. Optional document JSON goes beside the PDFs; optional revision history CSV/JSON goes in `Revision History`; the optional links CSV goes in `Attachments and Links`; the optional manifest goes at the ZIP root. Prior-version PDFs always stay beside the current PDF. A links list records references to other LIs; it does not download those referenced topics automatically.

Bulk ZIPs always retain `_progress_log_all_documents.csv` at the root so they can be resumed. Batch manifests are optional and error files appear only when something failed or was skipped. A successful single-topic export with **None** selected contains just PDFs and attachments, as in the example.

## Where things are stored

The selected index CSV is the portable copy of the topic index and export progress. Its directory handle and last synchronized contents are kept in extension-owned IndexedDB. Settings, cached bulk progress and recent downloads are kept in the extension's own storage (`chrome.storage.local`) in this browser, so clearing XENTRY's site data doesn't erase them. A prepared batch or an interrupted download is kept in the TIPS site's IndexedDB until you approve, resume or discard it (clearing XENTRY's site data removes it).

CSV files written by the exporter prefix any value starting with `=`, `+`, `-` or `@` with an apostrophe, so Excel never runs a title as a formula; **Import log** removes it again. The batch zips' progress log is your backup.

## Troubleshooting

- **Something doesn't seem to work:** open the exporter, click **⚙**, then **Check setup**. It lists what it found on the page (session, search page size, header, ⋮ menu, topic toolbar, TIPS fonts, Chrome version) and what to do about anything marked ✗.
- **TIPS Exporter isn't in the ⋮ menu, or the row / toolbar buttons don't appear:** reload the TIPS tab, or use Alt+Shift+E.
- **Every request fails after a XENTRY update:** set the new Reader version in ⚙ (the `vX.Y.Z` at the top right of TIPS).
- **Chrome asks "Allow multiple downloads?":** click Allow for xentry.mercedes-benz.com.

## Checking a new version

After updating, reload the extension and the TIPS tab, then check:

1. **⋮ → TIPS Exporter** (and Alt+Shift+E) open the drawer.
2. **⚙ → Check setup** shows ✓ for Session, Drawer position, ⋮ menu and TIPS fonts.
3. Open a topic: the button next to **Print** lists its versions; **Download 1 version** saves `<LI> - <Title>_v<N>.zip`.
4. In the results list, the row download icon lists the versions with the current one ticked; **Download 1 version** saves `<LI> - <Title>_v<N>.zip`.
5. After a search, **Use search** lists its topics.
6. Bulk export → **Check new** reports *No topics have changed…* or lists what it found.
7. In **Bulk export**, with batch size 2, prepare and approve a batch; the progress log updates.
8. Select an index folder in Settings. Approve a batch and verify its CSV updates; reload TIPS and confirm the same progress loads. Settings and recent downloads stay in Chrome.
9. **⚙ → PDF scrubbing** shows required cleanup. Download a topic and open its PDF: the configured user ID and separate print timestamp should be gone, body content should remain, and the export summary should report PDFs scrubbed. Check prior versions and a PDF attachment too.

10. The grey bar under the header shows **Last sync …**; clicking it opens the drawer. With **Refresh the TIPS page after new documents are saved** ticked, a sync that saves something reloads the page once, and not while you are typing.
11. Choose a library built by LI Organizer as the documents folder: **LI Library layout** ticks itself, **Scan & verify** reports no duplicate documents, and a document with a newer indexed version ends up with the new PDF in its folder and the previous one in **Older versions**.
12. Set **Most documents to request in one sync** to 1 with two documents needing an update: one is processed and the result says one was left for the next sync.
13. Select a documents folder containing a saved LI with v1–v4. Scan it against an index listing v5: the report should show v5 missing. Update it, then confirm v5 appears beside v1–v4 and older attachments remain. Run again to confirm identical attachments are skipped. Download the inventory CSV.
14. Open a case whose WhS rating is hidden from you: its stars show with a **Hidden** label. The **WhS rating** panel appears at the bottom of the left filter column on the case list, and **↻** reports *N rated cases saved · checked …*.

## For developers

The extension needs no build step: load the repository folder with **Load unpacked**. The tests exercise inventory, append-only filesystem writes, interruption recovery, Settings, and the TIPS Reader in [jsdom](https://github.com/jsdom/jsdom):

```
npm install
npm test
```

On a PC without Node.js, the folder-module tests (`documents-folder`, `document-exceptions`, `library-layout`), the WhS rating helpers (`whs-core`) and `library-details` can be run in headless Chrome instead. `library-details` drives the content script in a simulated TIPS page (`tests\browser\documents-env.js`, the Chrome counterpart of `tests\helpers\documents-env.js`; PDF scrubbing is a pass-through there). The other tests that simulate the TIPS Reader still need `npm test`.

```
powershell -ExecutionPolicy Bypass -File tests\browser\run-in-chrome.ps1
```

`vendor/pdf-lib.min.js` is the bundled, unmodified pdf-lib 1.17.1 UMD distribution; its MIT license is in `vendor/pdf-lib.LICENSE.md`. `pdf-scrubber.js` is adapted from the provided LI PDF Scrub HTML. The new PDF tests use real generated PDFs and inspect the PDFs extracted from the exported ZIPs. Endpoint simulation tests also use real PDF fixtures, so required cleanup is exercised without contacting TIPS. Library tests cover startup pause, incremental requests, old-setting migration, folder preservation, missing-folder preferences, interval settings, alarm recovery, multiple tabs, busy-run overlap and session expiry.

