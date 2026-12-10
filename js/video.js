/* Upload video opsional (hanya bila diizinkan host).
   Byte video dikirim langsung dari browser ke Google Drive lewat sesi resumable yang dibuat server.
   File video TIDAK disalin ke penyimpanan HP; bila terputus, pilih file yang sama lagi untuk melanjutkan. */
"use strict";
const Video = (() => {
  const CH = 8 * 1048576;
  let active = null;

  async function fingerprint(file) {
    const n = Math.min(1048576, file.size);
    const h = async (b) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await b.arrayBuffer()))).slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
    return `${file.size}:${await h(file.slice(0, n))}:${await h(file.slice(file.size - n))}`;
  }
  async function put(uri, file, start, end) {
    const headers = { "Content-Range": end > start ? `bytes ${start}-${end - 1}/${file.size}` : `bytes */${file.size}` };
    const res = await fetch(uri, { method: "PUT", headers, body: end > start ? file.slice(start, end) : null });
    const out = { status: res.status, range: res.headers.get("Range") };
    if (res.status === 200 || res.status === 201) out.file = await res.json();
    return out;
  }
  const next = (range) => { const m = /bytes=0-(\d+)/.exec(range || ""); return m ? +m[1] + 1 : 0; };

  /** ctx: { key, ev, lok, name } ; S.videoUploads[key] menyimpan status */
  async function upload(file, ctx, onProg) {
    if (active) throw new Error("Masih ada upload video yang berjalan");
    const p = S.settings.project || {};
    if (!p.izin_video) throw new Error("Upload video dimatikan host");
    if (file.size > (p.video_max_mb || 1024) * 1048576) throw new Error(`Video ${(file.size / 1048576).toFixed(0)} MB melebihi batas ${p.video_max_mb} MB`);
    S.videoUploads = S.videoUploads || {};
    let job = S.videoUploads[ctx.key];
    const fp = await fingerprint(file);
    const ext = (file.name.match(/\.[A-Za-z0-9]{2,4}$/) || [".mp4"])[0].toLowerCase();
    active = { cancel: false };
    try {
      let off = 0;
      if (job && job.status !== "COMPLETE" && job.sessionUri && job.fp === fp) {
        const st = await put(job.sessionUri, file, 0, 0).catch(() => null);
        if (st && st.status === 308) off = next(st.range);
        else if (st && st.file) return await finish(job, st.file, file, ctx);
        else { job.sessionUri = ""; }
      } else if (job && job.status !== "COMPLETE" && job.fp && job.fp !== fp) {
        if (!confirm("File ini berbeda dari video yang tadi terputus. Mulai upload baru?")) throw new Error("Dibatalkan");
        job = null;
      }
      if (!job || !job.sessionUri) {
        job = { mediaId: (job && job.mediaId) || uid(), fp, size: file.size, name: ctx.name.replace(/\.mp4$/, ext), status: "UPLOADING" };
        const j = await Sync.call({ action: "initVideo", mediaId: job.mediaId, fileName: job.name, mimeType: file.type || "video/mp4", sizeBytes: file.size, origin: location.origin, eventId: ctx.ev, lokasi: ctx.lok });
        job.sessionUri = j.sessionUri; off = 0;
      }
      job.status = "UPLOADING"; job.err = ""; S.videoUploads[ctx.key] = job; App.persist();
      while (off < file.size) {
        if (active.cancel) { job.status = "PAUSED"; job.offset = off; App.persist(); throw new Error("Upload dijeda. Pilih file yang sama untuk melanjutkan."); }
        const end = Math.min(off + CH, file.size);
        let r;
        try { r = await put(job.sessionUri, file, off, end); }
        catch (e) {
          job.status = "PAUSED"; job.offset = off; job.err = "Koneksi terputus"; App.persist();
          throw new Error("Koneksi terputus di " + (off / 1048576).toFixed(0) + " MB. Pilih file yang sama untuk melanjutkan.");
        }
        if (r.status === 308) { off = r.range ? next(r.range) : end; job.offset = off; onProg && onProg(off, file.size); continue; }
        if (r.file) return await finish(job, r.file, file, ctx);
        job.status = "NEEDS_ATTENTION"; job.err = "Drive menolak (HTTP " + r.status + ")"; App.persist();
        throw new Error(job.err);
      }
    } finally { active = null; }
  }
  async function finish(job, fileObj, file, ctx) {
    job.fileId = fileObj.id; job.status = "VIDEO_UPLOADED"; App.persist();
    const j = await Sync.call({ action: "finalizeVideo", mediaId: job.mediaId, fileId: fileObj.id, sizeBytes: file.size, eventId: ctx.ev, lokasi: ctx.lok });
    job.status = "COMPLETE"; job.link = j.link; delete job.sessionUri; App.persist();
    return job;
  }
  function cancel() { if (active) active.cancel = true; }
  function busy() { return !!active; }
  return { upload, cancel, busy };
})();
