// 余晖 · Afterlight. Original 96-bar score with real piano, pipe organ and
// string section samples. See music/ for orchestration, sources and mix.
function createScore() {
  let ac, master, dry, fadeID, waves, engine, music, recording, bass, presence;
  let muted = false, paused = false, disposed = false;
  // Opening an audio device can block the main thread. Prepare a silent, suspended
  // context during loading. The instrument graph starts only on a user gesture.
  const Context = window.AudioContext || window.webkitAudioContext;
  function prepare(){
    if(!Context || ac || disposed) return;
    try {
      ac = new Context({latencyHint:'interactive'});
      if(ac.state==='running') ac.suspend().catch(()=>{});
    } catch { ac = null; }
  }
  prepare();
  let lastV, lastB, lastG;
  let lastDrive = -1, lastFlare = -1, boosting = false;
  const hz = n => 440 * 2 ** ((n - 69) / 12);
  const clamp = n => Math.min(1, Math.max(0, n || 0));
  let seed = 70211;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function gain(parent, value) {
    const g = ac.createGain();
    g.gain.value = value;
    g.connect(parent);
    return g;
  }
  function filter(parent, freq, type = 'lowpass', q = .45) {
    const f = ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    f.connect(parent);
    return f;
  }
  function tone(parent, wave, frequency, at, cents = 0) {
    const o = ac.createOscillator();
    if (wave) o.setPeriodicWave(wave);
    o.frequency.value = frequency;
    o.detune.value = cents;
    o.connect(parent);
    o.start(at);
    return o;
  }
  function timbre(amps) {
    return ac.createPeriodicWave(new Float32Array(amps.length), Float32Array.from(amps));
  }
  // Decoding is asynchronous. A user gesture still starts the audio clock.
  // The 250 ms guard bands keep codec padding outside the loop in both engines.
  async function decodeScore(){
    const node = document.getElementById('afterlight');
    const data = node.textContent.trim();
    let bytes;
    if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(data);
    else {
      const raw = atob(data);
      bytes = new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
    }
    const buffer = await ac.decodeAudioData(bytes.buffer);
    if (disposed) return;
    if(buffer.duration<180.25) throw Error('Incomplete audio');
    recording = buffer;
    node.remove();
    playScore();
  }
  function playScore(){
    if (!recording || !master || music || disposed) return;
    bass = filter(dry, 98, 'lowshelf');
    presence = filter(bass, 1580, 'peaking', .67);
    music = ac.createBufferSource();
    music.buffer = recording;
    music.loop = true;
    music.loopStart = .25;
    music.loopEnd = music.loopStart + 180;
    music.connect(presence);
    music.start(ac.currentTime+.018, music.loopStart);
    lastV = undefined;
  }
  function loadScore(){
    decodeScore().catch(()=>{
      if(!disposed) notify('配乐解码失败，请重新载入或更换浏览器');
    });
  }
  if (ac) loadScore();

  // A voice owns only a finite chain ending at its bus. Stopped sources and
  // envelopes become collectible together, even after hours of flying.
  function note(bus, wave, pitch, at, volume, attack, hold, decay, pan, cents = 0) {
    const stereo = ac.createStereoPanner();
    stereo.pan.value = pan;
    stereo.connect(bus);
    const env = gain(stereo, 0);
    const osc = tone(env, wave, hz(pitch), at, cents);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(volume, at + attack);
    env.gain.setTargetAtTime(0, at + attack + hold, decay);
    const end = at + attack + hold + decay * 6;
    env.gain.setValueAtTime(volume * .00248, end);
    env.gain.linearRampToValueAtTime(0, end + .04);
    osc.stop(end + .05);
    return osc;
  }
  function setupDrive() {
    const bus = filter(gain(dry, .56), 22, 'highpass');
    const body = gain(bus, .009);
    const motor = tone(body, waves.motor, 35, ac.currentTime);
    const turbine = tone(gain(body, .57), waves.motor, 51, ac.currentTime);
    const air = gain(bus, 0);
    const sweep = filter(air, 170, 'lowpass', .68);
    const noise = ac.createBufferSource();
    const wind = ac.createBuffer(2, Math.floor(ac.sampleRate * 2.1), ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = wind.getChannelData(ch);
      for (let i = 0; i < data.length; i++) data[i] = 2 * random() - 1;
    }
    noise.buffer = wind;
    noise.loop = true;
    noise.connect(sweep);
    noise.start();
    engine = {body, motor, turbine, air, sweep, bus};
  }
  function update(speed, boost, proximity) {
    if (!engine || paused || muted || disposed) return;
    const t = ac.currentTime;
    if (t - lastDrive < 1 / 36) return;
    lastDrive = t;
    const v = clamp(speed), b = clamp(boost), g = clamp(proximity);
    if (v === lastV && b === lastB && g === lastG) return;
    lastV = v; lastB = b; lastG = g;
    const {body, motor, turbine, air, sweep, bus} = engine;
    body.gain.setTargetAtTime(.008 + v * .024 + b * .018 + g * .01, t, .18);
    motor.frequency.setTargetAtTime(35 + 14 * v + 11 * b - 4 * g, t, .21);
    turbine.frequency.setTargetAtTime(52 + 22 * v + 32 * b + 3 * g, t, .31);
    air.gain.setTargetAtTime(.025 + v * .061 + b * .105 + .055 * g, t, .14);
    sweep.frequency.setTargetAtTime(145 + 105 * v + b * 660 + 170 * g, t, .19);
    if (music) {
      // The pedals grow as the ship approaches. Keep the piano intelligible
      // above the broadband rush of the engines during a boost.
      bass.gain.setTargetAtTime(1.65*g, t, 1.2);
      presence.gain.setTargetAtTime(1.5*b + .4*g, t, .42);
    }
    if (boosting ? b < .17 : b > .38) {
      boosting = !boosting;
      if (t - lastFlare < .26) return;
      lastFlare = t;
      const up = boosting;
      for (let j = 0; j < 3; j++) {
        const pitch = up ? 32 + j * 12 : 41 + j * 12;
        const osc = note(bus, waves.motor, pitch, t, (up ? .063 : .041) / (1 + j),
          up ? .28 : .064, .01, up ? .215 : .32, (j - 1) * .33);
        osc.frequency.exponentialRampToValueAtTime(hz(pitch + (up ? 24 : -19)), t + (up ? .84 : .7));
      }
    }
  }
  function sync() {
    if (!master || disposed) return;
    clearTimeout(fadeID);
    const stop = muted || paused;
    master.gain.setTargetAtTime(stop ? 0 : .91, ac.currentTime, stop ? .016 : .06);
    if (stop) {
      fadeID = setTimeout(() => {
        if ((muted || paused) && !disposed && ac.state === 'running') ac.suspend().catch(() => {});
      }, 125);
    } else {
      ac.resume().catch(() => {});
    }
  }
  function start() {
    if (disposed) return;
    if (master) {
      if (!muted && !paused && ac.state !== 'running') sync();
      return true;
    }
    if (!ac) {
      prepare();
      if (!ac) return false;
      loadScore();
    }
    master = gain(ac.destination, 0);
    dry = ac.createDynamicsCompressor();
    dry.threshold.value = -8;
    dry.knee.value = 5;
    dry.ratio.value = 3.5;
    dry.attack.value = .006;
    dry.release.value = .42;
    dry.connect(master);
    waves = {motor:timbre([0,1,.34,.19,.07,.063,.038,.016])};
    setupDrive();
    playScore();
    sync();
    return true;
  }
  return {
    start, update,
    setMuted(value) { if (!!value !== muted) { muted = !!value; sync(); } },
    setPaused(value) { if (!!value !== paused) { paused = !!value; sync(); } },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (music) music.stop();
      clearTimeout(fadeID);
      if (ac) ac.close().catch(() => {});
      ac = master = dry = engine = music = recording = bass = presence = waves = null;
    }
  };
}
