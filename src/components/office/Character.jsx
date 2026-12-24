/*
 * Character.jsx — a member in the office: the body, the name over it, the mic
 * badge, and how the tags spread so two people standing together do not write
 * over each other.
 *
 * It is driven entirely by props - where the walk loop says it is, how it is
 * sitting, whether it is talking - and decides nothing itself.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import Figure from '../Figure.jsx';
import { blocked, step as collideStep } from '../../office/collide.js';
import { lookOf } from '../../office/look.js';
import { shortArc, routeFor, TAG_EDGE } from '../../office/walk.js';
import { TRACE } from '../../office/trace.js';
import { play } from '../../lib/sound.js';

export function Character({
  member,
  seat,
  showTag,
  tagScale,
  lift = 0,
  shortTag = false,
  overrideLook,
  onClick,
  offset,
  place,
  faceCamera = false,
  dim = false,
  mic = null,
  level = null,
  posRef = null,
  eyeRef = null,
  lookAt = null,
  hide = false,
  netPos = null,
  netKnown = false,
  netFallback = false,
  netOffline = false,
  seated = true,
  snapNonce = 0,
  onSelfPos = null,
  isSelf = false,
}) {
  const look = useMemo(() => overrideLook || lookOf(member), [member, overrideLook]);
  const ref = useRef();
  const rootRef = useRef();
  const phase = useMemo(() => Math.random() * Math.PI * 2, []);
  const home = useRef({ x: seat.x + (offset ? offset[0] : 0), z: seat.z + 1.15 + (offset ? offset[1] : 0) });
  const walk = useRef({ x: home.current.x, z: home.current.z, yaw: 0, moving: 0, cycle: 0, lastSide: 0, attend: 0 });
  // the spot of whoever is talking right now; kept in a ref so a new object
  // every render does not restart the walk loop
  const lookRef = useRef(null);
  lookRef.current = lookAt;
  const camera = useThree((s) => s.camera);
  const tagRef = useRef();
  const tagElRef = useRef(null);
  const netRef = useRef(null);
  netRef.current = netPos;
  // a member who has been called into a meeting room walks there on their own
  // feet: the room's reported position must not hold them at their desk
  const placeRef = useRef(null);
  placeRef.current = place || null;
  // the tick loop is created once, so anything it reads has to come through a
  // ref: a prop captured at mount would never change again
  const knownRef = useRef(false);
  knownRef.current = netKnown;
  const fallbackRef = useRef(false);
  fallbackRef.current = netFallback;
  const offlineRef = useRef(false);
  offlineRef.current = netOffline;
  const seatedRef = useRef(true);
  seatedRef.current = seated;
  const snapRef = useRef(0);
  snapRef.current = snapNonce;
  const selfSent = useRef(null);

  // the figure and its label live in this group, and the tick moves it: the
  // starting spot is set once here, never re-applied by a render, so a
  // re-render cannot snap the body and its name apart
  useEffect(() => {
    if (rootRef.current) rootRef.current.position.set(home.current.x, 0, home.current.z);
  }, []);

  useEffect(() => {
    let raf;
    let snapped = snapRef.current;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      const t = (now - 0) / 1000;
      const st = walk.current;
      // Nothing non-finite may reach a transform. A mesh whose matrix picks up
      // a NaN or an infinity is not skipped by the renderer: it is drawn as a
      // spike running off the screen, which is exactly what a broken frame
      // looks like. One bad value from anywhere upstream would also stick for
      // ever, so each field is repaired here before it is used.
      if (!Number.isFinite(st.x) || !Number.isFinite(st.z)) {
        st.x = home.current.x;
        st.z = home.current.z;
        st.route = null;
        st.destKey = '';
      }
      if (!Number.isFinite(st.yaw)) st.yaw = 0;
      if (!Number.isFinite(st.cycle)) st.cycle = 0;
      if (!Number.isFinite(st.moving)) st.moving = 0;
      if (!Number.isFinite(st.sit)) st.sit = 0;
      if (!Number.isFinite(st.talk)) st.talk = 0;
      if (!Number.isFinite(st.attend)) st.attend = 0;
      // where this member is standing right now, for the look editor: it has to
      // frame them where they are, not where their desk is
      if (posRef) posRef.current[member.id] = { x: st.x, z: st.z };
      // another member's real position, as the room last reported it: glide to
      // it rather than teleport, and never let a stale one erase them
      let net = !isSelf && !placeRef.current ? netRef.current : null;
      // A spot the room reports near the member's own chair is them at their
      // desk, and the figure goes onto the chair itself: the room's coordinates
      // are rounded, and two members on different screen widths get different
      // desk coordinates, so the reported spot is never exactly the chair here.
      // Only a position that has stopped changing counts, so a member walking
      // past their own desk is not pulled back onto it.
      if (net && Number.isFinite(net.x) && Number.isFinite(net.z)) {
        const key = `${net.x}:${net.z}`;
        if (key !== st.netKey) {
          st.netKey = key;
          st.netAt = performance.now();
        }
        const held = performance.now() - (st.netAt || 0);
        const off = Math.hypot(net.x - home.current.x, net.z - home.current.z);
        if (off < 0.9 || (held > 900 && off < 2.2)) {
          net = { x: home.current.x, z: home.current.z, yaw: net.yaw };
        }
      }
      // one place decides whether this figure is on screen: a member whose
      // row has not arrived yet is not drawn at a desk first, and anyone
      // standing in the first-person lens is culled
      const applyVisible = () => {
        if (!ref.current) return;
        const eye = eyeRef && eyeRef.current;
        const near = eye ? Math.hypot(st.x - eye.x, st.z - eye.z) : 99;
        // anyone inside a metre of the lens is culled: a hip or a shoulder
        // filling the screen is the one thing that must never happen
        if (hide || near <= 1.9) { ref.current.visible = false; return; }
        // a remote member is on the floor only while the room reports them;
        // the desk fallback is for a room we cannot read at all
        // three states: live where the room says, not drawn at all while we
        // wait for that first read, and dimmed at their own desk when they are
        // away, so nobody stands frozen where they left
        ref.current.visible = isSelf ? true : !!(knownRef.current || (offlineRef.current && seatedRef.current) || fallbackRef.current);
        // the name tag belongs to the figure: a desk with nobody standing at it
        // must not keep a floating label with their name on it
        if (tagRef.current) tagRef.current.visible = ref.current.visible;
        // the name tag is a DOM overlay, so hiding its group does nothing to
        // it: it has to be hidden on the element itself
        if (tagElRef.current) tagElRef.current.style.visibility = ref.current.visible ? 'visible' : 'hidden';
      };
      if (net && Number.isFinite(net.x) && Number.isFinite(net.z)) {
        st.hadNet = true;
        // A member driven by the room never also runs the local walk: the two
        // fighting for the same character is what shakes a figure on screen.
        // The correction is time-based and stops dead on the target, so it can
        // never overshoot and swing back.
        // first frame back from a hidden tab: land on the target instead of
        // replaying the movement that happened while nothing was animating
        if (snapRef.current !== snapped) {
          snapped = snapRef.current;
          st.x = net.x;
          st.z = net.z;
        }
        const d = Math.hypot(net.x - st.x, net.z - st.z);
        // A centimetre of movement is rounding, not a step. Without this the
        // jitter in a sitting member's reported position kept their figure
        // walking on the spot for ever.
        const STEP_MIN = 0.045;
        let moved = 0;
        if (d > STEP_MIN) {
          // Glide on the frame clock with a fixed time constant, not at a fixed
          // walking speed: two members whose targets land in the same frame
          // reach them at the same moment, instead of the one further away
          // arriving seconds after the other. A long stall closes the gap in a
          // single frame rather than replaying the movement.
          const k = 1 - Math.exp(-dt / 0.11);
          const nx = st.x + (net.x - st.x) * k;
          const nz = st.z + (net.z - st.z) * k;
          moved = Math.hypot(nx - st.x, nz - st.z);
          st.x = nx;
          st.z = nz;
          st.cycle += moved * 11;
        } else {
          st.x = net.x;
          st.z = net.z;
        }
        // The walk is decided by how far the body actually travelled this
        // frame, never by how far it still has to go: a figure that is not
        // moving has to stop walking, whatever the target says.
        const rate = dt > 0.001 ? moved / dt : 0;
        const wantMove = Math.min(1, rate / 2.2);
        st.moving += (wantMove - st.moving) * Math.min(1, dt * 14);
        if (st.moving < 0.02) st.moving = 0;
        if (Number.isFinite(net.yaw)) {
          let dy = net.yaw - st.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          const turn = Math.min(Math.abs(dy), 6 * dt);
          st.yaw += Math.sign(dy) * turn;
        }
        if (posRef) posRef.current[member.id] = { x: st.x, z: st.z };
        if (rootRef.current) {
          rootRef.current.position.x = st.x;
          rootRef.current.position.z = st.z;
          rootRef.current.rotation.y = st.yaw;
        }
        if (tagRef.current) tagRef.current.position.y = -0.5 * st.sit;
        applyVisible();
        if (TRACE) window.__posLog.push({ id: member.id, t: Math.round(performance.now()), x: +st.x.toFixed(3), z: +st.z.toFixed(3), vis: !!ref.current && ref.current.visible, net: 1, mv: +st.moving.toFixed(3), sit: +st.sit.toFixed(2) });
        raf = requestAnimationFrame(tick);
        return;
      }
      // A member the room has stopped reporting must not walk home on screen:
      // everyone else would watch someone who is not there cross the room. Put
      // them on their desk in a single frame and let them stand there.
      if (!isSelf && st.hadNet && !place) {
        st.x = home.current.x;
        st.z = home.current.z;
        st.route = null;
        st.destKey = '';
        st.moving = 0;
      }
      st.hadNet = false;
      const tx = place ? place.x : home.current.x;
      const tz = place ? place.z : home.current.z;
      if (isSelf && typeof window !== 'undefined') {
        window.__fe = window.__fe || {};
        window.__fe.loop = (window.__fe.loop || 0) + 1;
        window.__fe.loopTarget = { x: tx, z: tz };
        window.__fe.loopAt = { x: st.x, z: st.z };
        window.__fe.loopLegs = st.route ? st.route.length : 0;
      }
      // plan the walk once per destination, around the tables and in through
      // the door of a meeting room
      const key = `${tx}:${tz}`;
      if (st.destKey !== key) {
        st.destKey = key;
        st.route = routeFor({ x: st.x, z: st.z }, { x: tx, z: tz });
        st.leg = 0;
      }
      // pace from the trip length, held for the whole walk so a figure never
      // changes speed halfway; the run blend follows the pace, and the stride
      // frequency follows the ground speed, so the legs are never out of step

      let goal = st.route && st.route[st.leg] ? st.route[st.leg] : { x: tx, z: tz };
      const toGoal = Math.hypot(goal.x - st.x, goal.z - st.z);
      if (st.route && st.leg < st.route.length - 1 && toGoal < 0.25) {
        st.leg += 1;
        goal = st.route[st.leg];
      }
      const dx = goal.x - st.x;
      const dz = goal.z - st.z;
      const dist = Math.hypot(dx, dz);
      // a walk that stops making progress - a route pinned behind furniture, a
      // destination that cannot be reached - must not leave the figure walking
      // on the spot for ever: after most of a second with no ground covered it
      // is put on its destination and the route is dropped
      if (st.moving > 0.05 && Math.hypot(st.x - (st.watchX || 0), st.z - (st.watchZ || 0)) > 0.02) {
        st.watchX = st.x;
        st.watchZ = st.z;
        st.watchAt = performance.now();
      }
      if (st.moving > 0.05 && st.watchAt && performance.now() - st.watchAt > 1400) {
        // stuck: drop the route and let it be planned again from where the body
        // actually is. Only a destination on open floor is snapped to, so a
        // figure is never put inside a desk or a wall.
        st.route = null;
        st.leg = 0;
        st.destKey = '';
        st.watchAt = 0;
        if (!blocked(tx, tz)) {
          st.x = tx;
          st.z = tz;
        }
      }
      // a walking pace rather than a slide: ~3 units a second
      if (dist > 0.05) {
        const stepLen = Math.min(dist, 3.1 * dt);
        // a step is tested before it is taken: the body slides along a desk or
        // a wall instead of walking into it, and never leaves the floor
        const taken = collideStep(st.x, st.z, st.x + (dx / dist) * stepLen, st.z + (dz / dist) * stepLen);
        st.x = taken.x;
        st.z = taken.z;
        st.moving = Math.min(1, st.moving + dt * 6);
        st.cycle += dt * 9.5;
        const side = Math.sin(st.cycle) >= 0 ? 1 : -1;
        if (side !== st.lastSide) { if (st.lastSide !== 0) play.step(); st.lastSide = side; }
        if (!faceCamera) st.yaw = Math.atan2(dx, dz);
      } else {
        // stand exactly on the spot: a figure left a few centimetres short keeps
        // "walking" for ever, and a figure that never stops never sits down
        st.x = goal.x;
        st.z = goal.z;
        st.moving = Math.max(0, st.moving - dt * 6);
      }
      // a meeting chair: sit down and face the table once you are close
      // their own desk with nothing else on: sit on the chair and face the desk,
      // so the room never paints anyone standing in front of their seat
      // seated means hips on the chair, so a person has to be settled at their
      // own seat rather than merely standing next to it: the walk is over, and
      // they are on the seat point (their chair) or their home spot
      // standing on the spot is the test, not the walk's own easing: a figure
      // that has arrived is on the chair whether or not the walk has settled
      const onSpot = (p, r) => !!p && Math.hypot(st.x - p.x, st.z - p.z) < r;
      const atHome = !faceCamera && onSpot(home.current, 0.45);
      const atSeat = !faceCamera && place && place.sit && onSpot(place, 0.6);
      const atDesk = atHome && !place;
      const seated = atSeat || atHome;
      const sitWant = seated ? 1 : 0;
      st.sit = (st.sit || 0) + (sitWant - (st.sit || 0)) * Math.min(1, dt * 5);
      if (atDesk) {
        const turn = ((Math.PI - st.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        st.yaw += turn * Math.min(1, dt * 6);
      }
      // in a meeting everyone turns to whoever has the floor; the person
      // talking keeps facing the table
      const spot = lookRef.current;
      const attendWant = spot && seated && st.moving < 0.06 && mic !== 'open' ? 1 : 0;
      st.attend = (st.attend || 0) + (attendWant - (st.attend || 0)) * Math.min(1, dt * 4);
      let wantYaw = seated && place && place.yaw !== undefined ? place.yaw : null;
      if (spot && st.attend > 0.02) {
        const toSpeaker = Math.atan2(spot.x - st.x, spot.z - st.z);
        wantYaw = wantYaw === null ? toSpeaker : wantYaw + shortArc(toSpeaker - wantYaw) * st.attend;
      }
      if (wantYaw !== null) {
        st.yaw += shortArc(wantYaw - st.yaw) * Math.min(1, dt * 6);
      }
      if (faceCamera) {
        const want = Math.atan2(camera.position.x - st.x, camera.position.z - st.z);
        let d = want - st.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        st.yaw += d * Math.min(1, dt * 9);
      }
      if (rootRef.current) {
        rootRef.current.position.x = st.x;
        rootRef.current.position.z = st.z;
        rootRef.current.rotation.y = st.yaw;
      }
      if (isSelf && onSelfPos) {
        const nowMs = performance.now();
        if (!selfSent.current) selfSent.current = { t: 0, x: 0, z: 0, yaw: 0, moving: 0 };
        const S = selfSent.current;
        const moved = Math.hypot(st.x - S.x, st.z - S.z) > 0.06 || Math.abs(st.yaw - S.yaw) > 0.12;
        const wasMoving = S.moving > 0.05;
        const moving = st.moving > 0.05;
        // the first tick always reports: a member who opens the app and does
        // not move is still somewhere, and everyone else has to find him there
        if (S.t === 0 || (moved && nowMs - S.t > 450) || (wasMoving && !moving)) {
          selfSent.current = { t: nowMs, x: st.x, z: st.z, yaw: st.yaw, moving: st.moving };
          onSelfPos({ x: +st.x.toFixed(2), z: +st.z.toFixed(2), yaw: +st.yaw.toFixed(3) });
        }
      }
      // a seated person is half a metre lower, so their tag comes down with them
      if (tagRef.current) tagRef.current.position.y = -0.5 * st.sit;
      // an open microphone shows as a moving mouth and bars over the head
      // with live audio the mouth follows the real volume; without it the
      // mouth is an indicator, and the panel says so
      const talkWant = mic !== 'open'
        ? 0
        : level !== null
          ? Math.min(1, level / 45)
          : Math.max(0, Math.sin(t * 6.4 + phase)) * (0.55 + 0.45 * Math.sin(t * 1.7 + phase));
      st.talk = (st.talk || 0) + (talkWant - (st.talk || 0)) * Math.min(1, dt * 10);
      // anyone standing inside the first-person lens is culled: a hood or a
      // shoulder across the camera is the one thing that must never happen
      applyVisible();
      if (ref.current) {
        // breathing at rest, a brisker step while walking
        const bob = st.moving > 0.05 ? Math.abs(Math.sin(st.cycle)) * 0.07 * st.moving : Math.abs(Math.sin(t * 1.6 + phase)) * 0.012;
        ref.current.position.y = bob;
        ref.current.rotation.z = Math.sin(t * 1.1 + phase) * 0.012 * (1 - st.moving);
        ref.current.rotation.x = st.moving * 0.045;
      }
      if (TRACE) window.__posLog.push({ id: member.id, t: Math.round(performance.now()), x: +st.x.toFixed(3), z: +st.z.toFixed(3), vis: !!ref.current && ref.current.visible, net: 0, });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, place && place.x, place && place.z, faceCamera, camera, mic, level]);

  // in first person the member's own body must not be in the shot at all
  if (hide) return null;

  return (
    <group
      ref={rootRef}
      onClick={onClick ? (e) => { e.stopPropagation(); onClick(); } : undefined}
      onPointerOver={onClick ? () => { document.body.style.cursor = 'pointer'; } : undefined}
      onPointerOut={onClick ? () => { document.body.style.cursor = ''; } : undefined}
    >
      <group ref={ref} visible={!hide}>
        <Figure look={look} anim={walk} dim={dim} explain={!!(place && place.explain)} />
      </group>
      <group ref={tagRef}>
        {/* the tag rides with the figure: a desk with nobody standing at it
            must not keep a floating label with their name on it */}
        {/* a figure on the floor always carries its name: the label used to wait
            for the room's position read, so a member who was online but not yet
            reported stood there nameless */}
        {showTag && <NameTag member={member} scale={tagScale} lift={lift} short={shortTag} innerRef={tagElRef} />}
        {mic === 'open' && (isSelf || netKnown || netOffline || netFallback) && <MicBadge state={mic} level={level} />}
      </group>
    </group>
  );
}

export function spreadTags() {
  if (typeof document === 'undefined') return;
  const els = Array.from(document.querySelectorAll('.name-tag'));
  if (!els.length) return;
  const vw = window.innerWidth || 0;
  if (!vw) return;
  els.forEach((el) => { el.style.translate = ''; });
  const boxes = els.map((el) => ({ el, r: el.getBoundingClientRect() }));
  boxes.sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
  const placed = [];
  boxes.forEach(({ el, r }) => {
    let dx = 0;
    if (r.left < TAG_EDGE) dx = TAG_EDGE - r.left;
    else if (r.right > vw - TAG_EDGE) dx = vw - TAG_EDGE - r.right;
    let dy = 0;
    // lift clear of every pill already placed, not just the first one it
    // touches: on a phone all sixteen sit inside a few hundred pixels and the
    // old single-hit pass left rows of four stacked on each other
    for (let guard = 0; guard < els.length + 6; guard += 1) {
      // a two-pixel margin: pills that merely touch still read as one run of
      // text, so they are separated the same way as pills that overlap
      const box = { l: r.left + dx - 3, r: r.right + dx + 3, t: r.top + dy - 3, b: r.bottom + dy + 3 };
      let top = null;
      for (const p of placed) {
        if (box.l < p.r && p.l < box.r && box.t < p.b && p.t < box.b && (top === null || p.t < top)) top = p.t;
      }
      if (top === null) break;
      dy -= box.b - top + 4;
    }
    placed.push({ l: r.left + dx, r: r.right + dx, t: r.top + dy, b: r.bottom + dy });
    if (dx || dy) el.style.translate = `${Math.round(dx)}px ${Math.round(dy)}px`;
  });
}

export function NameTag({ member, scale, lift = 0, short = false, innerRef = null }) {
  return (
    <Html position={[0, 2.5 + lift, 0]} center distanceFactor={undefined} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div
        ref={innerRef}
        className="name-tag"
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'center bottom',
          background: 'rgba(255,255,255,0.96)',
          color: '#20242c',
          borderRadius: 999,
          padding: '3px 10px',
          fontSize: 13,
          fontWeight: 600,
          lineHeight: 1.2,
          whiteSpace: 'nowrap',
          boxShadow: '0 1px 4px rgba(0,0,0,0.22)',
          border: '1px solid rgba(0,0,0,0.06)',
          fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif',
        }}
      >
        {short ? String(member.display_name).split(' ')[0] : member.display_name}
      </div>
    </Html>
  );
}

export function MicBadge({ state, level = null }) {
  return (
    <Html position={[0, 3.02, 0]} center zIndexRange={[21, 0]} style={{ pointerEvents: 'none' }}>
      <div className={`mic-badge${state === 'open' ? ' on' : ''}`}>
        {state === 'open' ? (
          <span className={`mic-bars${state === 'open' && level !== null ? ' live' : ''}`}>
            {(() => {
              const live = state === 'open' && level !== null;
              const h = live ? Math.max(0.08, Math.min(1, level / 60)) : 1;
              const hs = [0.6, 1, 0.8, 0.5];
              return hs.map((k, i) => <i key={i} style={live ? { height: 10 * h * k + 2 } : undefined} />);
            })()}
          </span>
        ) : (
          <span className="mic-off" aria-label="muted">
            ✕
          </span>
        )}
      </div>
    </Html>
  );
}
