/*
 * useVoice.js — the audio side of a meeting.
 *
 * Joining the room's audio, renewing the token before it runs out, leaving
 * again, and muting or opening the member's own microphone. Who is allowed to
 * speak is not here: that is written into the room's messages and belongs with
 * them. This is only the microphone in the browser.
 *
 * No audio is a soft failure. If the token does not come back or the browser
 * refuses the microphone, the meeting still happens and the page says so.
 */
import { useCallback, useRef, useState } from 'react';
import { createVoice } from '../lib/voice.js';

export function useVoice({ store, setUsage }) {
  const [voice, setVoice] = useState({ status: 'idle', error: '', levels: {} });
  const voiceRef = useRef(null);
  const renewRef = useRef(null);
  // which join attempt owns the voice state: an older attempt that finishes
  // late must not overwrite a newer one
  const voiceAttemptRef = useRef(0);

  const stopVoice = useCallback(async () => {
    voiceAttemptRef.current += 1;
    if (renewRef.current) {
      clearTimeout(renewRef.current);
      renewRef.current = null;
    }
    const v = voiceRef.current;
    voiceRef.current = null;
    if (v) await v.leave();
    setVoice({ status: 'idle', error: '', levels: {} });
  }, []);

  const scheduleRenew = useCallback(
    (info, serverId) => {
      if (renewRef.current) clearTimeout(renewRef.current);
      const at = Date.parse(info.expires_at || '');
      if (!at) return;
      // five minutes before the token runs out, on the same uid
      const wait = Math.max(30000, at - Date.now() - 5 * 60000);
      renewRef.current = setTimeout(async () => {
        try {
          const next = await store.startMeeting({ meeting_id: serverId });
          if (next && next.usage) setUsage(next.usage);
          if (voiceRef.current && next && next.token) {
            await voiceRef.current.renew(next.token);
            scheduleRenew(next, serverId);
          }
        } catch {
          setVoice((v) => ({ ...v, error: 'The audio token could not be renewed.' }));
        }
      }, wait);
    },
    [store, setUsage],
  );

  const joinVoice = useCallback(
    async (serverId) => {
      const attempt = (voiceAttemptRef.current += 1);
      setVoice({ status: 'connecting', error: '', levels: {} });
      try {
        const info = await store.startMeeting({ meeting_id: serverId });
        if (!info || !info.token) throw new Error('No audio token came back.');
        if (info.usage) setUsage(info.usage);
        if (voiceAttemptRef.current !== attempt) return;
        const v =
          voiceRef.current ||
          createVoice({
            onLevels: (levels) => setVoice((s) => ({ ...s, levels })),
          });
        voiceRef.current = v;
        await v.join({ appId: info.app_id, channel: info.channel, token: info.token, uid: info.uid });
        if (voiceAttemptRef.current !== attempt) return;
        setVoice({ status: 'live', error: '', levels: {}, info });
        scheduleRenew(info, serverId);
      } catch (e) {
        // no audio is a soft failure: the meeting still happens
        if (voiceAttemptRef.current !== attempt) return;
        setVoice({ status: 'indicators', error: (e && e.message) || 'No audio for this meeting.', levels: {} });
      }
    },
    [store, scheduleRenew, setUsage],
  );

  /* the member's own microphone, if the audio is actually live */
  const setMic = useCallback(async (open) => {
    if (!voiceRef.current || !voiceRef.current.isLive()) return;
    try {
      await voiceRef.current.setMic(open);
    } catch {
      setVoice((s) => ({ ...s, status: 'indicators', error: 'The microphone was blocked.' }));
    }
  }, []);

  const isLive = useCallback(() => !!(voiceRef.current && voiceRef.current.isLive()), []);

  return { voice, setVoice, joinVoice, stopVoice, scheduleRenew, setMic, isLive };
}

export default useVoice;
