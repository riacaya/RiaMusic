import { subscribe, getState, clearQueue, setIndex, saveQueueAsPlaylist, setQueue, removeFromQueue } from "../queue.js?v=20261211zv";
import { appState, saveState, toggleFavorite } from "../state.js?v=20261211zv";

export class QueuePanel {
  constructor(root, headerRoot = null) {
    this.root = root;
    this.headerRoot = headerRoot;
    this.onPlayAt = null;
    this.filter = "";
    this.activeTab = "queue";
    subscribe(() => this.render());
  }

  mount() { this.render(); }
  tabLabel(tab) { if (tab === "queue") return "Daftar Putar"; if (tab === "favorites") return "Favorit"; return "Recent"; }
  tabIcon(tab) { if (tab === "queue") return "\uD83D\uDCDD"; if (tab === "favorites") return "\u2605"; return "\uD83D\uDD58"; }

  renderHeader() {
    if (!this.headerRoot) return;
    this.headerRoot.innerHTML = "";
  }

  getRowsForTab() {
    if (this.activeTab === "queue") {
      const { items, index } = getState();
      return { items, index, canSave: items.length > 0, canClear: items.length > 0 };
    }
    const name = this.activeTab;
    const items = Array.isArray(appState[name]) ? appState[name] : [];
    return { items, index: -1, canSave: false, canClear: items.length > 0 };
  }

  mapSavedToQueueItem(x) {
    if (x.type === "local") return { ...x, type: "local" };
    if (x.type === "local-video") return { ...x, type: "local-video" };
    if (x.type === "radio") return { ...x, type: "radio" };
    if (x.type === "yt" || x.type === "youtube") return { ...x, type: "yt" };
    return { ...x, type: x.type || "radio" };
  }

  isFav(item) {
    return (appState.favorites || []).some(f => f && item && ((f.id && item.id && f.id === item.id) || (f.title === item.title && f.type === item.type)));
  }

  render() {
    if (!this.root) return;
    this.renderHeader();
    const isMobilePanel = (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width:899px)').matches);
    const { items, index, canSave, canClear } = this.getRowsForTab();
    const q = (this.filter || "").toLowerCase().trim();
    const filtered = q ? items.map((item, i) => ({ item, i })).filter(({ item }) => {
      const text = `${item.title || item.name || ""} ${item.desc || item.path || ""}`.toLowerCase();
      return text.includes(q);
    }) : items.map((item, i) => ({ item, i }));

    const rows = filtered.length ? filtered.map(({ item, i }) => {
      const active = (this.activeTab === "queue" && i === index) ? " is-active" : "";
      const title = (item.title || item.name || "Item").replace(/</g, "&lt;");
      const sub = (item.desc || item.path || item.type || "").toString().replace(/</g, "&lt;");
      const img = (item.image || item.thumb || "").replace(/"/g, "&quot;");
      const isVideo = item.type === "local-video" || ((item.type === "yt" || item.type === "youtube") && !!item.videoId && !item.playlist);
      const phIcon = !img ? (isVideo ? "🎬" : "🎵") : "";
      const favOn = this.isFav(item);
      return `<div class="queue-item${active}" data-q-index="${i}">
        <div class="q-thumb"${img ? ` style="background-image:url('${img}')"` : ""}>${phIcon ? `<span class=\"q-ph\" aria-hidden=\"true\">${phIcon}</span>` : ""}</div>
        <div class="q-copy"><strong>${title}</strong><small>${sub}</small></div>
        <div class="q-actions">
          <button type="button" class="q-icon-btn q-fav ${favOn ? "is-on" : ""}" data-q-fav="${i}" aria-label="Favorit" title="Favorit">${favOn ? "♥" : "♡"}</button>
          <button type="button" class="q-icon-btn q-del" data-q-del="${i}" aria-label="Hapus" title="Hapus">🗑</button>
        </div>
      </div>`;
    }).join("") : `<p class="panel-hint queue-empty">${q ? "Tidak ada hasil." : (this.activeTab === "queue" ? "Daftar putar kosong. Pilih sumber dan putar lagu untuk mengisi." : "Belum ada data.")}</p>`;

    const tabs = ["queue", "favorites", "recent"].map(t => {
      const active = t === this.activeTab ? " is-active" : "";
      return `<button type="button" class="queue-tab${active}" data-q-tab="${t}" aria-label="${this.tabLabel(t)}" title="${this.tabLabel(t)}"><span class="queue-tab-icon">${this.tabIcon(t)}</span><span class="queue-tab-text">${this.tabLabel(t)}</span></button>`;
    }).join("");

    const actions = this.activeTab === "queue"
      ? `<button type="button" class="queue-action" data-q-save ${canSave ? "" : "disabled"} aria-label="Simpan" title="Simpan">💾</button><button type="button" class="queue-action" data-q-clear ${canClear ? "" : "disabled"} aria-label="Kosongkan" title="Kosongkan">🗑</button>`
      : `<button type="button" class="queue-action" data-q-clear ${canClear ? "" : "disabled"} aria-label="Bersihkan" title="Bersihkan">🗑</button>`;

    const panelHeader = isMobilePanel ? `<header class="panel-head panel-header queue-panel-header"><button type="button" data-q-close class="panel-close" aria-label="Tutup">&larr;</button><h2>${this.tabLabel(this.activeTab)}</h2><span class="panel-title-icon panel-title-icon-mobile" aria-hidden="true">${this.tabIcon(this.activeTab)}</span></header>` : "";
    this.root.innerHTML = `<div class="queue-shell panel-shell">${panelHeader}<div class="queue-top"><div class="queue-tabs">${tabs}</div><div class="queue-actions">${actions}</div></div><div class="queue-list">${rows}</div></div>`;

    if (isMobilePanel) {
      this.root.querySelector("[data-q-close]")?.addEventListener("click", () => { this.root.classList.remove("show"); });
    }

    this.root.querySelectorAll("[data-q-tab]").forEach(btn => btn.addEventListener("click", () => { this.activeTab = btn.dataset.qTab; this.render(); }));

    this.root.querySelector("[data-q-clear]")?.addEventListener("click", async () => {
      if (!canClear) return;
      if (this.activeTab === "queue") {
        if (typeof confirm !== "function" || confirm("Kosongkan daftar putar?")) clearQueue();
        return;
      }
      const label = this.tabLabel(this.activeTab);
      if (typeof confirm === "function" && !confirm(`Bersihkan semua ${label.toLowerCase()}?`)) return;
      appState[this.activeTab] = [];
      await saveState();
      this.render();
    });

    this.root.querySelector("[data-q-save]")?.addEventListener("click", async () => {
      if (this.activeTab !== "queue" || !canSave) return;
      const name = (typeof prompt === "function") ? prompt("Nama playlist:", "Daftar Putar") : null;
      if (!name) return;
      try { await saveQueueAsPlaylist(name.trim() || "Daftar Putar"); } catch {}
    });

    this.root.querySelectorAll(".queue-item[data-q-index]").forEach(el => el.addEventListener("click", (e) => {
      if (e.target.closest("[data-q-del]") || e.target.closest("[data-q-fav]")) return;
      const i = Number(el.dataset.qIndex);
      const closeMobile = () => { if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width:899px)').matches) this.root.classList.remove("show"); };
      if (this.activeTab === "queue") {
        const item = items[i];
        if (!item) return;
        setIndex(i);
        if (this.onPlayAt) this.onPlayAt(i, item);
        closeMobile();
        return;
      }
      const list = (appState[this.activeTab] || []).map(x => this.mapSavedToQueueItem(x));
      const item = list[i];
      if (!item) return;
      setQueue(list, i);
      if (this.onPlayAt) this.onPlayAt(i, item);
      closeMobile();
    }));

    this.root.querySelectorAll("[data-q-fav]").forEach(btn => btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const i = Number(btn.dataset.qFav);
      const item = items[i];
      if (!item) return;
      await toggleFavorite({ ...item });
      this.render();
    }));

    this.root.querySelectorAll("[data-q-del]").forEach(btn => btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const i = Number(btn.dataset.qDel);
      if (this.activeTab === "queue") {
        removeFromQueue(i);
        return;
      }
      const list = appState[this.activeTab] || [];
      if (!list[i]) return;
      if (typeof confirm === "function" && !confirm("Hapus item ini?")) return;
      appState[this.activeTab] = list.filter((_, idx) => idx !== i);
      await saveState();
      this.render();
    }));
  }
}
