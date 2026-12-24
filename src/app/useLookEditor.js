/*
 * useLookEditor.js — changing your look.
 *
 * Opening the editor with the look you have now, saving it to the server, and
 * the three states around that: busy, failed, and skipped. The save closes the
 * editor first and finishes behind it, so the camera comes back at once; if it
 * fails, the look you were editing is put back and the panel says why.
 */
import { useCallback, useState } from 'react';
import { lookOf, toAvatar } from '../office/look.js';
import { play } from '../lib/sound.js';

export function useLookEditor({ me, store, refreshMe }) {
  const [editLook, setEditLook] = useState(null);
  const [lookBusy, setLookBusy] = useState(false);
  const [lookError, setLookError] = useState('');
  const [lookSkipped, setLookSkipped] = useState(false);

  const startLookEdit = useCallback(() => {
    if (!me) return;
    play.open();
    setLookError('');
    setEditLook(lookOf(me));
  }, [me]);

  const saveLook = async (look) => {
    const avatar = toAvatar(look);
    setLookBusy(true);
    setLookError('');
    // close the panel and give the camera back at once; the save finishes behind it
    setEditLook(null);
    try {
      await store.saveAvatar(avatar);
      refreshMe().catch(() => {});
    } catch (e) {
      setEditLook(look);
      setLookError(e.message || 'That did not save. Try again.');
    } finally {
      setLookBusy(false);
    }
  };

  return { editLook, setEditLook, lookBusy, lookError, lookSkipped, setLookSkipped, startLookEdit, saveLook };
}

export default useLookEditor;
