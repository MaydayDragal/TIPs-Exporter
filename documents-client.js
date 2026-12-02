/* JSON-safe bounded transfers, incremental-update selection and the human-readable audit export. */
(function (root, factory) {
  const api = factory(); if (typeof module === 'object' && module.exports) module.exports = api; else root.TIPSDocumentsClient = api;
})(globalThis, () => {
  const CHUNK = 262144;
  // Suffix on an earlier-version attachment error that will not change on retry (see content.js exportDoc).
  const PRIOR_NOTE = ' (earlier version; not retried)';
  const excludedVersions = index => (index?.exceptions || []).filter(x => x.kind !== 'retryable').map(x => x.version);
  function classifyErrors(item, errors, at = new Date().toISOString()) {
    const escaped = String(item.tips).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), exceptions = new Map(), remaining = [];
    const unavailable = new RegExp('^' + escaped + ': v([1-9]\\d*) (?:not available in TIPS|PDF HTTP 404)$');
    const scrub = new RegExp('^' + escaped + '[^/]*[/]' + escaped + '_v([1-9]\\d*)\\.pdf: PDF scrub failed \\((encrypted PDF|unsupported, damaged, or unreadable PDF)\\); PDF omitted\\.$');
    // An attached PDF that cannot be cleaned (encrypted or unreadable) fails the same way every time. It is left out and
    // reported, but it is not a reason to request the whole document again on every sync. A missing PDF engine is
    // different: that is fixed by reloading, so it stays retryable.
    const attachmentScrub = /\/[^/]+: PDF scrub failed \((?:encrypted PDF|unsupported, damaged, or unreadable PDF)\); PDF omitted\.$/;
    for (const message of errors) {
      if (message.endsWith(PRIOR_NOTE)) continue;   // reported in the summary, but not a reason to retry the LI
      const u = unavailable.exec(message), s = scrub.exec(message), current = message === `${item.tips}: current PDF HTTP 404`;
      if (!u && !s && !current && attachmentScrub.test(message)) continue;
      const version = u ? +u[1] : s ? +s[1] : current ? +item.version : 0;
      if (!Number.isSafeInteger(version) || version < 1 || version > 10000) { remaining.push(message); continue; }
      exceptions.set(version, { version, kind: s ? 'scrub_failed' : 'unavailable', reason: s ? 'PDF could not be scrubbed: ' + s[2] : 'Version not available in TIPS', at });
    }
    return { exceptions: [...exceptions.values()].sort((a,b) => a.version - b.version), remaining };
  }
  async function write(send, token, tips, version, file, cancelled) {
    const check = () => { if (cancelled()) throw Error('Folder update stopped.'); };
    check(); const bytes = file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data);
    const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('');
    check(); const started = await send('begin', { token, file: { tips, version, path: file.path, size: bytes.length, sha256 } });
    if (started.skip) return started;
    for (let offset = 0; offset < bytes.length; offset += CHUNK) {
      check(); let raw = ''; for (const b of bytes.subarray(offset, offset + CHUNK)) raw += String.fromCharCode(b);
      await send('chunk', { token, upload: started.upload, offset, data: btoa(raw) });
    }
    check(); return send('finish', { token, upload: started.upload });
  }
  // Chrome's File System Access API (FileSystemDirectoryHandle.getFileHandle/getDirectoryHandle) rejects more than
  // Windows does: '~' anywhere, control/format/surrogate/non-characters (zero-width spaces, soft hyphens, direction
  // marks, BOM), whitespace, '.' or '~' at either end, reserved device names, desktop.ini/thumbs.db and shell-integrated
  // extensions (.lnk, .local, .url, .scf, .{CLSID}). It throws "Name is not allowed". Map every name to one it accepts.
  const BAD_ANYWHERE = /[\\/:*?"<>|~\p{Cc}]/gu, INVISIBLE = /[\p{Cf}\p{Cs}\p{Noncharacter_Code_Point}]/gu;
  const RESERVED = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]|CLOCK\$)(?:\.|$)|^(?:desktop\.ini|thumbs\.db)$/i;
  const SHELL_EXT = /\.(lnk|local|url|scf|\{[^.]*\})$/i;
  function portableName(value, fallback = '_') {
    let s = String(value ?? '').replace(INVISIBLE, '').replace(BAD_ANYWHERE, '_').replace(/\s+/gu, ' ');
    s = s.replace(/^[\s.]+|[\s.]+$/gu, '');
    while (SHELL_EXT.test(s)) s = s.replace(SHELL_EXT, '_$1');   // x.{a}.{b} needs two passes; each pass removes a dot
    if (RESERVED.test(s)) s = '_' + s;
    return s || fallback;
  }
  function portableIssue(value) { const s = String(value ?? ''); return !!s && portableName(s, '') !== s; }
  function needsAttachments(topic, index) {
    if (!index) return false;
    const last = topic.last, known = last || topic.baseline;
    if (topic.create || last?.ok === false || topic.missingAttachments.length || index.exceptions?.some(x => x.kind === 'retryable')) return true;
    if (known && +known.version < +index.version) return true;
    // The loaded index is the source of change evidence. Do not recheck an archive
    // just because it predates attachment tracking or the scrub rules changed.
    const time = value => !value || value === '0' ? NaN : /^\d+$/.test(String(value)) ? +value : Date.parse(value);
    const baselineDate = +topic.baseline?.version === +known?.version ? topic.baseline?.mdate : null;
    const since = Number.isFinite(time(known?.mdate)) ? time(known.mdate) : time(baselineDate);
    if (known && +known.version === +index.version && time(index.mdate) > since) return true;
    return !topic.versions.includes(+index.version) && !excludedVersions(index).includes(+index.version);
  }
  // Attachments removed in a later revision are only listed by older versions' topic data.
  // A topic needs that one-time read until versions 1…current-1 have been checked.
  // The portable index log is the durable record; the folder's local progress is a fallback (pre-1.20.2 runs).
  function priorChecked(topic, index) { return Math.max(+index?.priorAttachmentsChecked || 0, +topic?.last?.priorAttachmentsThrough || 0); }
  function needsPriorAttachments(topic, index) {
    if (!index || +index.version < 2) return false;
    return priorChecked(topic, index) < +index.version - 1;
  }
  // LI Library layout: the newest version's details file (LI…_vN.json, its topic data) belongs beside its PDF.
  // Folders synced by 1.16–1.21 got the PDF only. Earlier versions' details files are not asked for.
  function needsDetails(topic, index) {
    if (!index || !Array.isArray(topic?.details)) return false;
    const v = +index.version;
    return topic.versions.includes(v) && !topic.details.includes(v);
  }
  function needsUpdate(topic, index) {
    if (!index) return false;
    if (needsAttachments(topic, index) || needsDetails(topic, index)) return true;
    const excluded = excludedVersions(index);
    for (let v = 1; v <= +index.version; v++) if (!topic.versions.includes(v) && !excluded.includes(v)) return true;
    return false;
  }
  function csv(inventory) {
    const cell = v => { let s = String(v ?? '').replace(/\r\n?|\n/g, ' '); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = [['tips','title','indexed_version','index_status','folder_status','folder_path','saved_versions','missing_versions','invalid_versions','saved_attachments','missing_tracked_attachments','notes','excluded_versions','errors_and_exceptions','local_attachment_files']];
    for (const r of inventory.rows) rows.push([r.tips,r.title,r.indexedVersion,r.indexStatus,r.folderStatus,r.path,r.versions.join(';'),r.missing.join(';'),r.invalid.join(';'),r.attachments,r.missingAttachments.join(';'),r.notes.join(';'),(r.exceptions || []).filter(x => x.kind !== 'retryable').map(x => x.version).join(';'),(r.exceptions || []).map(x => `v${x.version}: ${x.kind}: ${x.reason} (${x.at})`).join(';'),(r.attachmentFiles || []).map(x => `${x.path} (${x.size} bytes)`).join(';')]);
    rows.push(['# Scan time',inventory.at], ['# Attachment verification',inventory.attachmentNote]);
    for (const issue of inventory.issues) rows.push(['# Scan issue',issue]);
    return rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  }
  return { PRIOR_NOTE, priorChecked, portableName, portableIssue, write, needsUpdate, needsDetails, needsAttachments, needsPriorAttachments, excludedVersions, classifyErrors, csv };
});
