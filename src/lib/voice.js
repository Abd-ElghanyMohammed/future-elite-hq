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

export function createVoice({ onLevels, onStatus } = {}) {
  let client = null;
  let mic = null;
  let joined = false;

  async function leave() {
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
    client.on('user-left', () => {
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
