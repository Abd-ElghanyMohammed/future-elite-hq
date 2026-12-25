/*
 * voice.js — real audio through Agora, and nothing at all when it is missing.
 *
 * The page never holds the App Certificate: the API mints a short-lived token
 * for one channel and one uid, and this module only carries it. Every failure
 * here is soft. If the SDK cannot load, if the token is refused or if the
 * microphone is blocked, the meeting carries on with the microphone switches
 * acting as indicators, and the panel says so instead of pretending.
 */
let sdkPromise = null;

/*
 * The API gives every participant a uid derived from their member id, so a
 * volume level can be matched to a character. The rule, from the backend
 * README under "Voice meeting uid": strip the dashes from the member uuid,
 * take the first eight hex characters as an integer, mask it with 0x7FFFFFFF,
 * and use 1 when that is 0. The server's uid is still what our own token
 * carries; this is only for reading other people's levels.
 */
export function uidForMember(id) {
  const hex = String(id || '').replace(/-/g, '').slice(0, 8);
  const n = Number.parseInt(hex, 16);
  if (!Number.isFinite(n)) return 1;
  return (n & 0x7fffffff) || 1;
}

function loadSdk() {
  if (!sdkPromise) {
    sdkPromise = import('agora-rtc-sdk-ng').then((m) => {
      const sdk = m && m.default && m.default.createClient ? m.default : m;
      if (!sdk || !sdk.createClient) throw new Error('The voice client did not load.');
      return sdk;
    });
  }
  return sdkPromise;
}

/* A meter that reads a remote track's own audio, per frame.
 *
 * The SDK's volume-indicator reports every two seconds - its own typings say so
 * - and the mouth on a member's figure is driven from it, which is why a face
 * runs up to two seconds behind the voice you hear. This reads the track itself
 * through Web Audio instead: an analyser on the subscribed stream, sampled as
 * often as the caller asks, so the mouth can move with the sound.
 *
 * It never throws and never returns a guess: no track, no Web Audio or a
 * refused stream all give a meter that reads zero, and the caller keeps its own
 * fallback for that uid.
 */
export function createMeter(stream, ctx) {
  try {
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.6;
    src.connect(analyser);
    /* time-domain RMS, not an average of the spectrum: a voice is a handful of
     * loud bins in a field of quiet ones, so averaging bins reads a shout and a
     * whisper as the same small number */
    const data = new Uint8Array(analyser.fftSize);
    return {
      read() {
        try {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          return Math.sqrt(sum / data.length);
        } catch {
          return 0;
        }
      },
      close() {
        try { src.disconnect(); } catch { /* already gone */ }
        try { analyser.disconnect(); } catch { /* already gone */ }
      },
    };
  } catch {
    return null;
  }
}

/* The live levels, outside React on purpose: a figure reads this once per frame
 * and nothing re-renders because of it. */
const live = new Map();
export function liveLevel(uid) {
  const v = live.get(String(uid));
  return v === undefined ? null : v;
}

export function createVoice({ onLevels, onStatus } = {}) {
  let client = null;
  let mic = null;
  let joined = false;
  /* uid -> meter, and the one AudioContext they share */
  let meterCtx = null;
  let stopSampler = null;
  const meters = new Map();
  function closeMeters() {
    for (const m of meters.values()) m.meter.close();
    meters.clear();
    live.clear();
    if (meterCtx) {
      try { meterCtx.close(); } catch { /* already closed */ }
      meterCtx = null;
    }
  }

  async function leave() {
    if (stopSampler) { stopSampler(); stopSampler = null; }
    try {
      if (mic) {
        mic.stop();
        mic.close();
      }
    } catch {
      /* already gone */
    }
    mic = null;
    try {
      if (client) await client.leave();
    } catch {
      /* already gone */
    }
    client = null;
    joined = false;
    closeMeters();
    onLevels && onLevels({});
  }

  async function join({ appId, channel, token, uid }) {
    const AgoraRTC = await loadSdk();
    await leave();
    client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
    // Agora only announces a track at the moment it is published. Someone who
    // was already speaking when we joined is listed with hasAudio already true
    // and never fires user-published, so subscribe from every place that can
    // tell us a peer has audio, and only once per uid.
    const subscribed = new Set();
    async function subscribeAudio(user) {
      if (!user || !user.hasAudio || subscribed.has(user.uid)) return;
      subscribed.add(user.uid);
      try {
        await client.subscribe(user, 'audio');
        if (user.audioTrack) user.audioTrack.play();
        /* the track itself, so the mouth is driven by the sound rather than by
         * the SDK's two-second level report */
        const track = user.audioTrack && user.audioTrack.getMediaStreamTrack
          ? user.audioTrack.getMediaStreamTrack()
          : null;
        if (track && typeof AudioContext !== 'undefined') {
          if (!meterCtx) meterCtx = new AudioContext();
          if (meterCtx.state === 'suspended') meterCtx.resume().catch(() => {});
          const Meter = window.MediaStream;
        const meter = Meter ? createMeter(new Meter([track]), meterCtx) : null;
          if (meter) meters.set(String(user.uid), { meter });
        }
      } catch {
        subscribed.delete(user.uid);
      }
    }
    function subscribeAll() {
      (client ? client.remoteUsers : []).forEach((u) => subscribeAudio(u));
    }
    client.on('user-published', (user, mediaType) => {
      if (mediaType === 'audio') subscribeAudio(user);
      else subscribeAll();
    });
    client.on('user-joined', (user) => subscribeAudio(user));
    client.on('user-info-updated', () => subscribeAll());
    client.on('user-left', (user) => {
      const key = user ? String(user.uid) : null;
      const had = key && meters.get(key);
      if (had) {
        had.meter.close();
        meters.delete(key);
        live.delete(key);
      }
      onLevels && onLevels({});
    });
    client.on('volume-indicator', (vols) => {
      subscribeAll();
      const out = {};
      (vols || []).forEach((v) => {
        out[String(v.uid)] = v.level;
      });
      onLevels && onLevels(out);
    });
    await client.join(appId, channel, token, uid);
    // whoever was already in the room is listed now, with no event to follow
    subscribeAll();
    try {
      await client.enableAudioVolumeIndicator();
    } catch {
      /* levels are a nicety */
    }
    joined = true;
    onStatus && onStatus('live');
    /* One loop for every meter, writing plain numbers into `live`. A figure
     * reads them in its own frame, so none of this re-renders anything. */
    const tick = () => {
      if (!joined) return;
      for (const [uid, entry] of meters) {
        const v = entry.meter.read();
        const prev = live.get(uid) || 0;
        /* quick to rise, slow to fall: a mouth should not chatter on the
         * peaks of a syllable */
        live.set(uid, v > prev ? v : prev * 0.82 + v * 0.18);
      }
      rafId = requestAnimationFrame(tick);
    };
    let rafId = requestAnimationFrame(tick);
    stopSampler = () => { if (rafId) cancelAnimationFrame(rafId); rafId = 0; };
    return true;
  }

  // the token expires; renew it on the same channel instead of going silent
  async function renew(token) {
    if (!client || !joined || !token) return false;
    try {
      await client.renewToken(token);
      return true;
    } catch {
      return false;
    }
  }

  async function setMic(on) {
    if (!client || !joined) return false;
    const AgoraRTC = await loadSdk();
    if (on) {
      if (!mic) mic = await AgoraRTC.createMicrophoneAudioTrack();
      await client.publish(mic);
    } else if (mic) {
      await client.unpublish(mic);
    }
    return true;
  }

  return { join, renew, setMic, leave, isLive: () => joined };
}
