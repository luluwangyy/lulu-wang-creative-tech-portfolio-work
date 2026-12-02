function createPublicSound() {
  let context, output, wind, water, splash;
  let muted = false;
  let playing = false;
  let mix = 1;
  let feet = [];

  function noise(seconds, seed) {
    const count = Math.round(context.sampleRate * seconds);
    const buffer = context.createBuffer(1, count, context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < count; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      samples[i] = seed / 2147483648 - 1;
    }
    return buffer;
  }

  function filteredLoop(buffer, type, frequency, bandwidth) {
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const level = context.createGain();
    source.buffer = buffer;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = bandwidth;
    source.connect(filter).connect(level).connect(output);
    level.gain.value = 0;
    source.start();
    return level.gain;
  }

  function prime() {
    const Engine = window.AudioContext || window.webkitAudioContext;
    if (!Engine) return;
    if (!context) {
      context = new Engine();
      output = context.createGain();
      output.gain.value = 0;
      output.connect(context.destination);
      wind = filteredLoop(noise(4, 1039), 'lowpass', 490, .48);
      water = filteredLoop(noise(5.3, 6211), 'bandpass', 820, .72);
      splash = noise(.57, 7369);
    }
    if (context.state === 'suspended') void context.resume().catch(() => {});
  }

  function updateVolume() {
    if (!context) return;
    output.gain.setTargetAtTime(playing && !muted ? .58 * mix : 0, context.currentTime, .19);
  }

  function start() {
    playing = true;
    feet = [];
    updateVolume();
  }

  function stop() {
    playing = false;
    feet = [];
    updateVolume();
  }

  function setMuted(value) {
    muted = value;
    updateVolume();
  }

  function setMix(value) {
    if (value === mix) return;
    mix = value;
    updateVolume();
  }

  function playSplash(index, strength) {
    const time = context.currentTime;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const level = context.createGain();
    source.buffer = splash;
    source.playbackRate.value = .85 + (index % 7) * .037;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(960, time);
    filter.frequency.exponentialRampToValueAtTime(135, time + .33);
    level.gain.setValueAtTime(.0001, time);
    level.gain.exponentialRampToValueAtTime(strength, time + .034);
    level.gain.exponentialRampToValueAtTime(.0001, time + .47);
    source.connect(filter).connect(level).connect(output);
    source.start(time);
    source.stop(time + .5);
  }

  function tick(t, contacts) {
    if (!playing || !context) return;
    const now = context.currentTime;
    wind.setTargetAtTime(.12 + .022 * Math.sin(t * 1.16) + .015 * Math.sin(t * 2.59), now, .2);
    water.setTargetAtTime(.042 + .014 * Math.sin(t * 1.81 + 1.7), now, .17);
    const next = contacts.map(contact => Boolean(contact?.planted));
    if (feet.length && !muted) {
      next.forEach((planted, index) => {
        if (planted && !feet[index]) playSplash(index, .23 - .021 * Math.floor(index / 4));
      });
    }
    feet = next;
  }

  return { prime, start, stop, setMuted, setMix, tick };
}
