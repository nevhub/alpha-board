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

  const queue = [];
  let speaking = false;

  function voiceByName(voiceName) {
    if (!voiceName || !window.speechSynthesis) return null;
    return window.speechSynthesis.getVoices().find((voice) => voice.name === voiceName) || null;
  }

  function speakNext() {
    if (speaking || !queue.length || !window.speechSynthesis) return;
    const next = queue.shift();
    speaking = true;
    const utter = new SpeechSynthesisUtterance(next.text);
    utter.rate = 1.02;
    utter.pitch = 0.95;
    utter.volume = Math.max(0, Math.min(1, next.volume));
    const match = voiceByName(next.voiceName);
    if (match) utter.voice = match;
    utter.onend = () => {
      speaking = false;
      speakNext();
    };
    utter.onerror = () => {
      speaking = false;
      speakNext();
    };
    window.speechSynthesis.speak(utter);
  }

  function speak(text, volume, voiceName) {
    if (!text || !window.speechSynthesis) return;
    queue.push({ text, volume, voiceName });
    speakNext();
  }

  function voices() {
    if (!window.speechSynthesis) return [];
    return window.speechSynthesis.getVoices();
  }

  return { chime, speak, voices };
})();
