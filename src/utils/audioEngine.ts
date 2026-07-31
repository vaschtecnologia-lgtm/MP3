/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

class DJAudioEngine {
  public ctx: AudioContext | null = null;

  // Deck Nodes
  private sources: { A: AudioBufferSourceNode | null; B: AudioBufferSourceNode | null } = { A: null, B: null };
  private buffers: { A: AudioBuffer | null; B: AudioBuffer | null } = { A: null, B: null };
  
  // EQ Nodes
  private eqFilters: {
    A: { low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode } | null;
    B: { low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode } | null;
  } = { A: null, B: null };

  // Volume / Level Nodes
  private gains: { A: GainNode; B: GainNode } | null = null; // Channel faders
  private trims: { A: GainNode; B: GainNode } | null = null; // Gain knobs
  private crossfaderGains: { A: GainNode; B: GainNode } | null = null;
  public masterGain: GainNode | null = null;

  // Analysers for VU meters
  private analysers: { A: AnalyserNode; B: AnalyserNode; master: AnalyserNode } | null = null;

  // Recording Nodes
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];

  // Playback tracking parameters
  private startTime: { A: number; B: number } = { A: 0, B: 0 };
  private lastPausedAt: { A: number; B: number } = { A: 0, B: 0 };
  private pitchSettings: { A: number; B: number } = { A: 1.0, B: 1.0 };
  private currentVolumeSettings: { A: number; B: number } = { A: 1.0, B: 1.0 };
  private crossfaderVal: number = 0; // -1 to 1

  constructor() {
    // Lazy initialize so it doesn't crash on server-side or immediate mount
  }

  public init() {
    if (this.ctx) return;
    try {
      const AudioContextClass = typeof window !== 'undefined' ? (window.AudioContext || (window as any).webkitAudioContext) : null;
      if (!AudioContextClass) return;
      this.ctx = new AudioContextClass();

      // Create analysers
      this.analysers = {
        A: this.ctx.createAnalyser(),
        B: this.ctx.createAnalyser(),
        master: this.ctx.createAnalyser()
      };
      this.analysers.A.fftSize = 128;
      this.analysers.B.fftSize = 128;
      this.analysers.master.fftSize = 64;

      // Gains (Channel faders)
      this.gains = {
        A: this.ctx.createGain(),
        B: this.ctx.createGain()
      };
      this.gains.A.gain.value = 0.8;
      this.gains.B.gain.value = 0.8;

      // Trims (Pre-fader gains)
      this.trims = {
        A: this.ctx.createGain(),
        B: this.ctx.createGain()
      };
      this.trims.A.gain.value = 1.0;
      this.trims.B.gain.value = 1.0;

      // Crossfader target gains
      this.crossfaderGains = {
        A: this.ctx.createGain(),
        B: this.ctx.createGain()
      };

      // Master Gain
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.85;

      // Setup Master Routing & Recording
      this.mediaDest = this.ctx.createMediaStreamDestination();
      
      // Connect Crossfader output -> Master Gain
      this.crossfaderGains.A.connect(this.masterGain);
      this.crossfaderGains.B.connect(this.masterGain);

      // Master Gain -> Analyser -> Output
      this.masterGain.connect(this.analysers.master);
      this.analysers.master.connect(this.ctx.destination);
      
      // Master Gain -> Recorder destination
      this.masterGain.connect(this.mediaDest);

      // Initialize EQ filter trees for A and B
      this.eqFilters.A = this.createFilterTree(this.trims.A, this.gains.A);
      this.eqFilters.B = this.createFilterTree(this.trims.B, this.gains.B);

      // Route Volume gains to the crossfader
      this.gains.A.connect(this.analysers.A);
      this.analysers.A.connect(this.crossfaderGains.A);

      this.gains.B.connect(this.analysers.B);
      this.analysers.B.connect(this.crossfaderGains.B);

      this.updateCrossfaderGains(0); // Center
    } catch (e) {
      console.error("AudioEngine initialization error:", e);
    }
  }

  private createFilterTree(
    inputNode: AudioNode,
    outputNode: AudioNode
  ): { low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode } | null {
    if (!this.ctx) return null;

    try {
      const low = this.ctx.createBiquadFilter();
      low.type = "lowshelf";
      low.frequency.value = 250;
      low.gain.value = 0;

      const mid = this.ctx.createBiquadFilter();
      mid.type = "peaking";
      mid.frequency.value = 1000;
      mid.Q.value = 1.0;
      mid.gain.value = 0;

      const high = this.ctx.createBiquadFilter();
      high.type = "highshelf";
      high.frequency.value = 4000;
      high.gain.value = 0;

      // Input -> Lowshelf -> Peaking -> Highshelf -> Output
      inputNode.connect(low);
      low.connect(mid);
      mid.connect(high);
      high.connect(outputNode);

      return { low, mid, high };
    } catch (e) {
      console.error("Failed to create filter tree", e);
      return null;
    }
  }

  // --- PLAYBACK CONTROLS ---

  public loadTrack(deckId: 'A' | 'B', buffer: AudioBuffer) {
    this.init();
    this.buffers[deckId] = buffer;
    this.lastPausedAt[deckId] = 0;
  }

  public play(deckId: 'A' | 'B', offset: number = 0, onEndedCallback?: () => void) {
    this.init();
    if (!this.ctx || !this.trims) return;
    
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const buffer = this.buffers[deckId];
    if (!buffer) return;

    this.stop(deckId);

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = false;

      // Pitch tempo mapping: pitch = 1.0 is default playbackRate.
      source.playbackRate.value = this.pitchSettings[deckId];

      // Connect Source -> Gain/Trim
      const trim = this.trims[deckId];
      if (trim) source.connect(trim);

      // Track state times
      this.startTime[deckId] = this.ctx.currentTime - offset / (this.pitchSettings[deckId] || 1.0);
      this.lastPausedAt[deckId] = offset;

      source.onended = () => {
        // Trigger callback if it matches current active source
        if (this.sources[deckId] === source) {
          this.sources[deckId] = null;
          if (onEndedCallback) onEndedCallback();
        }
      };

      source.start(0, offset);
      this.sources[deckId] = source;
    } catch (e) {
      console.error(`Error playing deck ${deckId}:`, e);
    }
  }

  public pause(deckId: 'A' | 'B') {
    const source = this.sources[deckId];
    if (source) {
      this.lastPausedAt[deckId] = this.getCurrentTime(deckId);
      try {
        source.stop();
      } catch (e) {}
      this.sources[deckId] = null;
    }
  }

  public stop(deckId: 'A' | 'B') {
    const source = this.sources[deckId];
    if (source) {
      try {
        source.stop();
      } catch (e) {
        // Already stopped or finished
      }
      this.sources[deckId] = null;
    }
  }

  public seek(deckId: 'A' | 'B', timeInSeconds: number, onEndedCallback?: () => void) {
    const isPlaying = this.isPlaying(deckId);
    const buffer = this.buffers[deckId];
    if (!buffer) return;

    const clampedTime = Math.max(0, Math.min(buffer.duration, timeInSeconds));
    this.lastPausedAt[deckId] = clampedTime;

    if (isPlaying) {
      this.play(deckId, clampedTime, onEndedCallback);
    }
  }

  public isPlaying(deckId: 'A' | 'B'): boolean {
    return this.sources[deckId] !== null;
  }

  public getCurrentTime(deckId: 'A' | 'B'): number {
    if (!this.isPlaying(deckId) || !this.ctx) {
      return this.lastPausedAt[deckId];
    }
    const elapsed = this.ctx.currentTime - this.startTime[deckId];
    const trueTime = elapsed * (this.pitchSettings[deckId] || 1.0);
    
    // Clamp to track duration
    const duration = this.buffers[deckId]?.duration || 0;
    return duration > 0 ? Math.min(duration, Math.max(0, trueTime)) : Math.max(0, trueTime);
  }

  // --- PARAMETERS & FX ---

  public setVolume(deckId: 'A' | 'B', value: number) {
    this.init();
    this.currentVolumeSettings[deckId] = value;
    if (this.gains && this.ctx) {
      try {
        this.gains[deckId].gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
      } catch (e) {}
    }
  }

  public getVolume(deckId: 'A' | 'B'): number {
    return this.currentVolumeSettings[deckId];
  }

  public setTrim(deckId: 'A' | 'B', value: number) {
    this.init();
    if (this.trims && this.ctx) {
      try {
        this.trims[deckId].gain.setTargetAtTime(value, this.ctx.currentTime, 0.02);
      } catch (e) {}
    }
  }

  public setPitch(deckId: 'A' | 'B', pitchMultiplier: number) {
    this.init();
    this.pitchSettings[deckId] = pitchMultiplier;
    
    // Dynamically adjust executing source playback speed if active
    const source = this.sources[deckId];
    if (source && this.ctx) {
      try {
        const currentPos = this.getCurrentTime(deckId);
        source.playbackRate.setTargetAtTime(pitchMultiplier, this.ctx.currentTime, 0.025);
        this.startTime[deckId] = this.ctx.currentTime - currentPos / (pitchMultiplier || 1.0);
      } catch (e) {}
    }
  }

  public getPitch(deckId: 'A' | 'B'): number {
    return this.pitchSettings[deckId];
  }

  public setEq(deckId: 'A' | 'B', band: 'low' | 'mid' | 'high', decibels: number) {
    this.init();
    const filterGroup = this.eqFilters[deckId];
    if (filterGroup && this.ctx) {
      try {
        const targetGain = Math.max(-26, Math.min(12, decibels));
        filterGroup[band].gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.035);
      } catch (e) {}
    }
  }

  public setCrossfader(val: number) {
    this.init();
    this.crossfaderVal = val; // range -1 to 1
    this.updateCrossfaderGains(val);
  }

  private updateCrossfaderGains(value: number) {
    if (!this.crossfaderGains || !this.ctx) return;
    
    const normalized = (value + 1) / 2; // scale 0 to 1
    
    const gainA = Math.cos(normalized * Math.PI * 0.5);
    const gainB = Math.sin(normalized * Math.PI * 0.5);
    
    try {
      this.crossfaderGains.A.gain.setTargetAtTime(gainA, this.ctx.currentTime, 0.02);
      this.crossfaderGains.B.gain.setTargetAtTime(gainB, this.ctx.currentTime, 0.02);
    } catch (e) {}
  }

  // --- ANALYSERS & VU METERS ---

  public getLevels(): { deckA: number; deckB: number; master: number } {
    if (!this.ctx || !this.analysers) {
      return { deckA: 0, deckB: 0, master: 0 };
    }

    const getVuLevel = (analyser: AnalyserNode): number => {
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      analyser.getByteFrequencyData(dataArray);

      let sum = 0;
      for (let i = 0; i < bufferLength; i++) {
        sum += dataArray[i];
      }
      return sum / bufferLength / 255; // Scale [0, 1]
    };

    const isPlayingA = this.isPlaying('A');
    const isPlayingB = this.isPlaying('B');

    return {
      deckA: isPlayingA ? getVuLevel(this.analysers.A) : 0,
      deckB: isPlayingB ? getVuLevel(this.analysers.B) : 0,
      master: (isPlayingA || isPlayingB) ? getVuLevel(this.analysers.master) : 0
    };
  }

  public getAnalyser(deckId: 'A' | 'B'): AnalyserNode | null {
    this.init();
    return this.analysers ? this.analysers[deckId] : null;
  }

  // --- RECORDING ---

  public startRecording() {
    this.init();
    if (!this.mediaDest) return;

    this.recordedChunks = [];
    const options = { mimeType: 'audio/webm' };
    
    try {
      this.mediaRecorder = new MediaRecorder(this.mediaDest.stream, options);
    } catch (e) {
      // Fallback if audio/webm unsupported
      this.mediaRecorder = new MediaRecorder(this.mediaDest.stream);
    }

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.recordedChunks.push(event.data);
      }
    };

    this.mediaRecorder.start(250); // Slice size
  }

  public stopRecording(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder) {
        reject("No active recording session");
        return;
      }

      this.mediaRecorder.onstop = () => {
        const superBlob = new Blob(this.recordedChunks, { type: 'audio/webm' });
        resolve(superBlob);
      };

      this.mediaRecorder.stop();
      this.mediaRecorder = null;
    });
  }
}

export const audioEngine = new DJAudioEngine();
