// Copies the site's records into Google Drive. Runs in your own Google account (script.google.com).
// Set the script property BACKUP_TOKEN to the same value as RADAR_BACKUP_TOKEN on Cloudflare.
// Then run backup() once, and add a daily time-driven trigger for it.
const SITE = "https://stock-research-radar.jameswaweru377.workers.dev/backupz";
const FOLDER = "Radar backups";

function backup() {
  const token = PropertiesService.getScriptProperties().getProperty("BACKUP_TOKEN");
  if (!token) throw new Error("Set the BACKUP_TOKEN script property first.");
  const get = (query) => {
    const r = UrlFetchApp.fetch(SITE + query, { headers: { Authorization: "Bearer " + token }, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error("Backup request failed: " + r.getResponseCode());
    return r;
  };
  const found = DriveApp.getFoldersByName(FOLDER);
  const folder = found.hasNext() ? found.next() : DriveApp.createFolder(FOLDER);
  const started = Date.now();
  let saved = 0;
  const parts = JSON.parse(get("").getContentText()).parts;
  for (let part = 0; part < parts; part++) {
    let cursor = "";
    do {
      const page = JSON.parse(get("?part=" + part + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "")).getContentText());
      for (const object of page.objects) {
        // A changed record gets a new name, so an earlier copy is never overwritten.
        const name = object.key.replace(/\//g, "__") + "~" + object.etag.slice(0, 8);
        if (folder.getFilesByName(name).hasNext()) continue;
        folder.createFile(get("?key=" + encodeURIComponent(object.key)).getBlob().setName(name));
        saved++;
        // Apps Script stops a run at 6 minutes; the next run carries on.
        if (Date.now() - started > 5 * 60 * 1000) return console.log("Saved " + saved + " files; more next run.");
      }
      cursor = page.cursor;
    } while (cursor);
  }
  console.log("Backup complete. New files: " + saved);
}
