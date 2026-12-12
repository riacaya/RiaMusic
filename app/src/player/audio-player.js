export class AudioPlayer {
  constructor(audio, ui = {}) {
    this.audio = audio;
    this.playButton = ui.playButton;
    this.muteButton = ui.muteButton;
    this.volume = ui.volume;
    this.container = ui.container || null;
    this.bars = ui.bars || (this.container ? [...this.container.querySelectorAll('span')] : []);
    this.getActiveMedia = ui.getActiveMedia || null;
    this.getExternalAnalyser = ui.getExternalAnalyser || null;
    this.analyser = null;
    this.audioContext = null;
    this.playButton?.addEventListener("click", () => this.toggle());
    this.muteButton?.addEventListener("click", () => this.toggleMute());
    this.volume?.addEventListener("input", event => this.setVolume(event.target.value));
    this.audio.addEventListener("play", () => this.update(true));
    this.audio.addEventListener("pause", () => this.update(false));
  }

  async playFile(file) {
    if (!file) return;
    const uri = typeof file === "string" ? file : file.uri;
    const resolveUri = (typeof window !== "undefined" && window.RiaBridge?.resolvePlayableUri)
      ? (u) => window.RiaBridge.resolvePlayableUri(u)
      : ((typeof window !== "undefined" && window.Capacitor?.convertFileSrc) ? (u) => window.Capacitor.convertFileSrc(u) : (u) => u);
    this.audio.src = uri ? resolveUri(uri) : URL.createObjectURL(file);
    this.prepareAnalyser();
    await this.audio.play();
  }

  async toggle() {
    if (!this.audio.src) return;
    if (this.audio.paused) await this.audio.play();
    else this.audio.pause();
  }

  toggleMute() {
    this.audio.muted = !this.audio.muted;
    if (this.muteButton) this.muteButton.textContent = this.audio.muted ? "??" : "??";
  }

  setVolume(value) { this.audio.volume = Number(value) / 100; }
  update(playing) { if (this.playButton) this.playButton.textContent = playing ? "??" : "?"; }

  prepareAnalyser(){
    if(this.analyser||!(window.AudioContext||window.webkitAudioContext))return;
    try{
      const C=window.AudioContext||window.webkitAudioContext;
      const ctx=new C();
      this.audioContext=ctx;
      this._sources = this._sources || new WeakSet();
      this.analyser=ctx.createAnalyser();
      this.analyser.fftSize=128;
      this.analyser.connect(ctx.destination);
      this.attachMedia(this.audio);
      this.draw();
    }catch{}
  }
  attachMedia(el){
    try{
      if(!el || !this.audioContext || !this.analyser) return;
      this._sources = this._sources || new WeakSet();
      if(this._sources.has(el)) return;
      const source=this.audioContext.createMediaElementSource(el);
      source.connect(this.analyser);
      this._sources.add(el);
    }catch{}
  }
  startVisualiser(){this.prepareAnalyser()}
  resumeContext(){return this.audioContext?.resume?.()}

  draw(){
    // Tiruan visualizer laman mic Ria-Karaoke (mirror, bass di tengah, smoothed)
    if(!this.bars.length) return;
    const bars = this.bars;
    let data = null;
    const smoothed = new Array(bars.length).fill(0);
    const count = bars.length;
    const half = Math.floor(count / 2);
    const groups = Math.max(1, half);
    let simPhase = 0;
    const tick = () => {
      const active = (typeof this.getActiveMedia==='function' ? this.getActiveMedia() : this.audio) || this.audio;
      const playing = !!active && !active.paused && !active.ended;
      let analyser = this.analyser;
      const ext = (typeof this.getExternalAnalyser==='function') ? this.getExternalAnalyser() : null;
      if (ext && active && active.id === 'streamAudio') analyser = ext;
      if (!analyser) { requestAnimationFrame(tick); return; }
      if (!data || data.length !== analyser.frequencyBinCount) data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);
      let sum = 0; for (let i=0;i<data.length;i++) sum += data[i];
      const useSim = playing && sum < 2; // no analyser data (CORS/tainted)
      if (useSim) simPhase += 0.11;
      bars.forEach((bar, index) => {
        let target = 0;
        if (playing) {
          // mirror=true seperti laman mic Ria-Karaoke: bass di tengah, treble di tepi
          const group = index < half ? half - 1 - index : index - half;
          const g = Math.max(0, Math.min(group, groups - 1));
          const value = useSim
            ? (() => { const centerBoost = 1.25 - (g / Math.max(1, groups - 1)) * 0.75; const wave = (Math.sin(simPhase + g * 0.35) + 1) / 2; const wave2 = (Math.sin(simPhase * 1.4 + g * 0.18) + 1) / 2; return (85 * wave + 55 * wave2) * centerBoost; })()
            : (data[Math.min(g * 2, data.length - 1)] || 0);
          const norm = groups > 1 ? g / (groups - 1) : 0;
          const side = 1.15 - norm * 0.6;
          const scale = 1.35;
          target = Math.min(1, (value / 255) * side * scale);
        }
        const factor = target > smoothed[index] ? 0.5 : 0.18;
        smoothed[index] += (target - smoothed[index]) * factor;
        bar.style.height = (6 + smoothed[index] * 92).toFixed(1) + "%";
      });
      requestAnimationFrame(tick);
    };
    tick();
  }
}
