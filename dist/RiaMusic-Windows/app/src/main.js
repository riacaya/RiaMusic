import { initLocalData, fileSource, localLibrary } from "./app.js?v=20261211zv";
import { renderHeader, renderPlayer, renderRail, renderRailHeader } from "./ui/player-view.js?v=20261211zv";
import { LibraryPanel } from "./panels/library-panel.js?v=20261211zv";
import { OverlayManager } from "./panels/overlay-manager.js?v=20261211zv";
import { QueuePanel } from "./ui/queue-panel.js?v=20261211zv";
import { AudioPlayer } from "./player/audio-player.js?v=20261211zv";
import { loadMediaData } from "./data/data-loader.js?v=20261211zv";
import { getWeather } from "./services/weather-service.js?v=20261211zv";
import { restoreState, addRecent, addMp3Played, appState, saveState } from "./state.js?v=20261211zv";
import { RADIO } from "./data/media-data.js?v=20261211zv";
import { preferences } from "./preferences.js?v=20261211zv";
import * as bridge from "./bridge/ria-bridge.js?v=20261211zv";
import * as queue from "./queue.js?v=20261211zv";
import { searchYouTube } from "./services/youtube-search.js?v=20261211zv";

const isApk = bridge.platform() === "android";
if (isApk) document.body.classList.add("is-apk");
if (bridge.platform() === "windows") document.body.classList.add("is-windows");

renderRailHeader(document.querySelector("#rail-header"));
renderRail(document.querySelector("#app-rail"));
renderHeader(document.querySelector("#app-header"));
renderPlayer(document.querySelector("#player-stage"));
const fallbackArtwork = "./src/assets/ria-music.svg";
const cover = document.querySelector("#cover");
const sourceIcon = document.querySelector("#sourceIcon");
cover.onerror = () => { if (cover.src !== fallbackArtwork) cover.src = fallbackArtwork; };
sourceIcon.onerror = () => { if (sourceIcon.src !== fallbackArtwork) sourceIcon.src = fallbackArtwork; };

const fullscreenButton = document.querySelector("#fullscreenBtn") || document.createElement("button");
if (!fullscreenButton.id) { fullscreenButton.id = "fullscreenBtn"; fullscreenButton.className = "ctrl"; fullscreenButton.dataset.action = "fullscreen"; fullscreenButton.textContent = "⤢"; }
const videoProgress = document.querySelector("#videoProgress");
const videoTime = document.querySelector("#videoTime");
const formatTime = seconds => { if (!Number.isFinite(seconds) || seconds < 0) return "00:00"; const m = Math.floor(seconds / 60), s = Math.floor(seconds % 60); return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`; };
let progressSeeking = false;
const activeProgressMedia = () => { const stage = document.querySelector("#player-stage"); return stage?.dataset.mode === "video" ? document.querySelector("#video") : document.querySelector("#audio"); };
const setProgressTimeText = (cur, dur) => { videoTime.textContent = `${formatTime(cur)} / ${formatTime(dur)}`; };
videoProgress.addEventListener("pointerdown", () => { progressSeeking = true; });
videoProgress.addEventListener("pointerup", () => { progressSeeking = false; });
videoProgress.addEventListener("touchstart", () => { progressSeeking = true; }, { passive: true });
videoProgress.addEventListener("touchend", () => { progressSeeking = false; });
videoProgress.addEventListener("input", () => {
  progressSeeking = true;
  const media = activeProgressMedia();
  const dur = Number(media?.duration);
  if (Number.isFinite(dur) && dur > 0) setProgressTimeText((Number(videoProgress.value) / 1000) * dur, dur);
});
const commitProgressSeek = () => {
  const media = activeProgressMedia();
  const dur = Number(media?.duration);
  if (Number.isFinite(dur) && dur > 0) media.currentTime = (Number(videoProgress.value) / 1000) * dur;
  progressSeeking = false;
};
videoProgress.addEventListener("change", commitProgressSeek);
videoProgress.addEventListener("pointercancel", () => { progressSeeking = false; });
document.querySelector("#video").addEventListener("timeupdate", () => { if (progressSeeking) return; const video = document.querySelector("#video"); const dur = Number(video.duration); if (Number.isFinite(dur) && dur > 0) { videoProgress.value = String(Math.round((video.currentTime / dur) * 1000)); setProgressTimeText(video.currentTime, dur); } });
const syncAudioProgress = () => { if (progressSeeking) return; const audio = document.querySelector("#audio"); const dur = Number(audio.duration); if (Number.isFinite(dur) && dur > 0) { videoProgress.value = String(Math.round((audio.currentTime / dur) * 1000)); setProgressTimeText(audio.currentTime, dur); } };
document.querySelector("#audio").addEventListener("timeupdate", syncAudioProgress);
document.querySelector("#audio").addEventListener("loadedmetadata", () => { if (progressSeeking) return; videoProgress.value = "0"; const dur = Number(document.querySelector("#audio").duration); videoTime.textContent = `00:00 / ${formatTime(Number.isFinite(dur)?dur:0)}`; });
document.querySelector("#streamAudio").addEventListener("playing", () => { videoProgress.value = "0"; videoTime.textContent = "LIVE"; });
const setFullscreenOrientation = (orientation) => { try { const api = screen.orientation; if (api && api.lock) return api.lock(orientation).catch(() => {}); } catch {} };
const restorePortraitOrientation = () => { try { const api = screen.orientation; if (!api) return; if (api.lock) api.lock("portrait").catch(() => { try { api.unlock && api.unlock(); } catch {} }); else if (api.unlock) api.unlock(); } catch {} };
document.addEventListener("fullscreenchange", () => {
  fullscreenButton.textContent = document.fullscreenElement ? "⤡" : "⤢";
  if (document.fullscreenElement) setFullscreenOrientation("landscape");
  else restorePortraitOrientation();
});

await initLocalData();
await restoreState();
await queue.restoreQueue();

const setStageMode = mode => document.querySelector("#player-stage").dataset.mode = mode;
const remember = (key, value) => preferences.set(key, value);
const recall = (key, fallback) => preferences.value(key, fallback);
const savePlaybackPosition = media => { if (media?.src) remember("position", { src: media.src, time: media.currentTime || 0 }); };
document.querySelector("#audio").addEventListener("timeupdate", () => savePlaybackPosition(document.querySelector("#audio")));
document.querySelector("#streamAudio").addEventListener("timeupdate", () => savePlaybackPosition(document.querySelector("#streamAudio")));
document.querySelector("#video").addEventListener("timeupdate", () => savePlaybackPosition(document.querySelector("#video")));

let sourceInfoTimer;
function showSourceInfo(item) { const box = document.querySelector("#sourceInfo"); document.querySelector("#sourceIcon").src = item.image || fallbackArtwork; document.querySelector("#sourceTitle").textContent = item.title || "Video"; document.querySelector("#sourceDesc").textContent = item.desc || ""; box.classList.remove("source-hidden"); clearTimeout(sourceInfoTimer); sourceInfoTimer = setTimeout(() => box.classList.add("source-hidden"), 4500); }
function setArtwork(item) { const image = item?.image || fallbackArtwork; document.querySelector("#cover").src = image; document.querySelector("#backdrop").style.backgroundImage = "url(\"" + image + "\")"; }
const lastMode = recall("mode", "youtube");
setStageMode(["youtube", "radio", "audio", "video"].includes(lastMode) ? lastMode : "youtube");
const closeLibraryPanel = () => { if (!matchMedia("(min-width:900px)").matches) library.close(); };
function switchSource(mode) {
  document.querySelector("#audio").pause(); document.querySelector("#streamAudio").pause(); document.querySelector("#video").pause();
  document.querySelector("#audio").removeAttribute("src"); document.querySelector("#streamAudio").removeAttribute("src"); document.querySelector("#video").removeAttribute("src"); document.querySelector("#yt").src = "";
  setStageMode(mode); remember("mode", mode);
}

getWeather().then(w => { document.querySelector("#city").textContent = w.city; document.querySelector("#weatherText").textContent = `Weather ${w.temperature}°C`; }).catch(() => { document.querySelector("#city").textContent = "Location unavailable"; document.querySelector("#weatherText").textContent = "Weather unavailable"; });

const mediaData = await loadMediaData();
const audioPlayer = new AudioPlayer(document.querySelector("#audio"), { playButton: document.querySelector("#play"), container: document.querySelector("#eq"), bars: [...document.querySelectorAll("#eq span")], getActiveMedia: () => {
  const mode = document.querySelector("#player-stage")?.dataset.mode;
  if (mode === "radio") return document.querySelector("#streamAudio");
  if (mode === "video") return document.querySelector("#video");
  return document.querySelector("#audio");
}, getExternalAnalyser: () => window.__riaRadioRecorder?.getAnalyser?.() || null });
document.querySelector("#streamAudio").addEventListener("playing", () => { audioPlayer.startVisualiser(); audioPlayer.attachMedia(document.querySelector("#streamAudio")); audioPlayer.resumeContext?.(); });
document.querySelector("#audio").addEventListener("playing", () => { audioPlayer.startVisualiser(); audioPlayer.resumeContext?.(); });

const radioRecorderMod = await import("./player/radio-recorder.js?v=20261211t");
radioRecorderMod.loadRecordings().catch(() => {});
window.__riaRadioRecorder = radioRecorderMod;

function formatRecTime(ms) { const s = Math.max(0, Math.floor(ms / 1000)); const m = Math.floor(s / 60); const ss = String(s % 60).padStart(2, "0"); return `${m}:${ss}`; }
function updateRecordUi(state) {
  const st = state || radioRecorderMod.getState();
  const b = document.querySelector('[data-action="record"]');
  if (b) { b.classList.toggle("recording", !!st.recording); b.textContent = st.recording ? "\u25A0" : "\u25CF"; }
  if (st.recording) {
    document.querySelector("#desc").textContent = `Merekam radio${st.station ? " • " + st.station : ""} • ${formatRecTime(st.elapsedMs)}`;
  }
}
radioRecorderMod.subscribe((st) => {
  updateRecordUi(st);
  if (!st.recording) {
    const recs = st.recordings || [];
    if (recs[0] && recs[0].createdAt && Date.now() - recs[0].createdAt < 5000) {
      if (recs[0].ok) {
        const where = recs[0].path || recs[0].uri || "Download/RiaMusic";
        document.querySelector("#desc").textContent = `Tersimpan: ${where}`;
      } else if (recs[0].blobUrl) {
        document.querySelector("#desc").textContent = "Rekaman siap diputar (tersimpan sementara di app).";
      } else {
        document.querySelector("#desc").textContent = "Rekaman selesai.";
      }
    }
  }
});

function prepareRadioAnalyser() {
  const streamEl = document.querySelector("#streamAudio");
  const bars = [...document.querySelectorAll("#eq span")];
  radioRecorderMod.prepare(streamEl, bars);
}

const activeAudio = () => document.querySelector("#player-stage").dataset.mode === "radio" ? document.querySelector("#streamAudio") : document.querySelector("#audio");
document.querySelector("#volume").value = recall("volume", document.querySelector("#volume").value);
document.querySelector("#volume").addEventListener("input", event => { activeAudio().volume = Number(event.target.value) / 100; remember("volume", event.target.value); });
document.querySelector("#mute").addEventListener("click", () => { const audio = activeAudio(); audio.muted = !audio.muted; document.querySelector("#mute").textContent = audio.muted ? "\u{1F507}" : "\u{1F50A}"; });

// Radio record (quick toggle)
document.querySelector("#player-stage").addEventListener("click", async event => {
  const b = event.target.closest('[data-action="record"]');
  if (!b) return;
  event.stopPropagation();
  const st = radioRecorderMod.getState();
  if (st.recording) { radioRecorderMod.stop(); return; }
  if (document.querySelector("#player-stage").dataset.mode !== "radio") {
    document.querySelector("#desc").textContent = "Putar stasiun radio terlebih dahulu untuk merekam.";
    return;
  }
  prepareRadioAnalyser();
  const stationName = (document.querySelector("#title")?.textContent || "").trim();
  const res = await radioRecorderMod.start(stationName);
  if (res && res.ok === false) document.querySelector("#desc").textContent = res.error || "Perekaman tidak dapat dimulai.";
}, { capture: true });

// Components
const queueHeaderEl = document.querySelector("#queue-header");
const useQueueHeader = typeof matchMedia === "function" && matchMedia("(min-width:900px)").matches;
const queuePanel = new QueuePanel(document.querySelector("#queue-panel"), useQueueHeader ? queueHeaderEl : null);
const library = new LibraryPanel(document.querySelector("#panel-root"));
library.mediaData = mediaData;
const overlays = new OverlayManager(document.querySelector("#overlay-root"));

function localPanelFile(id) { return window.__riaLocalLibrary?.fileFor(id) || null; }

async function playLocalEntry(entry) {
  const localFile = localPanelFile(entry.id) || entry.uri || entry.path || entry.src || null;
  if (!localFile) { document.querySelector("#desc").textContent = "File MP3 tidak tersedia. Pilih ulang dari tombol +"; return; }
  await addRecent({ ...entry, type: "local" });
  await addMp3Played({ ...entry, type: "local" });
  switchSource("audio"); remember("media", { type: "local", id: entry.id, title: entry.title });
  setArtwork({});
  document.querySelector("#title").textContent = entry.title || entry.name;
  document.querySelector("#desc").textContent = entry.queueLabel || entry.channel || "Audio Lokal";
  audioPlayer.playFile(localFile).catch(() => { document.querySelector("#desc").textContent = "MP3 tidak dapat diputar"; });
}

async function playStreamAudio(el, url) {
  // Coba dengan CORS agar analyser bisa baca audio radio. Jika gagal, fallback tanpa CORS.
  el.pause();
  el.__corsRetry = true;
  el.crossOrigin = "anonymous";
  el.src = url;
  el.load();
  try {
    await el.play();
    el.__corsRetry = false;
    return true;
  } catch (e) {
    try {
      el.pause();
      el.removeAttribute("crossorigin");
      el.crossOrigin = null;
      el.src = url;
      el.load();
      await el.play();
      el.__corsRetry = false;
      return true;
    } catch (e2) {
      el.__corsRetry = false;
      return false;
    }
  }
}

async function playRadioItem(item) {
  await addRecent({ ...item, type: "radio" }); remember("media", { type: "radio", item });
  setArtwork(item);
  switchSource("radio");
  const radio = document.querySelector("#streamAudio");
  prepareRadioAnalyser();
  audioPlayer.startVisualiser();
  audioPlayer.attachMedia(radio);
  radioRecorderMod.resume();
  radio.volume = Number(document.querySelector("#volume").value) / 100;
  radio.autoplay = true;
  const ok = await playStreamAudio(radio, item.stream);
  if (ok) document.querySelector("#player-stage").classList.add("playing");
  else { document.querySelector("#player-stage").classList.remove("playing"); document.querySelector("#desc").textContent = "Tekan tombol Play untuk memulai radio"; }
  document.querySelector("#title").textContent = item.title;
  document.querySelector("#desc").textContent = item.desc || "";
  document.querySelector("#sourceInfo").classList.add("source-hidden");
}

async function playYoutubeItem(item) {
  await addRecent({ ...item, type: "yt" }); remember("media", { type: "yt", item });
  setArtwork(item);
  switchSource("youtube");
  const yt = document.querySelector("#yt");
  if (item && item.videoId) {
    yt.src = `https://www.youtube.com/embed/${encodeURIComponent(item.videoId)}?autoplay=1&playsinline=1&controls=1&rel=0`;
  } else if (item && item.playlist) {
    yt.src = `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(item.playlist)}&autoplay=1&playsinline=1&controls=1`;
  } else {
    yt.src = "";
  }
  document.querySelector("#title").textContent = item?.title || "YouTube";
  document.querySelector("#desc").textContent = item?.desc || item?.uploader || "";
  showSourceInfo(item || {});
}

async function playLocalVideoItem(item) {
  let file = item.file || item;
  // if item comes from queue/playlist as metadata, try to resolve from storage
  if (!file.uri && !file.size && (item.name || item.title)) {
    const files = await (await import("./app.js")).storage.get("local-videos", []);
    const rows = Array.isArray(files) ? files : [];
    const key = item.id || item.name || item.title;
    file = rows.find(v => (v.id && key && v.id === key) || (v.name && (v.name === item.name || v.name === item.title))) || item;
  }
  await addRecent({ id: `video:${file.name || item.name}:${file.size || 0}`, title: file.title || file.name || item.title, desc: "Video lokal", type: "local-video" });
  remember("media", { type: "local-video", title: file.name || item.title });
  switchSource("video"); setArtwork({});
  const video = document.querySelector("#video");
  const uri = file.uri || file.path || file.src;
  if (uri) {
    video.src = bridge.resolvePlayableUri(uri);
  } else if (file instanceof Blob) {
    video.src = URL.createObjectURL(file);
  } else {
    document.querySelector("#title").textContent = file.name || item.title || "Video"; document.querySelector("#desc").textContent = "File video tidak tersedia"; showSourceInfo({ title: file.name || item.title || "Video", desc: "File video tidak tersedia" });
    return;
  }
  video.play().catch(() => {});
  document.querySelector("#title").textContent = file.name || item.title || "Video"; document.querySelector("#desc").textContent = "Video lokal"; showSourceInfo({ title: file.name || item.title || "Video", desc: "Video lokal" });
}

async function playQueueItem(index, item) {
  if (!item) return;
  queue.setIndex(index);
  if (item.type === "local") await playLocalEntry(item);
  else if (item.type === "radio") await playRadioItem(item);
  else if (item.type === "yt" || item.type === "youtube") await playYoutubeItem(item);
  else if (item.type === "local-video") await playLocalVideoItem(item);
  else await playRadioItem(item);
  closeLibraryPanel();
}

queuePanel.onPlayAt = (i, item) => playQueueItem(i, item);
queuePanel.mount();

const ytSearchInput = document.querySelector("#ytSearchInput");
const ytSearchBtn = document.querySelector("#ytSearchBtn");
const doHeaderYtSearch = async () => {
  const q = (ytSearchInput?.value || "").trim();
  if (!q) return;
  const prev = ytSearchBtn?.textContent;
  if (ytSearchBtn) { ytSearchBtn.disabled = true; ytSearchBtn.textContent = "..."; }
  try {
    const results = await searchYouTube(q, { limit: 20 });
    const items = (results || []).map(x => {
      if (!x) return null;
      if (x.type === "yt-playlist") return { ...x, type: "yt", playlist: x.playlistId || x.playlist || "", title: x.title || "Playlist YouTube", desc: x.uploader || "YouTube", image: x.image || "" };
      return { ...x, type: "yt", videoId: x.videoId || "", title: x.title || "Video", desc: x.uploader || "YouTube", image: x.image || "" };
    }).filter(x => x && (x.videoId || x.playlist));
    if (!items.length) { alert("Tidak ada hasil untuk pencarian ini."); return; }
    queue.setQueue(items, 0);
    queuePanel.activeTab = "queue";
    queuePanel.filter = "";
    queuePanel.render();
    await playQueueItem(0, items[0]);
    document.querySelector("#queue-panel")?.classList.add("show");
  } catch (e) {
    console.warn("YouTube search failed", e);
    alert("Pencarian YouTube gagal. Coba lagi.");
  } finally {
    if (ytSearchBtn) { ytSearchBtn.disabled = false; ytSearchBtn.textContent = prev || "🔍"; }
  }
};
ytSearchBtn?.addEventListener("click", doHeaderYtSearch);
ytSearchInput?.addEventListener("keydown", (e) => { if (e.key === "Enter") doHeaderYtSearch(); });

// Events from library panel
document.querySelector("#panel-root").addEventListener("play-queue-index", (e) => {
  const i = e.detail?.index ?? 0;
  const item = queue.getItems()[i];
  if (item) {
    queuePanel.activeTab = "queue";
    queuePanel.filter = "";
    queuePanel.render();
    library.close();
    playQueueItem(i, item);
    document.querySelector("#queue-panel")?.classList.add("show");
  }
});

// Overlays: record / menu navigation
document.querySelector("#overlay-root").addEventListener("record-radio", () => document.querySelector('[data-action="record"]')?.click());
document.querySelector("#overlay-root").addEventListener("play-url", (event) => { playUrl(event.detail); overlays.close(); });
document.querySelector("#overlay-root").addEventListener("open-library", (event) => { library.open(event.detail || "mp3"); });
document.querySelector("#overlay-root").addEventListener("open-overlay", (event) => { overlays.open(event.detail); });
document.querySelector("#overlay-root").addEventListener("add-local", async () => { 
  const rows = await library.addLocalFolder(); 
  if (rows && rows.length) {
    queuePanel.activeTab = "queue";
    queuePanel.filter = "";
    queuePanel.render();
    overlays.close();
    await playQueueItem(0, rows[0]);
    document.querySelector("#queue-panel")?.classList.add("show");
  }
});
document.querySelector("#overlay-root").addEventListener("load-radio", async () => { await loadMediaToQueue("radio"); });
document.querySelector("#overlay-root").addEventListener("load-yt", async () => { await loadMediaToQueue("yt"); });
document.querySelector("#overlay-root").addEventListener("yt-search-query", async (e) => {
  const q = (e.detail || "").trim();
  if (!q) return;
  try {
    const results = await searchYouTube(q, { limit: 20 });
    const items = (results || []).map(x => {
      if (!x) return null;
      if (x.type === "yt-playlist") return { ...x, type: "yt", playlist: x.playlistId || x.playlist || "", title: x.title || "Playlist YouTube", desc: x.uploader || "YouTube", image: x.image || "" };
      return { ...x, type: "yt", videoId: x.videoId || "", title: x.title || "Video", desc: x.uploader || "YouTube", image: x.image || "" };
    }).filter(x => x && (x.videoId || x.playlist));
    if (!items.length) { alert("Tidak ada hasil untuk pencarian ini."); return; }
    queue.setQueue(items, 0);
    queuePanel.activeTab = "queue";
    queuePanel.filter = "";
    queuePanel.render();
    overlays.close();
    await playQueueItem(0, items[0]);
    document.querySelector("#queue-panel")?.classList.add("show");
  } catch (err) {
    console.warn("YouTube search failed", err);
    alert("Pencarian YouTube gagal. Coba lagi.");
  }
});
document.querySelector("#overlay-root").addEventListener("open-queue", () => { document.querySelector("#queue-panel")?.classList.add("show"); });

// Legacy/direct events still used
document.querySelector("#panel-root").addEventListener("play-url", (event) => playUrl(event.detail));

function playUrl(url) {
  document.querySelector("#audio").pause(); document.querySelector("#streamAudio").pause(); document.querySelector("#video").pause();
  const isVideo = /\.(mp4|webm|ogv|mov|m3u8)(\?|#|$)/i.test(url) || /(youtube\.com|youtu\.be|\/video(?:\/|\?|$))/i.test(url);
  if (isVideo) { switchSource("video"); const video = document.querySelector("#video"); video.src = url; video.load(); video.play().catch(() => {}); document.querySelector("#title").textContent = "Video URL"; document.querySelector("#desc").textContent = url; showSourceInfo({ title: "Video URL", desc: url }); }
  else { switchSource("audio"); const audio = document.querySelector("#streamAudio"); audioPlayer.startVisualiser(); audioPlayer.attachMedia(audio); playStreamAudio(audio, url).catch(() => {}); document.querySelector("#title").textContent = "Audio URL"; document.querySelector("#desc").textContent = url; }
}

// Controls: next/prev/shuffle using queue
document.querySelector("#player-stage").addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const mode = document.querySelector("#player-stage").dataset.mode;
  if (button.dataset.action === "toggle" && mode === "video") {
    event.stopImmediatePropagation(); const video = document.querySelector("#video");
    if (video.paused) video.play().catch(() => {}); else video.pause();
  }
  if (button.dataset.action === "mute" && mode === "video") {
    event.stopImmediatePropagation(); const video = document.querySelector("#video");
    video.muted = !video.muted; button.textContent = video.muted ? "🔇" : "🔊";
  }
  if (button.dataset.action === "repeat") {
    const media = mode === "video" ? document.querySelector("#video") : activeAudio();
    media.loop = !media.loop; button.style.color = media.loop ? "var(--accent)" : "";
  }
  if (button.dataset.action === "fullscreen") {
    event.stopImmediatePropagation();
    if (document.fullscreenElement) {
      document.exitFullscreen?.();
    } else {
      const el = document.querySelector("#player-stage");
      const p = el?.requestFullscreen?.();
      if (p && p.then) p.then(() => setFullscreenOrientation("landscape")).catch(() => {});
      else setFullscreenOrientation("landscape");
    }
    return;
  }
  const items = queue.getItems();
  if ((button.dataset.action === "next" || button.dataset.action === "previous" || button.dataset.action === "shuffle") && items.length) {
    event.stopImmediatePropagation();
    let idx = queue.getIndex();
    if (button.dataset.action === "shuffle") idx = Math.floor(Math.random() * items.length);
    else idx = (idx + (button.dataset.action === "next" ? 1 : -1) + items.length) % items.length;
    playQueueItem(idx, items[idx]);
  }
}, { capture: true });

document.querySelector("#video").addEventListener("play", () => { if (document.querySelector("#player-stage").dataset.mode === "video") document.querySelector("#play").textContent = "❚❚"; });
document.querySelector("#video").addEventListener("pause", () => { if (document.querySelector("#player-stage").dataset.mode === "video") document.querySelector("#play").textContent = "▶"; });
let videoIdleTimer;
const showVideoControls = () => { const stage = document.querySelector("#player-stage"); if (stage.dataset.mode !== "video") return; stage.classList.remove("video-idle"); clearTimeout(videoIdleTimer); videoIdleTimer = setTimeout(() => { if (!document.querySelector("#video").paused) stage.classList.add("video-idle"); }, 3500); };
document.querySelector("#player-stage").addEventListener("mousemove", showVideoControls);
document.querySelector("#player-stage").addEventListener("touchstart", showVideoControls, { passive: true });
document.querySelector("#video").addEventListener("pause", () => document.querySelector("#player-stage").classList.remove("video-idle"));
document.querySelector("#video").addEventListener("loadedmetadata", () => { videoProgress.value = "0"; videoTime.textContent = `00:00 / ${formatTime(document.querySelector("#video").duration)}`; });
document.querySelector("#play").addEventListener("click", event => { if (document.querySelector("#player-stage").dataset.mode !== "radio") return; event.stopImmediatePropagation(); const radio = document.querySelector("#streamAudio"); if (radio.paused) radio.play().then(() => document.querySelector("#player-stage").classList.add("playing")).catch(() => {}); else radio.pause(); }, { capture: true });
document.querySelector("#streamAudio").addEventListener("playing", () => { document.querySelector("#play").textContent = "❚❚"; });
document.querySelector("#streamAudio").addEventListener("pause", () => { document.querySelector("#play").textContent = "▶"; });
document.querySelector("#audio").addEventListener("play", () => document.querySelector("#player-stage").classList.add("playing"));
document.querySelector("#audio").addEventListener("pause", () => document.querySelector("#player-stage").classList.remove("playing"));
document.querySelector("#streamAudio").addEventListener("play", () => document.querySelector("#player-stage").classList.add("playing"));
document.querySelector("#streamAudio").addEventListener("playing", () => document.querySelector("#player-stage").classList.add("playing"));
document.querySelector("#streamAudio").addEventListener("pause", () => document.querySelector("#player-stage").classList.remove("playing"));
document.querySelector("#streamAudio").addEventListener("ended", () => document.querySelector("#player-stage").classList.remove("playing"));
document.querySelector("#streamAudio").addEventListener("error", () => { document.querySelector("#desc").textContent = "Radio stream unavailable"; document.querySelector("#play").textContent = "▶"; });

document.documentElement.dataset.theme = recall("theme", "mystic");
const firstLaunch = !preferences.value("initialized", false);
if (firstLaunch) preferences.set("initialized", true);

// Header / navigation
function toggleQueueMobile() {
  if (matchMedia("(min-width:900px)").matches) return; // desktop always visible
  document.querySelector("#queue-panel").classList.toggle("show");
}
function openRailDrawer() {
  document.body.classList.add("rail-drawer-open");
}
function closeRailDrawer() {
  document.body.classList.remove("rail-drawer-open");
  document.body.classList.remove("menu-drawer-open");
}
function toggleRailDrawer() {
  document.body.classList.toggle("rail-drawer-open");
}
async function loadMediaToQueue(kind) {
  const rows = kind === "radio" ? (mediaData?.radio || []) : (mediaData?.youtube || []);
  const type = kind === "radio" ? "radio" : "yt";
  const items = rows.map(x => ({ ...x, type }));
  if (!items.length) { alert(kind === "radio" ? "Daftar radio kosong." : "Daftar YouTube kosong."); return; }
  queue.setQueue(items, 0);
  queuePanel.activeTab = "queue";
  queuePanel.filter = "";
  queuePanel.render();
  await playQueueItem(0, items[0]);
  document.querySelector("#queue-panel")?.classList.add("show");
}

async function handleNavClick(event) {
  if (event.target.closest("[data-action=open-search]")) { closeRailDrawer(); overlays.open("search"); return; }
  if (event.target.closest("[data-action=close-rail]")) { closeRailDrawer(); return; }
  if (event.target.closest("[data-action=open-menu]")) { document.body.classList.toggle("menu-drawer-open"); return; }
  if (event.target.closest("[data-action=open-rail]")) { toggleRailDrawer(); return; }
  if (event.target.closest("[data-action=close-rail]")) { closeRailDrawer(); return; }
  if (event.target.closest("[data-action=rail-toggle]")) { document.body.classList.toggle("rail-expanded"); return; }
  if (event.target.closest("[data-action=add-local]")) { 
    closeRailDrawer(); 
    const rows = await library.addLocalFolder(); 
    if (rows && rows.length) {
      queuePanel.activeTab = "queue";
      queuePanel.filter = "";
      queuePanel.render();
      await playQueueItem(0, rows[0]);
      document.querySelector("#queue-panel")?.classList.add("show");
    }
    return; 
  }
  if (event.target.closest("[data-action=load-radio]")) { closeRailDrawer(); await loadMediaToQueue("radio"); return; }
  if (event.target.closest("[data-action=load-yt]")) { closeRailDrawer(); await loadMediaToQueue("yt"); return; }
  if (event.target.closest("[data-action=queue]")) { closeRailDrawer(); toggleQueueMobile(); return; }
  if (event.target.closest("[data-action=menu]")) { const open = !document.body.classList.contains("menu-drawer-open"); closeRailDrawer(); if (open) document.body.classList.add("menu-drawer-open"); return; }
  const lib = event.target.closest("[data-open='library']");
  if (lib) { const tab = lib.dataset.tab || "mp3"; remember("libTab", tab); closeRailDrawer(); library.open(tab); return; }
  const ov = event.target.closest("[data-open='overlay']");
  if (ov) { closeRailDrawer(); overlays.open(ov.dataset.overlay); return; }
}
document.querySelector("#app-header").addEventListener("click", handleNavClick);
document.querySelector("#app-rail")?.addEventListener("click", handleNavClick);
document.querySelector("#rail-header")?.addEventListener("click", handleNavClick);
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-action=close-rail]")) { closeRailDrawer(); return; }
  if (document.body.classList.contains("menu-drawer-open") && !e.target.closest("#app-rail") && !e.target.closest("[data-action=open-menu]") && !e.target.closest("[data-action=menu]")) {
    document.body.classList.remove("menu-drawer-open");
  }
  if (document.body.classList.contains("rail-drawer-open") && !e.target.closest("#app-rail") && !e.target.closest("[data-action=open-rail]")) {
    closeRailDrawer();
  }
});

// Initial state: daftar putar selalu dimuat dari recent (instalasi pertama isi daftar radio)
library.close();
let recentQueue = (appState.recent || []).map(x => ({ ...x }));
if (!recentQueue.length && Array.isArray(RADIO) && RADIO.length) {
  recentQueue = RADIO.map(x => ({ ...x, type: "radio" }));
  appState.recent = recentQueue.map(x => ({ ...x }));
  try { await saveState(); } catch {}
}
if (recentQueue.length) {
  queue.setQueue(recentQueue, 0);
  playQueueItem(0, recentQueue[0]);
} else {
  queue.clearQueue();
}
















