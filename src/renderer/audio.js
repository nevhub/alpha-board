'use strict';

const AlphaAudio = (() => {
  let ctx = null;

  function context() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function chime(volume) {
    const audio = context();
    const now = audio.currentTime;
    const gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    gain.connect(audio.destination);

    [880, 1320].forEach((freq, index) => {
      const osc = audio.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + index * 0.08);
      osc.connect(gain);
      osc.start(now + index * 0.08);
      osc.stop(now + 0.42);
    });
  }

  function speak(text, volume, voiceName) {
    if (!text || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.02;
    utter.pitch = 0.95;
    utter.volume = Math.max(0, Math.min(1, volume));
    if (voiceName) {
      const match = window.speechSynthesis.getVoices().find((voice) => voice.name === voiceName);
      if (match) utter.voice = match;
    }
    window.speechSynthesis.speak(utter);
  }

  return { chime, speak };
})();
