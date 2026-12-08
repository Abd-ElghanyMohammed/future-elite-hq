/*
 * posts.js — read a post's words out of whatever shape the API sends.
 *
 * The board is drawn on a canvas and in the panel, and the post object has
 * carried its words under different keys over time (text, body, content) and
 * sometimes as an object rather than a string. Everything that prints a post
 * goes through here so the board never shows "[object Object]".
 */

function toText(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return v.map(toText).filter(Boolean).join('\n');
  if (typeof v === 'object') {
    for (const k of ['text', 'body', 'content', 'value', 'message', 'plain', 'markdown', 'caption', 'title']) {
      if (typeof v[k] === 'string' && v[k].trim()) return v[k];
    }
    if (Array.isArray(v.blocks)) return toText(v.blocks);
    if (Array.isArray(v.children)) return toText(v.children);
    if (v.document) return toText(v.document);
    return '';
  }
  return String(v);
}

export function postText(post) {
  if (post == null) return '';
  if (typeof post === 'string') return post;
  return toText(post.text ?? post.body ?? post.content ?? post.message ?? post.caption ?? '');
}

export function postAuthorName(post) {
  if (!post) return '';
  const a = post.author_name ?? post.authorName ?? post.author ?? post.member ?? post.by;
  if (typeof a === 'string') return a;
  if (a && typeof a === 'object') return a.display_name || a.displayName || a.name || a.username || '';
  return '';
}

export function postAuthorId(post) {
  const a = post && (post.author || post.member);
  if (a && typeof a === 'object') return a.id || '';
  return (post && (post.author_id || post.member_id)) || '';
}

/* the first line, for the pinned note on the wall */
export function postTitle(post) {
  return (postText(post).split('\n')[0] || '').trim();
}
