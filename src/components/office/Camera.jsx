/*
 * Camera.jsx — where the office is seen from.
 *
 * Two pieces: CameraRig, which frames the room and puts the camera where it
 * belongs for a view, a summons or a meeting; and FirstPerson, which puts it
 * behind a member's own eyes and hands it back the way it found it. Both are
 * about the camera and nothing else, which is why they are here rather than in
 * the middle of the office.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { frameBox, cameraOffset, azimuthFor } from '../../office/layout.js';
import { WORLD } from '../../office/World.jsx';
import { BUILDING, WALL_H } from '../../office/plan.js';
import { TRACE } from '../../office/trace.js';

// the office's own measurements, used by the framing above
const MEET_AZ = (86 * Math.PI) / 180;
const MEET_EL = (25 * Math.PI) / 180;

export function FirstPerson({ active, me, posRef, seat, place, spot, seated, controlsRef, from, lookAtPoint, eyeRef }) {
  const set = useThree((s) => s.set);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const ortho = useRef(null);
  const cam = useRef(null);
  const look = useRef({ yaw: 0, pitch: -0.1, drag: false, lx: 0, ly: 0, init: false });

  const parked = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    if (camera && camera.isOrthographicCamera) {
      ortho.current = camera;
      // remember exactly where the office camera was standing, so the way back
      // is the same frame it left: no travelling through the room
      parked.current = {
        pos: camera.position.clone(),
        zoom: camera.zoom,
        target: controlsRef && controlsRef.current ? controlsRef.current.target.clone() : null,
      };
    }
    // a near plane of 18cm: nothing of a body can smear across the lens
    const c = new THREE.PerspectiveCamera(62, (size.width || 1) / (size.height || 1), 0.18, 400);
    cam.current = c;
    look.current.init = false;
    set({ camera: c });
    const el = gl.domElement;
    const down = (e) => {
      look.current.drag = true;
      look.current.lx = e.clientX;
      look.current.ly = e.clientY;
    };
    const up = () => {
      look.current.drag = false;
    };
    const move = (e) => {
      if (!look.current.drag) return;
      look.current.yaw -= (e.clientX - look.current.lx) * 0.005;
      look.current.pitch = Math.max(-0.75, Math.min(0.55, look.current.pitch - (e.clientY - look.current.ly) * 0.004));
      look.current.lx = e.clientX;
      look.current.ly = e.clientY;
    };
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointermove', move);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointermove', move);
      cam.current = null;
      if (eyeRef) eyeRef.current = null;
      const back = parked.current;
      parked.current = null;
      if (ortho.current) {
        if (back) {
          ortho.current.position.copy(back.pos);
          ortho.current.zoom = back.zoom;
          ortho.current.updateProjectionMatrix();
          ortho.current.updateMatrixWorld();
          const c = controlsRef && controlsRef.current;
          if (c && back.target) { c.target.copy(back.target); c.update(); }
        }
        set({ camera: ortho.current });
      }
    };
  }, [active, gl, set, camera, size.width, size.height]);

  useFrame(() => {
    const c = cam.current;
    if (!c) return;
    const here = from || (me && posRef.current[me.id]) || place || seat;
    if (!here) return;
    const L = look.current;
    // sit up at the table edge rather than back in the chair: the person with
    // the floor should read as someone across the table, not a speck
    let ex = here.x;
    let ez = here.z;
    if (spot) {
      const dx = spot.x - here.x;
      const dz = spot.z - here.z;
      const d = Math.hypot(dx, dz) || 1;
      const step = Math.min(0.3, Math.max(0, d - 1.9));
      ex += (dx / d) * step;
      ez += (dz / d) * step;
    }
    // in a meeting chair the eyes sit lower; standing at a desk they are at
    // standing height, which is what makes the view read as first person
    const eyeY = from ? from.y : spot ? 1.42 : 1.58;
    // a chair sits inside the desk furniture: step the eyes clear of it so the
    // view is not a grey panel a hand's width from the lens
    if (!from && seated) {
      const dx = 0 - ex;
      const dz = 0 - ez;
      const dd = Math.hypot(dx, dz) || 1;
      // far enough back that the whole screen is in frame with some desk around
      // it: he is reading tasks on it, not inspecting one pixel
      ex += (dx / dd) * 0.85;
      ez += (dz / dd) * 0.85;
    }
    c.position.set(ex, eyeY, ez);
    // tell the figures where the lens is, so whoever is closer than a shoulder
    // width steps out of the shot instead of filling it with a hood
    if (eyeRef) eyeRef.current = { x: ex, y: eyeY, z: ez };
    if (TRACE) window.__cam = { x: +ex.toFixed(2), y: +eyeY.toFixed(2), z: +ez.toFixed(2), yaw: +look.current.yaw.toFixed(2) };
    if (lookAtPoint) {
      // reading the board: stand where the member is and face the panel
      const wantYaw = Math.atan2(lookAtPoint.x - ex, lookAtPoint.z - ez);
      const flat = Math.hypot(lookAtPoint.x - ex, lookAtPoint.z - ez) || 1;
      const wantPitch = Math.atan2(lookAtPoint.y - eyeY, flat);
      if (!L.init) {
        L.yaw = wantYaw;
        L.pitch = wantPitch;
        L.init = true;
      } else if (!L.drag) {
        let d = wantYaw - L.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        L.yaw += d * 0.12;
        L.pitch += (wantPitch - L.pitch) * 0.12;
      }
    } else if (!L.init) {
      if (seated) {
        // sitting at his own desk: the screen in front of him is the point of
        // sitting down, so the eyes open on the desk rather than on the room
        L.yaw = Math.PI;
        L.pitch = -0.12;
      } else {
        // nobody drags to look around at first: face the middle of the room, not
        // whatever wall happens to be in front of the chair
        L.yaw = Math.atan2(0 - ex, 0 - ez);
        L.pitch = -0.04;
      }
      L.init = true;
    }
    if (spot) {
      const wantYaw = Math.atan2(spot.x - ex, spot.z - ez);
      if (!L.init) {
        L.yaw = wantYaw;
        L.pitch = -0.02;
        L.init = true;
      } else if (!L.drag) {
        // keep the speaker in front of the member without snapping the view
        let d = wantYaw - L.yaw;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        L.yaw += d * 0.05;
        L.pitch += (-0.02 - L.pitch) * 0.05;
      }
    }
    const cp = Math.cos(L.pitch);
    c.lookAt(
      c.position.x + Math.sin(L.yaw) * cp,
      c.position.y + Math.sin(L.pitch),
      c.position.z + Math.cos(L.yaw) * cp,
    );
    const aspect = (size.width || 1) / (size.height || 1);
    if (Math.abs(c.aspect - aspect) > 0.001) {
      c.aspect = aspect;
      c.updateProjectionMatrix();
    }
  });
  return null;
}

export function CameraRig({ view, focus, meet, resetToken, controlsRef, span, crowdedRoom, editFocus, posRef, fitToken }) {
  const { camera, size } = useThree();
  const want = useRef({ target: new THREE.Vector3(0, 1.2, 0), zoom: 30, pos: null });
  const animating = useRef(false);
  const lastKey = useRef('');
  const savedCam = useRef(null);
  const meetSaved = useRef(null);
  // true while the office camera is put aside for the member's own eyes
  const wasAway = useRef(false);

  useEffect(() => {
    if (editFocus) return;
    // the office camera is not the one in use while the member is in their own
    // eyes; leave it exactly as it is for the way back
    if (camera && !camera.isOrthographicCamera) { wasAway.current = true; return; }
    // A meeting is running: move in on its table and hold that shot.
    if (meet) {
      if (!meetSaved.current) {
        meetSaved.current = {
          pos: camera.position.clone(),
          target: controlsRef.current ? controlsRef.current.target.clone() : new THREE.Vector3(),
          zoom: camera.zoom,
        };
      }
      // The shot is the whole table, the board at its head and the leader
      // standing in front of it, seen from just outside the room. The roster
      // panel covers the right of the window, so the fit uses the width left
      // of it and the target is nudged that way; otherwise the near end of the
      // table lands under the panel.
      const PANEL = 380;
      const box = {
        x0: meet.x - 6.9, x1: meet.x + 5.7,
        y0: 0.5, y1: 3.2,
        z0: meet.z - 3.4, z1: meet.z + 4.2,
      };
      const fit = frameBox(Math.max(320, size.width - PANEL), size.height, box, 0.4, MEET_AZ, MEET_EL);
      const nudge = PANEL / 2 / fit.zoom;
      want.current.target.set(
        (box.x0 + box.x1) / 2 + Math.cos(MEET_AZ) * nudge,
        (box.y0 + box.y1) / 2,
        (box.z0 + box.z1) / 2 - Math.sin(MEET_AZ) * nudge,
      );
      const o = cameraOffset(70, MEET_AZ, MEET_EL);
      want.current.zoom = fit.zoom;
      want.current.pos = new THREE.Vector3(
        want.current.target.x + o[0],
        want.current.target.y + o[1],
        want.current.target.z + o[2],
      );
      const c1 = controlsRef.current;
      if (wasAway.current && c1) {
        // back from first person: the office camera sat out the whole visit, so
        // put it straight on the shot rather than flying in from where it was
        c1.target.copy(want.current.target);
        camera.position.copy(want.current.pos);
        camera.zoom = want.current.zoom;
        camera.updateProjectionMatrix();
        c1.update();
        animating.current = false;
      } else {
        // fly in over the walls: a straight line from the wide view to the
        // table goes through the building, so the flight lifts over it
        want.current.path = {
          from: camera.position.clone(),
          to: want.current.pos.clone(),
          t0: (typeof performance !== 'undefined' ? performance.now() : Date.now()),
          dur: 1500,
        };
        animating.current = true;
      }
      wasAway.current = false;
      return;
    }
    // the meeting is over: hand the room back the way the member left it
    if (meetSaved.current) {
      const s = meetSaved.current;
      meetSaved.current = null;
      want.current.pos = s.pos.clone();
      want.current.target.copy(s.target);
      want.current.zoom = s.zoom;
      animating.current = true;
      return;
    }
    let box;
    const phone = size.width < 520;
    // a phone frames the room itself in both views: the whole campus shrunk to
    // fit a narrow screen leaves the top of the screen as empty sky
    if (view === 'world') {
      box = { x0: WORLD.x0, x1: WORLD.x1, z0: WORLD.z0, z1: WORLD.z1, y0: 0, y1: 4 };
      if (phone) {
        // The campus captions are painted across the floor and run well past
        // the plates: the longest one is about 56 world units wide, far wider
        // than the court it names. The frame is widened past the paint, not to
        // the slab, so a caption always ends with margin inside the frame.
        const m = 3;
        box = { x0: box.x0 - m, x1: box.x1 + m, z0: box.z0 - m, z1: box.z1 + m, y0: 0, y1: 4 };
      }
    } else if (phone) {
      // A phone frames the occupied desks, not the empty room around them, and
      // it has to hold everyone standing in the room as well: a figure framed
      // out of the picture is a member the team cannot see. The margin carries
      // the name tag, which is wider than the body.
      let x0 = -(span.w / 2 + 2.6);
      let x1 = span.w / 2 + 2.6;
      let z0 = -(span.d / 2 + 3.2);
      let z1 = span.d / 2 + 3.2;
      const here = (posRef && posRef.current) || {};
      Object.keys(here).forEach((id) => {
        const p = here[id];
        if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
        x0 = Math.min(x0, p.x - 2.2);
        x1 = Math.max(x1, p.x + 2.2);
        z0 = Math.min(z0, p.z - 2.2);
        z1 = Math.max(z1, p.z + 2.2);
      });
      box = { x0, x1, z0, z1, y0: 0, y1: 3 };
    } else {
      // the office plus its neighbours: enough of the map to show it is a place
      box = crowdedRoom
        ? { x0: BUILDING.x0 - 2, x1: BUILDING.x1 + 2, z0: BUILDING.z0 - 2, z1: BUILDING.z1 + 2, y0: 0, y1: 4 }
        : { x0: BUILDING.x0 - 5, x1: BUILDING.x1 + 5, z0: BUILDING.z0 - 4, z1: BUILDING.z1 + 8, y0: 0, y1: WALL_H };
    }
    if (phone && view !== 'world') {
      // The box is given the depth a phone screen needs to fill its height:
      // framed on width alone, the extra vertical space is a band of sky above
      // the room and a cut label at the edge.
      const cx = (box.x0 + box.x1) / 2;
      const cz = (box.z0 + box.z1) / 2;
      const halfW = Math.max(box.x1 - cx, cx - box.x0);
      const halfZ = Math.max(box.z1 - cz, cz - box.z0, (size.height / Math.max(1, size.width)) * halfW * 1.4);
      box = { x0: cx - halfW, x1: cx + halfW, z0: cz - halfZ, z1: cz + halfZ, y0: box.y0, y1: box.y1 };
    }
    const az = azimuthFor(phone);
    const fit = frameBox(size.width, size.height, box, phone ? 1.8 : view === 'world' ? 1.5 : 2.6, az);
    if (phone) {
      // the room sat low in the frame with a band of sky above it and the next
      // room's label bleeding in at the edge: a little more zoom and a target
      // pushed toward the front fills the screen with this room, nothing cut
      fit.zoom *= view === 'world' ? 1 : 1.14;
      fit.target[2] += (box.z1 - box.z0) * (view === 'world' ? 0.06 : 0.17);
    }
    // a reset (or a switch between phone and desktop) also restores the angle
    const key = `${resetToken}|${size.width < 520}|${view}`;
    const c0 = controlsRef.current;
    if (c0 && key !== lastKey.current) {
      const o = cameraOffset(70, az);
      camera.position.set(c0.target.x + o[0], c0.target.y + o[1], c0.target.z + o[2]);
      c0.update();
    }
    lastKey.current = key;
    if (focus && focus.x !== undefined && view !== 'world') {
      want.current.zoom = fit.zoom * (focus.zoom || 1.9);
      want.current.target.set(focus.x, 1.6, focus.z);
    } else {
      want.current.zoom = fit.zoom;
      want.current.target.set(fit.target[0], fit.target[1], fit.target[2]);
    }
    animating.current = true;
  }, [view, focus, meet, resetToken, camera, size.width, size.height, span && span.w, span && span.d, crowdedRoom, editFocus, fitToken]);

  // In-map editing: zoom in on this member, framed to one side so the panel
  // has room, then put the camera back exactly where the member left it.
  useEffect(() => {
    if (editFocus) {
      const c = controlsRef.current;
      if (!savedCam.current) {
        savedCam.current = {
          pos: camera.position.clone(),
          target: c ? c.target.clone() : new THREE.Vector3(),
          zoom: camera.zoom,
        };
      }
      const wide = (size.width || 0) >= 560;
      const hpx = size.height || 700;
      // the whole figure, head to feet, with a little air around it. The phone
      // preview is short, so it gets more of the frame and a level camera; the
      // desktop preview can afford the office behind her.
      const zoom = wide
        ? Math.min(320, Math.max(110, (size.height || 700) / 3.6))
        : Math.min(320, Math.max(40, (hpx * 0.78) / 2.05));
      const camOffset = new THREE.Vector3(0, wide ? 2.35 : 1.6, wide ? 3.5 : 4.1);
      want.current.zoom = zoom;
      want.current.target.set(editFocus.x, 0.95, editFocus.z);
      camera.position.copy(want.current.target.clone().add(camOffset));
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      if (controlsRef.current) controlsRef.current.target.copy(want.current.target);
      if (controlsRef.current) controlsRef.current.update();
      animating.current = true;
      return;
    }
    if (savedCam.current) {
      const s = savedCam.current;
      savedCam.current = null;
      if (controlsRef.current) controlsRef.current.target.copy(s.target);
      camera.position.copy(s.pos);
      want.current.zoom = s.zoom;
      want.current.target.copy(s.target);
      camera.zoom = s.zoom;
      camera.updateProjectionMatrix();
      if (controlsRef.current) controlsRef.current.update();
      animating.current = true;
    }
  }, [editFocus, camera, controlsRef, size.width, size.height]);

  // Swapping the render camera rebuilds the orbit controls, and a fresh one
  // starts looking at the origin. Put the target back before the next frame is
  // drawn, so leaving first person never flashes the empty room.
  useLayoutEffect(() => {
    const c = controlsRef.current;
    if (!c) return;
    c.target.copy(want.current.target);
    c.update();
  }, [camera, controlsRef]);

  useEffect(() => {
    let raf;
    const tick = () => {
      const c = controlsRef.current;
      if (c && animating.current && camera.isOrthographicCamera) {
        camera.zoom += (want.current.zoom - camera.zoom) * 0.14;
        // move the camera with its target so the viewing angle never changes,
        // or fly it to a pose when one is asked for
        const before = c.target.clone();
        c.target.lerp(want.current.target, 0.14);
        const path = want.current.path;
        let placed = true;
        if (path) {
          const raw = Math.min(1, ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - path.t0) / path.dur);
          const e = raw * raw * (3 - 2 * raw); // ease in and out
          // a hop: rise over the wall height between the two ends, so the
          // camera never passes through a wall on its way in
          const mid = (path.from.y + path.to.y) / 2;
          const lift = Math.max(0, WALL_H + 5 - mid) * Math.sin(Math.PI * e);
          camera.position.set(
            path.from.x + (path.to.x - path.from.x) * e,
            path.from.y + (path.to.y - path.from.y) * e + lift,
            path.from.z + (path.to.z - path.from.z) * e,
          );
          placed = raw >= 1;
          if (placed) want.current.path = null;
        } else if (want.current.pos) camera.position.lerp(want.current.pos, 0.12);
        else camera.position.add(c.target.clone().sub(before));
        camera.updateProjectionMatrix();
        c.update();
        if (Math.abs(want.current.zoom - camera.zoom) < 0.05 && c.target.distanceTo(want.current.target) < 0.02 && placed) {
          animating.current = false;
          want.current.pos = null;
        }
      }
      if (TRACE) window.__posLog.push({ t: Math.round(performance.now()), cam: [+camera.position.x.toFixed(2), +camera.position.y.toFixed(2), +camera.position.z.toFixed(2)], zoom: +camera.zoom.toFixed(2) });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [camera, controlsRef]);

  return null;
}
