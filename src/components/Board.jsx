/*
 * Board.jsx — the team board.
 *
 * Posts come from the store, never from fetch directly. Failures are shown,
 * never swallowed: a post that does not go through says so and gives the draft
 * back.
 */
import { useEffect, useRef, useState } from 'react';
import { postText, postAuthorName } from '../lib/posts.js';
import { TONES, TONE, toneOf, canonicalTone } from '../lib/notes.js';

function timeAgo(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const mins = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (mins < 1) return 'now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function initials(name) {
  return String(name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

function Avatar({ member, size = 34 }) {
  return (
    <div
      className="avatar"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      title={member ? member.display_name : ''}
    >
      {initials(member && member.display_name)}
    </div>
  );
}

export default function Board({ store, me, emojis, maxLength = 2000, onClose, onUnreadChange }) {
  const [posts, setPosts] = useState([]);
  const [draft, setDraft] = useState('');
  const [tone, setTone] = useState('green');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // the panel is live too: a post or a delete from someone else shows up while
  // he is looking at it, and the poll never touches his half-written draft
  useEffect(() => {
    let alive = true;
    let timer;
    const pull = async () => {
      if (busyRef.current) { if (alive) timer = setTimeout(pull, 6000); return; }
      try {
        const list = await store.listPosts();
        if (!alive) return;
        setPosts(list);
        setError('');
        store
          .boardSummary()
          .then((x) => onUnreadChange && onUnreadChange(x.unseen))
          .catch(() => {});
      } catch {
        /* the banner already says the host is down */
      }
      if (alive) timer = setTimeout(pull, 6000);
    };
    pull();
    return () => { alive = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const list = await store.listPosts();
        if (!alive) return;
        setPosts(list);
        setError('');
        store
          .markSeen()
          .then(() => onUnreadChange && onUnreadChange(0))
          .catch(() => {});
      } catch (e) {
        if (alive) setError(e.message || 'Could not load the board.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [store, onUnreadChange]);

  const submit = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setBusy(true);
    busyRef.current = true;
    setError('');
    try {
      const post = await store.addPost({ text, color: canonicalTone(tone) });
      setPosts((p) => [{ ...post, color: post.color || canonicalTone(tone) }, ...p]);
      setDraft('');
      setTone('green');
    } catch (e) {
      setError(e.message || 'Could not post.');
    } finally {
      setBusy(false);
      busyRef.current = false;
    }
  };

  const remove = async (post) => {
    setError('');
    try {
      await store.deletePost(post.id);
      setPosts((list) => list.filter((p) => p.id !== post.id));
    } catch (e) {
      setError(e.message || 'Could not delete that post.');
    }
  };

  const react = async (post, emoji) => {
    const mine = (post.reactions || []).some((r) => r.emoji === emoji && r.mine);
    setPosts((list) =>
      list.map((p) => {
        if (p.id !== post.id) return p;
        const rest = (p.reactions || []).filter((r) => r.emoji !== emoji);
        const existing = (p.reactions || []).find((r) => r.emoji === emoji);
        if (mine) {
          const next = existing ? { ...existing, count: existing.count - 1, mine: false } : null;
          return { ...p, reactions: next && next.count > 0 ? [...rest, next] : rest };
        }
        return { ...p, reactions: [...rest, { emoji, count: (existing ? existing.count : 0) + 1, mine: true }] };
      }),
    );
    try {
      const res = await store.toggleReaction(post.id, emoji, mine);
      if (!res) return;
      setPosts((list) =>
        list.map((p) => {
          if (p.id !== post.id) return p;
          const rest = (p.reactions || []).filter((r) => r.emoji !== emoji);
          return { ...p, reactions: res.count > 0 ? [...rest, { emoji, count: res.count, mine: res.mine }] : rest };
        }),
      );
    } catch (e) {
      setError(e.message || 'Could not react.');
      try {
        setPosts(await store.listPosts());
      } catch {
        /* keep what we have */
      }
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal board-modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>TEAM BOARD</h2>
          <span className="muted">{posts.length} {posts.length === 1 ? 'post' : 'posts'}</span>
          <button className="icon-btn" onClick={onClose} aria-label="Close the board">
            ×
          </button>
        </header>

        <div className="composer">
          <Avatar member={me} />
          <div className="composer-main">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
              }}
              placeholder={me ? `Post to the team, ${me.display_name.split(' ')[0]}...` : 'Post to the team...'}
              rows={2}
              maxLength={maxLength}
            />
            <div className="tone-row" role="group" aria-label="What kind of note is this">
              {/* a member writes ordinary notes; yellow and red tell the whole
                  team that something matters, so only the leader creates them */}
              {(me && me.is_admin ? TONES : ['green']).map((k) => (
                <button
                  key={k}
                  type="button"
                  className={`tone-btn tone-${k}${tone === k ? ' is-on' : ''}`}
                  aria-pressed={tone === k}
                  title={TONE[k].hint}
                  onClick={() => setTone(k)}
                >
                  <span className="tone-dot" aria-hidden="true" />
                  <span className="tone-name">{TONE[k].label}</span>
                </button>
              ))}
            </div>
            <div className="composer-row">
              <span className="muted small">
                {draft.length}/{maxLength}
              </span>
              <button className="primary" onClick={submit} disabled={!draft.trim() || busy}>
                {busy ? 'Posting...' : 'Post'}
              </button>
            </div>
          </div>
        </div>

        {error && <div className="error-bar">{error}</div>}

        <div className="post-list">
          {loading && <div className="muted">Loading the board...</div>}
          {!loading && posts.length === 0 && (
            <div className="muted">
              No posts yet. This is where the team writes updates, wins and questions. The first one is yours.
            </div>
          )}
          {posts.map((post) => (
            <article className={`post post-${toneOf(post).key}`} key={post.id}>
              <span className={`post-tone tone-${toneOf(post).key}`}>{toneOf(post).label}</span>
              <div className="post-head">
                <Avatar member={post.author} size={30} />
                <strong>{postAuthorName(post) || 'Someone'}</strong>
                <span className="muted small">{timeAgo(post.created_at)}</span>
                {me && post.author && (post.author.id === me.id || me.is_admin) && (
                  <button className="link-btn" onClick={() => remove(post)}>
                    Delete
                  </button>
                )}
              </div>
              <p className="post-text">{postText(post)}</p>
              <div className="reactions">
                {(emojis || []).map((emoji) => {
                  const r = (post.reactions || []).find((x) => x.emoji === emoji);
                  return (
                    <button
                      key={emoji}
                      className={`reaction${r && r.mine ? ' mine' : ''}`}
                      onClick={() => react(post, emoji)}
                      aria-label={`React ${emoji}`}
                    >
                      <span>{emoji}</span>
                      {r && r.count > 0 ? <span className="count">{r.count}</span> : null}
                    </button>
                  );
                })}
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
