/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Robust Client-Side Audio BPM Detection
 * Analyzes audio amplitude peaks to detect heartbeats/drumpatterns in the audio.
 */
export function detectBpmFromBuffer(buffer: AudioBuffer): { bpm: number; peaks: number[] } {
  const channelData = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  
  // 1. Decimate/Downsample for speed & performance (take every 10 samples)
  const step = 10;
  const decimatedLength = Math.floor(channelData.length / step);
  
  // 2. Waveform energy analysis + low-pass filtering. 
  // We compute local absolute energy peaks to highlight rhythmic components.
  const peaks: number[] = [];
  const peakThreshold = 0.65; // energy threshold relative to max
  
  // To draw a static waveform preview, we can downsample to 100 points
  const waveformBins = 150;
  const binSize = Math.floor(channelData.length / waveformBins);
  const staticPeaks: number[] = [];
  for (let i = 0; i < waveformBins; i++) {
    let max = 0;
    const start = i * binSize;
    const end = Math.min(start + binSize, channelData.length);
    for (let j = start; j < end; j += 15) {
      const val = Math.abs(channelData[j]);
      if (val > max) max = val;
    }
    staticPeaks.push(max);
  }

  // Find beats
  // Minimum sample distance between beats (e.g. 60 BPM = 1 beat per sec = sampleRate / decimated step)
  // At 200 BPM, distance is sampleRate * 60 / 200 / step.
  // Let's assume BPM is between 60 and 200.
  const minInterval = (sampleRate * 60) / 200 / step; 
  let lastPeakIndex = 0;
  
  // Find top absolute peak value
  let maxAbsValue = 0.01;
  for (let i = 0; i < decimatedLength; i += 10) {
    const val = Math.abs(channelData[i * step]);
    if (val > maxAbsValue) maxAbsValue = val;
  }
  
  const threshold = maxAbsValue * peakThreshold;
  const peakIndices: number[] = [];
  
  for (let i = 0; i < decimatedLength; i++) {
    const val = Math.abs(channelData[i * step]);
    if (val > threshold) {
      if ((i - lastPeakIndex) > minInterval) {
        peakIndices.push(i * step);
        lastPeakIndex = i;
      }
    }
  }
  
  if (peakIndices.length < 2) {
    // Fallback default BPM if not enough beats
    return { bpm: 124, peaks: staticPeaks };
  }
  
  // 3. Calculate intervals between beats
  const intervals: number[] = [];
  for (let i = 1; i < peakIndices.length; i++) {
    const intervalInSec = (peakIndices[i] - peakIndices[i - 1]) / sampleRate;
    intervals.push(intervalInSec);
  }
  
  // Group intervals to find the most common range (histogram model)
  const bpmCandidates = intervals.map(interv => 60 / interv);
  
  // Filter out anomalies (e.g. BPM under 50 or over 300)
  const validBpms = bpmCandidates.filter(b => b >= 55 && b <= 200);
  if (validBpms.length === 0) {
    return { bpm: 120, peaks: staticPeaks };
  }
  
  // Simple clustering - group by bins of size 4 bpm and find the one with maximum vote
  const bpmCounts: { [key: string]: number } = {};
  validBpms.forEach(val => {
    // Round to nearest integer to group them
    const rounded = Math.round(val);
    bpmCounts[rounded] = (bpmCounts[rounded] || 0) + 1;
    // Also vote for adjacent BPMs
    const plus = Math.round(val + 1);
    const minus = Math.round(val - 1);
    bpmCounts[plus] = (bpmCounts[plus] || 0) + 0.5;
    bpmCounts[minus] = (bpmCounts[minus] || 0) + 0.5;
  });
  
  let bestBpm = 120;
  let maxCount = 0;
  Object.keys(bpmCounts).forEach(bpmKey => {
    if (bpmCounts[bpmKey] > maxCount) {
      maxCount = bpmCounts[bpmKey];
      bestBpm = parseInt(bpmKey, 10);
    }
  });

  // Re-scale BPM if it's unreasonably doubled or halved
  if (bestBpm < 70) bestBpm = bestBpm * 2;
  if (bestBpm > 150) {
    // If techno/acid, keep 130+, otherwise if it's house-like we can half it.
    // Let's keep it if it points to a stable range.
  }
  
  return { bpm: Math.max(70, Math.min(180, bestBpm)), peaks: staticPeaks };
}

/**
 * Synthesizes cool loop tracks programmatically using Web Audio's OfflineAudioContext.
 * This guarantees offline capability + beautiful fully DJ-mixable sounds immediately on load!
 */
export async function synthesizeLoop(
  style: 'house' | 'techno' | 'ambient' | 'electro',
  bpm: number,
  durationInSeconds: number = 32
): Promise<{ buffer: AudioBuffer; peaks: number[] }> {
  // Common context config: 44.1kHz Stereo
  const sampleRate = 44100;
  const numChannels = 2;
  const totalSamples = sampleRate * durationInSeconds;
  
  const offlineCtx = new OfflineAudioContext(numChannels, totalSamples, sampleRate);
  
  // Time/beat subdivisions
  const beatDuration = 60 / bpm;
  const numBeats = Math.floor(durationInSeconds / beatDuration);
  
  // Let's create an elegant drum beat channel
  const masterGain = offlineCtx.createGain();
  masterGain.gain.setValueAtTime(0.85, 0);
  masterGain.connect(offlineCtx.destination);
  
  // 1. Kick Drum Synthesizer (for House, Techno, Electro)
  if (style !== 'ambient') {
    const isTechno = style === 'techno';
    const kickInterval = beatDuration; // Four-on-the-floor
    
    for (let beat = 0; beat < numBeats; beat++) {
      const startTime = beat * kickInterval;
      
      const osc = offlineCtx.createOscillator();
      const kickGain = offlineCtx.createGain();
      
      osc.type = 'sine';
      // Pitch sweeping from 160Hz -> 30Hz
      osc.frequency.setValueAtTime(isTechno ? 140 : 160, startTime);
      osc.frequency.exponentialRampToValueAtTime(35, startTime + 0.12);
      
      // Amplitude decay envelope
      kickGain.gain.setValueAtTime(isTechno ? 1.4 : 1.1, startTime);
      kickGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.18);
      
      osc.connect(kickGain);
      kickGain.connect(masterGain);
      
      osc.start(startTime);
      osc.stop(startTime + 0.2);
    }
  }

  // 2. Hi-Hat Synthesizer (White noise with high pass filter)
  if (style !== 'ambient') {
    // Generate white noise buffer
    const bufferSize = sampleRate * 0.15;
    const noiseBuffer = offlineCtx.createBuffer(1, bufferSize, sampleRate);
    const noiseData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      noiseData[i] = Math.random() * 2 - 1;
    }
    
    // HiHats on offbeats (0.5, 1.5, 2.5 etc)
    const hatInterval = beatDuration;
    for (let beat = 0; beat < numBeats; beat++) {
      const startTime = (beat + 0.5) * hatInterval; // Offbeat
      
      // Noise source
      const noiseNode = offlineCtx.createBufferSource();
      noiseNode.buffer = noiseBuffer;
      
      const noiseFilter = offlineCtx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.setValueAtTime(7000, startTime);
      
      const hatGain = offlineCtx.createGain();
      hatGain.gain.setValueAtTime(0.08, startTime);
      hatGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.08);
      
      noiseNode.connect(noiseFilter);
      noiseFilter.connect(hatGain);
      hatGain.connect(masterGain);
      
      noiseNode.start(startTime);
    }
    
    // Quick closed hats on eighth notes occasionally (e.g. if style is techno)
    if (style === 'techno' || style === 'electro') {
      for (let beat = 0; beat < numBeats; beat++) {
        const doubleHats = [0.25, 0.75];
        doubleHats.forEach(fraction => {
          const startTime = (beat + fraction) * hatInterval;
          const noiseNode = offlineCtx.createBufferSource();
          noiseNode.buffer = noiseBuffer;
          
          const noiseFilter = offlineCtx.createBiquadFilter();
          noiseFilter.type = 'highpass';
          noiseFilter.frequency.setValueAtTime(9000, startTime);
          
          const hatGain = offlineCtx.createGain();
          hatGain.gain.setValueAtTime(0.03, startTime);
          hatGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.03);
          
          noiseNode.connect(noiseFilter);
          noiseFilter.connect(hatGain);
          hatGain.connect(masterGain);
          
          noiseNode.start(startTime);
        });
      }
    }
  }

  // 3. Bassline / Chords Synthesizer
  if (style === 'house') {
    // Cool rolling house synth bassline in D minor (D2=73Hz, F2=87Hz, A2=110Hz, C3=130Hz)
    const bassNotes = [73.42, 73.42, 87.31, 87.31, 110.00, 98.00, 73.42, 65.41]; 
    const bassSteps = 8; // 8-step pattern looping
    const stepDuration = beatDuration / 2; // eighth notes
    const totalSteps = numBeats * 2;
    
    for (let step = 0; step < totalSteps; step++) {
      // Occasional rhythmic syncopation on steps 1, 3, 4, 6
      const patternIdx = step % bassSteps;
      if (patternIdx === 0 || patternIdx === 2 || patternIdx === 3 || patternIdx === 5 || patternIdx === 7) {
        const startTime = step * stepDuration;
        const noteFreq = bassNotes[patternIdx];
        
        const osc = offlineCtx.createOscillator();
        const subOsc = offlineCtx.createOscillator();
        const bassFilter = offlineCtx.createBiquadFilter();
        const bassGain = offlineCtx.createGain();
        
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(noteFreq, startTime);
        
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(noteFreq / 2, startTime); // sub octave
        
        bassFilter.type = 'lowpass';
        // filter envelope decaying down for bass pluck
        bassFilter.frequency.setValueAtTime(800, startTime);
        bassFilter.frequency.exponentialRampToValueAtTime(220, startTime + 0.15);
        
        bassGain.gain.setValueAtTime(0.18, startTime);
        bassGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);
        
        osc.connect(bassFilter);
        subOsc.connect(bassFilter);
        bassFilter.connect(bassGain);
        bassGain.connect(masterGain);
        
        osc.start(startTime);
        subOsc.start(startTime);
        osc.stop(startTime + 0.23);
        subOsc.stop(startTime + 0.23);
      }
    }
    
    // Add warm house chord stab every 4 beats
    for (let beat = 0; beat < numBeats; beat += 4) {
      if (beat + 3 >= numBeats) break;
      const startTime = beat * beatDuration + 0.5 * beatDuration; // Syncopated stab onset
      
      const chords = [
        [146.83, 174.61, 220.00, 261.63], // Dm7 (D3, F3, A3, C4)
        [130.81, 164.81, 196.00, 246.94], // Cmaj7 (C3, E3, G3, B3)
        [116.54, 146.83, 174.61, 220.00], // Bbmaj7 (Bb2, D3, F3, A3)
        [130.81, 164.81, 196.00, 246.94]  // Cmaj7
      ];
      
      const chordNotes = chords[Math.floor(beat / 4) % chords.length];
      
      chordNotes.forEach(freq => {
        const osc = offlineCtx.createOscillator();
        const filter = offlineCtx.createBiquadFilter();
        const gain = offlineCtx.createGain();
        
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        
        // Chorus/detune effect simulation
        osc.detune.setValueAtTime(Math.random() * 10 - 5, startTime);
        
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1400, startTime);
        filter.Q.setValueAtTime(1.5, startTime);
        
        gain.gain.setValueAtTime(0.04, startTime);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.6);
        
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(masterGain);
        
        osc.start(startTime);
        osc.stop(startTime + 0.65);
      });
    }
  }

  if (style === 'techno') {
    // Fast acidic techno arpeggio in D minor
    // Pattern of 16th notes
    const synthNotes = [146.83, 146.83, 293.66, 174.61, 220.00, 196.00, 261.63, 146.83];
    const notesLength = synthNotes.length;
    const stepDuration = beatDuration / 4; // 16th notes
    const totalSteps = numBeats * 4;
    
    for (let step = 0; step < totalSteps; step++) {
      // Loop pattern with some accents
      const patternIdx = step % notesLength;
      
      // Keep some steps empty for rhythm
      if (step % 4 !== 1) { 
        const startTime = step * stepDuration;
        const noteFreq = synthNotes[patternIdx];
        
        const osc = offlineCtx.createOscillator();
        const subOsc = offlineCtx.createOscillator();
        const filter = offlineCtx.createBiquadFilter();
        const scaleGain = offlineCtx.createGain();
        
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(noteFreq, startTime);
        
        // detuning
        osc.detune.setValueAtTime(6, startTime);
        
        subOsc.type = 'sawtooth';
        subOsc.frequency.setValueAtTime(noteFreq, startTime);
        subOsc.detune.setValueAtTime(-6, startTime);
        
        filter.type = 'lowpass';
        // highly resonant envelope sweep
        filter.Q.setValueAtTime(7.0, startTime);
        filter.frequency.setValueAtTime(1800, startTime);
        filter.frequency.exponentialRampToValueAtTime(350, startTime + 0.1);
        
        const accent = (step % 8 === 0 || step % 8 === 3) ? 1.5 : 1.0;
        scaleGain.gain.setValueAtTime(0.065 * accent, startTime);
        scaleGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.12);
        
        osc.connect(filter);
        subOsc.connect(filter);
        filter.connect(scaleGain);
        scaleGain.connect(masterGain);
        
        osc.start(startTime);
        subOsc.start(startTime);
        osc.stop(startTime + 0.15);
        subOsc.stop(startTime + 0.15);
      }
    }
  }

  if (style === 'ambient') {
    // Shimmering ambient pads with slow LFOs
    const chordPad = [110.00, 164.81, 220.00, 277.18, 329.63, 440.00]; // A major 7 pad (A2, E3, A3, C#4, E4, A4)
    
    chordPad.forEach((freq, idx) => {
      const startTime = 0.5 + idx * 0.2;
      const osc = offlineCtx.createOscillator();
      const osc2 = offlineCtx.createOscillator();
      const gainNode = offlineCtx.createGain();
      const filter = offlineCtx.createBiquadFilter();
      
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, startTime);
      osc.detune.setValueAtTime(8, startTime);
      
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(freq, startTime);
      osc2.detune.setValueAtTime(-8, startTime);
      
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, startTime);
      filter.frequency.linearRampToValueAtTime(650, startTime + 8);
      filter.frequency.linearRampToValueAtTime(280, startTime + 16);
      filter.frequency.linearRampToValueAtTime(500, startTime + 24);
      filter.frequency.linearRampToValueAtTime(100, durationInSeconds - 0.5);
      
      gainNode.gain.setValueAtTime(0, 0);
      gainNode.gain.linearRampToValueAtTime(0.045, startTime + 3.0); // Slow fade-in
      gainNode.gain.setValueAtTime(0.045, durationInSeconds - 4.5);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, durationInSeconds - 0.5); // Slow fade-out
      
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gainNode);
      gainNode.connect(masterGain);
      
      osc.start(startTime);
      osc2.start(startTime);
      osc.stop(durationInSeconds);
      osc2.stop(durationInSeconds);
    });
    
    // Add cool slow periodic wind wind sounds / synth blips
    for (let blip = 0; blip < 8; blip++) {
      const startTime = blip * 4.0 + 2.0;
      const osc = offlineCtx.createOscillator();
      const gainNode = offlineCtx.createGain();
      
      osc.type = 'sine';
      // Pentatonic blips
      const freqs = [329.63, 392.00, 440.00, 523.25, 587.33, 659.25];
      const selectedFreq = freqs[blip % freqs.length];
      osc.frequency.setValueAtTime(selectedFreq, startTime);
      
      gainNode.gain.setValueAtTime(0, startTime);
      gainNode.gain.linearRampToValueAtTime(0.03, startTime + 0.8);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + 3.2);
      
      osc.connect(gainNode);
      gainNode.connect(masterGain);
      osc.start(startTime);
      osc.stop(startTime + 3.5);
    }
  }

  if (style === 'electro') {
    // 808-style electro beat with rhythmic bass riffs
    const stepDuration = beatDuration / 4; // 16th notes
    const drumPattern = [
      // K, H, S, H... mapping
      1, 0, 0, 1,  0, 0, 1, 0,  0, 1, 0, 0,  1, 0, 1, 0
    ];
    
    // Render continuous 808 clap backbeat on beats 2 and 4 (step 4, 12 out of 16)
    for (let step = 0; step < numBeats * 4; step++) {
      const patternIdx = step % 16;
      const startTime = step * stepDuration;
      
      if (patternIdx === 4 || patternIdx === 12) {
        // Synthesizing a rim-shot / clap sound
        const osc = offlineCtx.createOscillator();
        const clapGain = offlineCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(340, startTime);
        
        clapGain.gain.setValueAtTime(0.12, startTime);
        clapGain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.08);
        
        osc.connect(clapGain);
        clapGain.connect(masterGain);
        osc.start(startTime);
        osc.stop(startTime + 0.1);
      }
      
      // Funky syncopated bass synth at electro tempo
      if (patternIdx === 0 || patternIdx === 3 || patternIdx === 6 || patternIdx === 8 || patternIdx === 10 || patternIdx === 11 || patternIdx === 14) {
        // Notes: F1(43Hz), C2(65Hz), Db2(69Hz), Bb1(58Hz)
        const bassFreqs = [43.65, 43.65, 65.41, 69.30, 58.27, 58.27, 43.65, 65.41];
        const freq = bassFreqs[Math.floor(step / 2) % bassFreqs.length];
        
        const osc = offlineCtx.createOscillator();
        const lowpass = offlineCtx.createBiquadFilter();
        const gainNode = offlineCtx.createGain();
        
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq * 2, startTime); // Double it for bass clarity
        
        lowpass.type = 'lowpass';
        lowpass.frequency.setValueAtTime(450, startTime);
        lowpass.Q.setValueAtTime(4, startTime);
        
        gainNode.gain.setValueAtTime(0.1, startTime);
        gainNode.gain.exponentialRampToValueAtTime(0.001, startTime + 0.15);
        
        osc.connect(lowpass);
        lowpass.connect(gainNode);
        gainNode.connect(masterGain);
        osc.start(startTime);
        osc.stop(startTime + 0.16);
      }
    }
  }
  
  // 4. Render Offline Context to Buffer
  const renderedBuffer = await offlineCtx.startRendering();
  
  // Create a beautiful static peaks layout for visualization
  const peaksResults = detectBpmFromBuffer(renderedBuffer);
  
  return {
    buffer: renderedBuffer,
    peaks: peaksResults.peaks
  };
}
