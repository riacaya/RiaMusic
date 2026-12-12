export function renderHeader(root) {
  root.innerHTML = `<div class="brand"><img id="logo" alt="RiaMusic" src="./src/assets/ria-music.svg"><div class="brand-text"><h1>RiaMusic</h1><p>After The Silent</p></div></div><div class="header-search" role="search"><input id="ytSearchInput" class="header-search-input" type="search" placeholder="Cari lagu YouTube..." autocomplete="off"><button id="ytSearchBtn" class="header-search-btn" type="button" aria-label="Cari">&#128269;</button></div><div class="top-actions"><button class="icon-btn hdr-btn hdr-search" data-action="open-search" aria-label="Cari" title="Cari">&#128269;</button><button class="icon-btn hdr-btn hdr-queue" data-action="queue" aria-label="Daftar Putar" title="Daftar Putar">&#128221;</button><button class="icon-btn hdr-btn hdr-radio" data-action="load-radio" aria-label="Radio" title="Radio">&#128251;</button><button class="icon-btn hdr-btn hdr-yt" data-action="load-yt" aria-label="YouTube" title="YouTube">&#9654;</button><button class="icon-btn hdr-btn hdr-menu" data-action="open-menu" aria-label="Menu" title="Menu">&#9776;</button></div>`;
}

export function renderRailHeader(root) {
  if (!root) return;
  root.innerHTML = `<button class="rail-menu-toggle" data-action="rail-toggle" title="Menu" aria-label="Menu"><span class="rail-icon">&#9776;</span><span class="rail-header-label">Menu</span></button>`;
}

export function renderRail(root) {
  if (!root) return;
  const header = `<header class="panel-header rail-drawer-header"><span class="panel-title-icon" aria-hidden="true">&#9776;</span><h2>Menu</h2><button type="button" class="rail-drawer-close" data-action="close-rail" aria-label="Tutup">x</button></header>`;
  root.innerHTML = `${header}<div class="rail-inner">
    <button class="rail-btn" data-action="add-local" title="Tambah file lokal" aria-label="Tambah file lokal"><span class="rail-icon">+</span><span class="rail-label">Tambah</span></button>
    <button class="rail-btn" data-action="load-radio" title="Radio" aria-label="Radio"><span class="rail-icon">&#128251;</span><span class="rail-label">Radio</span></button>
    <button class="rail-btn" data-action="load-yt" title="YouTube" aria-label="YouTube"><span class="rail-icon">&#9654;</span><span class="rail-label">YouTube</span></button>
    <button class="rail-btn" data-open="overlay" data-overlay="url" title="URL" aria-label="URL"><span class="rail-icon">&#128279;</span><span class="rail-label">URL</span></button>
    <button class="rail-btn" data-open="library" data-tab="mp3" title="Playlist" aria-label="Playlist"><span class="rail-icon">&#127925;</span><span class="rail-label">Playlist</span></button>
    <button class="rail-btn" data-open="overlay" data-overlay="settings" title="Settings" aria-label="Settings"><span class="rail-icon">&#9881;</span><span class="rail-label">Settings</span></button>
    <button class="rail-btn desktop-record" data-open="overlay" data-overlay="record" title="Record" aria-label="Record"><span class="rail-icon">&#9210;</span><span class="rail-label">Record</span></button>
    <button class="rail-btn" data-open="overlay" data-overlay="guide" title="Panduan" aria-label="Panduan"><span class="rail-icon">&#128214;</span><span class="rail-label">Panduan</span></button>
    <button class="rail-btn" data-open="overlay" data-overlay="about" title="About" aria-label="About"><span class="rail-icon">&#8505;</span><span class="rail-label">About</span></button>
  </div>`;
}

export function renderPlayer(root) {
  root.innerHTML = `<div class="backdrop" id="backdrop"></div>
    <video class="media" id="video" playsinline webkit-playsinline></video>
    <iframe class="media" id="yt" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen title="YouTube player"></iframe>
    <div class="source-info" id="sourceInfo"><img id="sourceIcon" alt=""><div><strong id="sourceTitle"></strong><small id="sourceDesc"></small></div></div>
    <div class="now"><div class="weather" id="weather"><div id="city">Detecting location</div><div><span id="weatherText">Loading weather</span> <span id="clock">--:--</span></div></div>
      <div class="disc"><img id="cover" alt="cover" src="./src/assets/ria-music.svg"></div>
      <h2 class="title" id="title">RiaMusic</h2><p class="desc" id="desc">Ready to play</p><div class="eq" id="eq"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
    </div>
    <div class="controls">
  <div class="ctrl-row ctrl-row-progress">
    <input type="range" id="videoProgress" min="0" max="1000" value="0" title="Posisi video">
    <span id="videoTime">00:00 / 00:00</span>
  </div>
  <div class="ctrl-row ctrl-row-buttons">
    <button class="ctrl radio-record" data-action="record" aria-label="Record radio" title="Record radio">&#9210;</button>
    <button class="ctrl" data-action="shuffle">&#8644;</button>
    <button class="ctrl" data-action="previous">&#9198;</button>
    <button class="ctrl play" id="play" data-action="toggle">&#9654;</button>
    <button class="ctrl" data-action="next">&#9197;</button>
    <button class="ctrl" data-action="repeat">&#8635;</button>
    <div class="vol"><button class="ctrl" data-action="mute" id="mute">&#128266;</button><input id="volume" type="range" min="0" max="100" value="82"></div>
    <button class="ctrl" data-action="fullscreen" id="fullscreenBtn" aria-label="Layar penuh" title="Layar penuh">&#9974;</button>
  </div>
</div>
    <audio id="audio" playsinline></audio><audio id="streamAudio" playsinline crossorigin="anonymous"></audio>`;
}
