/*
 * ThreeOffice.jsx — the room.
 *
 * One desk and one character per member, name tags above every head, a rug at
 * the front of the room carrying the department name, and a camera that frames
 * the whole room from the room's own corners rather than from guessed numbers.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Html } from '@react-three/drei';
import * as THREE from 'three';
import Figure from './Figure.jsx';
import { play } from '../lib/sound.js';
import { summonPlaces } from '../lib/summons.js';
import { lookOf } from '../office/look.js';
import { postText, postTitle, postAuthorName } from '../lib/posts.js';
import { toneOf } from '../lib/notes.js';
import LookPanel from './LookPanel.jsx';
import TableTennis, { TtTable, TtLobby, TtBoard, TtWinners, TT_SPOT } from './TableTennis.jsx';
import { WalkSurface, WalkMarker, BoardNear, TtNear, DeskNear } from './office/Nearby.jsx';
import { CameraRig, FirstPerson } from './office/Camera.jsx';
import { TRACE } from '../office/trace.js';
import { shortArc, insideRect, crosses, routeFor, walkable, TAG_EDGE, MEET_ROOMS } from '../office/walk.js';
import { WOOD_A, WOOD_B, WALL, WALL_BAND, SKIRT, CEIL, SCALE_MAX, SCALE_MIN, POS_Y_MAX } from '../office/palette.js';
import { boardNoteLayout } from '../office/notes.js';
import { drawBoard, Walls, Floor, Window, MeetingBoard, SceneGuard } from './office/Rooms.jsx';
import { Character, spreadTags, NameTag, MicBadge } from './office/Character.jsx';
import { Bookshelf, SideTable, FloorLamp, RoomRug, DepartmentLabel } from './office/Furniture.jsx';
import { WALL_H } from '../office/plan.js';
import DeskComputer from './DeskComputer.jsx';
import { sendTt, onTtMessage } from '../lib/ttLink.js';
import { api } from '../lib/api.js';
import { layOut, frameBox, cameraOffset, azimuthFor, DESK_W, DESK_D } from '../office/layout.js';
import {
  BUILDING, CORRIDOR, FLOORS, HALF_D, HALF_W, ROOM_D, ROOM_W, ROOMS as PLAN_ROOMS, WALLS, aisleOf,
} from '../office/plan.js';
import { blocked, route as planRoute, setSeats as setCollisionSeats, step as collideStep } from '../office/collide.js';
import World, { WORLD, ZONES, WorldFoliage, WorldLabels } from '../office/World.jsx';
import { meetingSeats, meetingRoomCentre, ROOMS } from '../lib/meeting.js';
import { uidForMember } from '../lib/voice.js';

const ELEV = 35 * (Math.PI / 180);
const CAM_R = 34;

// The meeting shot: a three-quarter view from the room's open corner, low
// enough that the seated figures read as people at a table rather than as
// plan-view blobs.

// the shortest way round from one heading to another
// Where a member steps out to when their look is being edited: forward of
// their desk into open floor, far enough from every other seat that no desk
// or colleague stands between the camera and the whole figure.
function stageSpot(seat, seats, meId) {
  // The open floor of the member's own room, in front of their desk: far
  // enough from every other chair that no colleague and no desk stands
  // between the camera and the whole figure.
  const room = PLAN_ROOMS[seat && seat.room] || PLAN_ROOMS[0];
  const aisle = aisleOf(room);
  const clear = (x, z) => {
    for (const id in seats) {
      const s = seats[id];
      if (id === meId || !s) continue;
      if (Math.abs(s.x - x) < 1.9 && Math.abs(s.z - z) < 2.7) return false;
    }
    return !blocked(x, z, 0.8);
  };
  const tries = [
    aisle,
    { x: room.x, z: room.z },
    { x: room.x, z: aisle.z + (room.in === 'south' ? -1.4 : 1.4) },
  ];
  for (const spot of tries) {
    if (clear(spot.x, spot.z)) return spot;
  }
  return aisle;
}


// Where the meeting rooms stand, and where their glass has an opening. The
// numbers match the GlassRoom in World.jsx: the opening is centred on the
// room's front and back walls, DOOR_W wide.
const ROOM_DOOR = 2.4;
// does the straight line from a to b pass through the rectangle?
// A walk across the office goes out of the door, down the corridor and in
// through the other door; a meeting room is entered through its opening,
// never through the glass.
// Where a member may ask to walk: campus floor outside the building, open
// floor inside it. Walls, desks and chairs are not a destination, and the
// meeting rooms are booked through the meeting flow, so a walk cannot end
// inside one.
const SKIN = ['#e8c39e', '#d9a97c', '#b9825a', '#8d5f3f', '#f0d3b6'];
const HAIR = ['#2b2320', '#4a3327', '#171314', '#6b4a2f', '#8a8a8a'];
const SHIRT = ['#4f6fa8', '#7a5c9e', '#3f8a72', '#b4685a', '#546a8c', '#a8823f'];

function pick(list, seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) % 9973;
  return list[h % list.length];
}

/* A prop that is supposed to stand still, checked a few times a second.
 *
 * A mesh whose scale or position picks up a NaN, an infinity or a wild number
 * is not skipped by the renderer: it is drawn as a spike running off the top
 * of the screen. The figures are guarded where they are animated; the decor -
 * the floor lamp posts, the glass mullions, the bookshelves - is not animated
 * at all, so nothing heals it if a transform is ever written badly. This walks
 * the scene four times a second and puts any mesh that has left its real range
 * back inside it.
 */
// every prop in this scene is authored at a scale between 0.05 and 1.25, so
// anything outside this band is a bad value, not a design
/* The board inside the meeting room: a canvas texture on the wall at the head
 * of the table, beside where the leader stands. Entries arrive from the hidden
 * notes in the team room, so every client draws the same board. */
function Desk({ x, z }) {
  // One cubicle per member: low panels on the back and both sides, open
  // toward the aisle, so sixteen bays read as sixteen bays from above
  // instead of one clump of desks.
  const PART_H = 1.34;
  const PART_T = 0.08;
  const part = (px, pz, sx, sz) => (
    <group key={`p${px}-${pz}`} position={[px, 0, pz]}>
      <mesh position={[0, PART_H / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[sx, PART_H, sz]} />
        <meshLambertMaterial color="#cdd7e2" />
      </mesh>
      <mesh position={[0, PART_H + 0.03, 0]}>
        <boxGeometry args={[sx + 0.04, 0.06, sz + 0.04]} />
        <meshLambertMaterial color="#aebac8" />
      </mesh>
    </group>
  );
  return (
    <group position={[x, 0, z]}>
      {part(0, -DESK_D / 2 - 0.34, DESK_W + 0.5, PART_T)}
      {part(-(DESK_W / 2 + 0.29), -0.06, PART_T, DESK_D + 0.62)}
      {part(DESK_W / 2 + 0.29, -0.06, PART_T, DESK_D + 0.62)}
      {/* top */}
      <mesh position={[0, 1.02, 0]} castShadow receiveShadow>
        <boxGeometry args={[DESK_W, 0.12, DESK_D]} />
        <meshLambertMaterial color="#d8cbb6" />
      </mesh>
      {/* legs */}
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * (DESK_W / 2 - 0.16), 0.5, sz * (DESK_D / 2 - 0.16)]} castShadow>
            <boxGeometry args={[0.12, 1.0, 0.12]} />
            <meshLambertMaterial color="#8a8f98" />
          </mesh>
        )),
      )}
      {/* monitor */}
      <group position={[0, 1.08, -0.28]}>
        <mesh position={[0, 0.06, 0]}>
          <boxGeometry args={[0.5, 0.06, 0.3]} />
          <meshLambertMaterial color="#4a4f58" />
        </mesh>
        <mesh position={[0, 0.62, 0]}>
          <boxGeometry args={[1.5, 0.9, 0.06]} />
          <meshLambertMaterial color="#3b3f47" />
        </mesh>
        <mesh position={[0, 0.62, 0.04]}>
          <planeGeometry args={[1.38, 0.78]} />
          <meshBasicMaterial color="#8fb6d6" />
        </mesh>
      </group>
      {/* keyboard */}
      <mesh position={[0, 1.09, 0.32]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.0, 0.36]} />
        <meshLambertMaterial color="#e9e6df" />
      </mesh>
      {/* chair */}
      <group position={[0, 0, 1.15]}>
        <mesh position={[0, 0.52, 0]} castShadow>
          <boxGeometry args={[1.0, 0.12, 0.9]} />
          <meshLambertMaterial color="#5d6470" />
        </mesh>
        <mesh position={[0, 0.95, 0.42]} castShadow>
          <boxGeometry args={[1.0, 1.0, 0.12]} />
          <meshLambertMaterial color="#5d6470" />
        </mesh>
        <mesh position={[0, 0.25, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.5, 6]} />
          <meshLambertMaterial color="#3f434a" />
        </mesh>
      </group>
    </group>
  );
}

/* An invisible sheet over the floor: a click or a tap on the ground is where
 * the member walks to. A drag is the camera moving, so it is not a walk. */
/* A soft ring where the member is headed, gone once they arrive. */
// Name tags are fixed-size DOM pills laid over a 3D scene: at a zoomed-out
// camera two neighbours' pills land on top of each other and one name becomes
// unreadable, and a pill near the edge is cut mid-word. A few times a second
// every pill is measured, lifted clear of the ones already placed, and slid
// back inside the viewport. The text is never shortened or scaled down.
/* only an open microphone carries a marker. A muted member has no badge and no
 * name tag, by the owner's rule, so a room of fifteen muted people reads as
 * people and not as fifteen red crosses. */
/* The department name on the corridor floor: the one spot every room walks
 * past, so it belongs to the whole team rather than to one room. */

/*
 * BoardWall — the team board on the back wall.
 *
 * It is the way into the posts now, so it has to read as a board and not as
 * scenery: a framed panel with real text on it, the newest post when there is
 * one, and the unread count sitting on the board itself.
 */
const BOARD_W = 8.6;
const BOARD_H = 4.4;
const BOARD_Y = 2.9;
/* The board stands in the plaza between the office and the cafe, facing the
 * building: open floor in front of it, no walkway behind it, and the lounge
 * next to it. It used to hang on the corridor wall, where it was in everybody's
 * way and nobody could stand back far enough to read it. */
const BOARD_X = 24.5;
const BOARD_Z = 0;
const BOARD_STAND = { x: 21.2, z: 0 };
const BOARD_READ_FROM = { x: 20.5, z: 0 };
const BOARD_LOOK = { x: BOARD_X - 0.1, y: BOARD_Y - 0.1, z: BOARD_Z };
const BOARD_CW = 1024;
const BOARD_CH = 524;

/* Where the pinned notes sit on the board, in canvas pixels. The same maths
   draws them and answers which note a tap landed on, so they cannot drift
   apart. A phone shows the two newest and says how many more there are; a
   wide frame shows six. */
const NOTE_PAPER = ['#fffdf4', '#f6fbf4', '#fff7ec', '#f7f9ff', '#fdf6f9', '#f5fbfb'];
function Whiteboard({ x, z, rotY, unread = 0, posts = [], reading = false, index = 0, wide = false, small = false, onPick, pickable = false }) {
  const canvas = useMemo(() => (typeof document === 'undefined' ? null : document.createElement('canvas')), []);
  const tex = useMemo(() => (canvas ? new THREE.CanvasTexture(canvas) : null), [canvas]);
  useMemo(() => {
    if (!canvas || !tex) return;
    canvas.width = BOARD_CW;
    canvas.height = BOARD_CH;
    drawBoard(canvas.getContext('2d'), BOARD_CW, BOARD_CH, { unread, posts, reading, index, wide, small });
    tex.needsUpdate = true;
  }, [canvas, tex, unread, posts, reading, index, wide, small]);
  return (
    <group position={[x, BOARD_Y, z]} rotation={[0, rotY, 0]}>
      {/* double sided: the board stands free in the plaza, so the map camera
          is behind it half the time and a one-sided panel would show as a
          blank grey rectangle from the default view */}
      <mesh>
        <planeGeometry args={[BOARD_W + 0.24, BOARD_H + 0.24]} />
        <meshLambertMaterial color="#3d4657" side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0, 0.03]}>
        <planeGeometry args={[BOARD_W, BOARD_H]} />
        {tex ? <meshBasicMaterial map={tex} toneMapped={false} /> : <meshBasicMaterial color="#f2f4f3" />}
      </mesh>
      {/* the same notes on the back of the board: it stands free, so the map
          camera looks at either face depending on where the member is */}
      <mesh position={[0, 0, -0.03]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[BOARD_W, BOARD_H]} />
        {tex ? <meshBasicMaterial map={tex} toneMapped={false} /> : <meshBasicMaterial color="#f2f4f3" />}
      </mesh>
      {/* The notes are real buttons laid over the board's face, not a raycast
          against the panel: a tap on paper has to be a tap on a button. Only
          while he is at the wall, so it never eats a tap meant for walking. */}
      {pickable && onPick && !reading && (posts || []).length > 0 ? (
        <Html
          position={[-BOARD_W / 2, BOARD_H / 2, 0.07]}
          transform
          scale={BOARD_W / BOARD_CW}
          zIndexRange={[24, 24]}
          style={{ pointerEvents: 'none' }}
        >
          <div className="board-note-layer" style={{ width: BOARD_CW, height: BOARD_CH }}>
            {boardNoteLayout((posts || []).length, BOARD_CW, BOARD_CH, small).map((n) => (
              <button
                key={n.i}
                type="button"
                className="board-note-hit"
                style={{ left: n.x, top: n.y, width: n.w, height: n.h }}
                onClick={() => onPick(n.i)}
                aria-label={`Open note ${n.i + 1}`}
              />
            ))}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

/*
 * FirstPerson — the member's own eyes.
 *
 * In a meeting the office view can only ever show backs. This puts a
 * perspective camera at the member's head, turns it towards whoever has the
 * floor, and lets a drag look around. The office camera is kept aside and put
 * back untouched when the view closes, so nothing about the normal room changes.
 */
/*
 * BoardNear — is the member standing close enough to read the board? Sampled
 * every few frames rather than every frame: this only drives one button.
 */
/*
 * DeskNear — the same rule as the board, for the member's own chair: near your
 * desk and not already in the chair, the app offers to sit you down.
 */
/*
 * TtNear — is the member standing at the table? Sampled every few frames, the
 * same way the desk and the board are, because this only drives one button.
 */
// a position trace, only when the page is opened with ?trace=1: it is how the
// movement work is measured from a real page, and it costs nothing otherwise
// the buffer has to exist before anything pushes to it: an uninitialised log
// throws inside the frame loop and takes the whole animation down with it
if (TRACE && typeof window !== 'undefined') window.__posLog = window.__posLog || [];

export default function ThreeOffice({
  members,
  me,
  department,
  onOpenBoard,
  onOpenTasks = null,
  boardUnread = 0,
  boardPosts = [],
  onBoardRead,
  onBoardWrite,
  peerPos = null,
  peerFallback = false,
  snapNonce = 0,
  onSelfPos = null,
  editing = false,
  editLook,
  onLookChange,
  onSaveLook,
  onCancelLook,
  lookBusy = false,
  lookError = '',
  onStartLookEdit,
  paused = false,
  summons = [],
  meeting = null,
  online = null,
  board = [],
  presenceKnown = false,
  mics = {},
  levels = {},
  myUid = null,
  voiceLive = false,
}) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const controlsRef = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [focus, setFocus] = useState(null);
  const [resetToken, setResetToken] = useState(0);
  const [view, setView] = useState('office');
  // a member who asks for another view during a meeting gets it, until the
  // next meeting starts
  const [meetOff, setMeetOff] = useState('');
  // the member's own eyes, for seeing the people across the table
  const [fp, setFp] = useState(false);
  // where the first-person lens is, shared with the figures
  const fpEye = useRef(null);
  // the first frame is drawn at the lowest pixel ratio the canvas will take:
  // the office is on screen in a fraction of the time, and the crisp pass
  // follows a moment later when there is nothing else to pay for
  const [sharp, setSharp] = useState(false);
  useEffect(() => {
    if (sharp) return undefined;
    const t = setTimeout(() => setSharp(true), 1400);
    return () => clearTimeout(t);
  }, [sharp]);

  const narrow = size.w > 0 && size.w < 520;
  // one camera description object for the life of the layout: a fresh object
  // on every render would let the canvas rebuild the office camera
  const camProps = useMemo(
    () => ({ position: cameraOffset(70, azimuthFor(narrow)), zoom: 30, near: -300, far: 500 }),
    [narrow],
  );
  const { rows, seats, bounds } = useMemo(() => layOut(members, { narrow }), [members, narrow]);
  // the walk collides with the desks that exist, not with an empty floor plan
  useEffect(() => {
    setCollisionSeats(seats);
  }, [seats]);
  // One label per name. Two roster entries carrying the same display name used
  // to stack two identical pills on the same spot, which read on screen as a
  // single label with the name printed twice. The first member with a name
  // keeps the tag; the duplicate figure still stands at its own desk.
  const tagOwner = useMemo(() => {
    const seen = new Set();
    const out = {};
    rows.forEach((row) => row.members.forEach((m) => {
      const key = String(m.display_name || '').trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      out[m.id] = true;
    }));
    return out;
  }, [rows]);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setSize({ w: Math.round(r.width), h: Math.round(r.height) });
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  // A crowded room needs smaller tags, not bigger ones: sixteen heads in a
  // phone-sized frame turn two lines of big pills into one unreadable run.
  const crowded = members.length > 8;
  // crowded rooms get a fixed small tag: scaling a readable pill down by a
  // viewport factor is what made sixteen names run together on a phone
  const tagScale = crowded ? (size.w < 520 ? 0.46 : 0.78) : size.w < 520 ? 0.6 : size.w < 900 ? 0.9 : 0.85;

  const mySeat = me ? seats[me.id] : null;
  // a phone frames the member's own room; a wide frame holds the whole building
  const span = useMemo(() => {
    if (!narrow || !mySeat) return bounds;
    const room = PLAN_ROOMS[mySeat.room] || PLAN_ROOMS[0];
    return {
      w: ROOM_W + 2.8,
      d: ROOM_D + 3.2,
      x0: room.x - ROOM_W / 2 - 1.4,
      x1: room.x + ROOM_W / 2 + 1.4,
      z0: room.z - ROOM_D / 2 - 1.6,
      z1: room.z + ROOM_D / 2 + 1.6,
    };
  }, [narrow, mySeat, bounds]);
  // where the member walks to; the look editor takes the spot over when it opens
  const [walkTo, setWalkTo] = useState(null);
  // one line of help on the first look at the floor, then out of the way
  const [walkHint, setWalkHint] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setWalkHint(false), 9000);
    return () => clearTimeout(t);
  }, []);
  // reading the board: the room view steps aside for the member's eyes
  const [nearBoard, setNearBoard] = useState(false);
  const [reading, setReading] = useState(false);
  const [nearDesk, setNearDesk] = useState(false);
  const [nearTable, setNearTable] = useState(false);
  const [ttLobby, setTtLobby] = useState(false);
  const [ttMatch, setTtMatch] = useState(null);
  const [ttWaiting, setTtWaiting] = useState('');
  const [ttInvite, setTtInvite] = useState(null);
  const [ttResults, setTtResults] = useState([]);
  const [ttReading, setTtReading] = useState(false);
  // false until the first read settles: an empty board before the answer is not
  // the same thing as a board with no matches on it
  const [ttLoaded, setTtLoaded] = useState(false);
  const [ttResultsError, setTtResultsError] = useState(false);

  // A challenge from another member, and the start of a match the server
  // arranged: both sides are told their seat, so neither can invent a match.
  useEffect(() => {
    if (!me) return undefined;
    return onTtMessage((msg) => {
      if (!msg || !msg.type) return;
      if (msg.type === 'tt_challenge' && msg.from && msg.from.id && msg.from.id !== me.id) {
        setTtInvite(msg);
        return;
      }
      if (msg.type === 'tt_start' && Array.isArray(msg.players)) {
        const otherId = msg.players.find((id) => id !== me.id);
        const other = (members || []).find((m) => m.id === otherId) || null;
        setTtInvite(null);
        setTtWaiting('');
        setTtLobby(false);
        setTtMatch({ opponent: other, net: { matchId: msg.match_id, seat: msg.seat } });
      }
    });
  }, [me, members]);

  // The board by the table is read when the lobby opens, so what he sees there
  // is the server's list and not a stale copy from another screen.
  // The board is read when he walks up to the table, again when a match ends,
  // and when the lobby opens: the three moments the rows can have changed while
  // he was standing there.
  const refreshTtResults = useCallback(() => {
    // the rows already on screen stay there while the new ones are fetched: an
    // empty board flashing after a match reads as a lost result
    setTtResultsError(false);
    api.ttRecent()
      .then((r) => setTtResults((r && r.results) || []))
      .catch(() => setTtResultsError(true))
      .finally(() => setTtLoaded(true));
  }, []);
  // once when the office opens, so the board is not blank from across the
  // plaza, and then again whenever he walks up or a match ends. The read waits
  // for the session: the first one used to fire before the token was there,
  // fail, and leave the board empty until someone walked up to it.
  const ttTries = useRef(0);
  useEffect(() => {
    if (!me) return undefined;
    let stop = false;
    const read = () => {
      if (stop) return;
      ttTries.current += 1;
      refreshTtResults();
      // a failed read is retried twice, quietly: the board must not stay blank
      // from across the plaza because one request went out too early
      if (ttTries.current < 3) timer = setTimeout(read, 4000);
    };
    let timer;
    read();
    return () => { stop = true; clearTimeout(timer); };
  }, [me, refreshTtResults]);
  useEffect(() => {
    if (!ttLobby && !nearTable) return undefined;
    refreshTtResults();
    return undefined;
  }, [ttLobby, nearTable, refreshTtResults]);
  const [readIndex, setReadIndex] = useState(0);
  // live position of every character, written by their own walk loop
  const posRef = useRef({});
  // the first frame is framed before any member has reported a position: one
  // re-frame a moment later, once the room has settled, puts everyone in shot
  const [fitToken, setFitToken] = useState(0);
  useEffect(() => {
    // three passes: the room is framed before anyone has moved, then again as
    // the first positions land, then once more when everyone has settled, so a
    // member who arrives late is still inside the phone frame
    const ts = [900, 1800, 4000, 8000].map((ms, i) => setTimeout(() => setFitToken(i + 1), ms));
    return () => ts.forEach(clearTimeout);
  }, []);

  // the pills are laid out against each other a few times a second, so a name
  // is never buried under the pill next to it
  useEffect(() => {
    const t = setInterval(spreadTags, 120);
    return () => clearInterval(t);
  }, []);
  const stage = useMemo(
    () => {
      if (!editing || !me) return null;
      const here = posRef.current[me.id] || walkTo || mySeat;
      return here ? { x: here.x, z: here.z } : null;
    },
    [editing, me, walkTo, mySeat],
  );
  // A summons only moves anyone while a meeting is actually live. A call that
  // was never started, or one whose meeting has ended, must not walk people
  // into an empty meeting room on their own.
  const places = useMemo(
    () => (meeting
      ? { ...summonPlaces(summons, ZONES.meeting), ...meetingSeats(meeting, ZONES.meeting) }
      : {}),
    [summons, meeting],
  );
  const levelOf = useCallback(
    (id) => {
      if (!voiceLive) return null;
      const uid = me && id === me.id && myUid !== null ? myUid : uidForMember(id);
      const v = levels[String(uid)];
      return v === undefined ? null : v;
    },
    [voiceLive, levels, me, myUid],
  );
  const meetFocus = useMemo(() => {
    if (!meeting) return null;
    const room = ROOMS[meeting.room === 1 ? 1 : 0];
    return { ...meetingRoomCentre(meeting, ZONES.meeting), id: meeting.id, w: room.w, d: room.d };
  }, [meeting]);
  const meetShot = meetFocus && meetOff !== meetFocus.id ? meetFocus : null;
  // whoever has the floor: an open microphone, loudest first. Without a meter
  // the first open one holds it, so the room does not flicker between people.
  const speakerId = useMemo(() => {
    if (!meeting) return null;
    const open = (meeting.people || []).filter((id) => mics[id] === 'open');
    if (!open.length) return null;
    let best = null;
    let bestLv = -1;
    for (const id of open) {
      const lv = levelOf(id);
      const v = lv === null ? 1 : lv;
      if (v > bestLv) {
        bestLv = v;
        best = id;
      }
    }
    return best;
  }, [meeting, mics, levelOf]);
  const speakerSpot = speakerId ? places[speakerId] : null;
  // the view the member gets when nobody is talking: their own end of the table
  const fpSpot = speakerSpot || (meetFocus ? { x: meetFocus.x, z: meetFocus.z } : null);
  // First person at his own desk is not a button he toggles: he sits down and he
  // is looking through his own eyes, he stands up and he is back over the
  // office. A meeting owns the view while it runs, because there the eyes are
  // the meeting's.
  const [deskSit, setDeskSit] = useState(false);
  useEffect(() => {
    if (meeting) return;
    setFp(deskSit);
  }, [meeting, deskSit]);
  // walking away from the desk is standing up, with nothing to press
  useEffect(() => {
    if (!nearDesk && deskSit) setDeskSit(false);
  }, [nearDesk, deskSit]);
  useEffect(() => {
    if (!reading) return;
    if (fp) setReading(false);
  }, [fp, reading]);
  useEffect(() => {
    // coming back from the member's eyes, the office camera is put back on the
    // shot it belongs to (the meeting table, or the room)
    setResetToken((t) => t + 1);
  }, [fp, reading]);
  const mine = me ? places[me.id] : null;
  const mineKey = mine ? `${mine.x}:${mine.z}` : '';
  useEffect(() => {
    // a fresh summons beats an earlier click to walk somewhere else
    if (mineKey) setWalkTo(null);
  }, [mineKey]);
  const goTo = useCallback((p) => {
    if (typeof window !== 'undefined') {
      window.__fe = window.__fe || {};
      window.__fe.goto = (window.__fe.goto || 0) + 1;
      window.__fe.gotoPoint = { x: p.x, z: p.z };
      window.__fe.gotoOk = walkable(p.x, p.z);
    }
    if (!walkable(p.x, p.z)) return;
    setWalkTo({ x: p.x, z: p.z });
    // he has walked once: the hint has done its job
    setWalkHint(false);
  }, []);

  return (
    <div className={'office-wrap' + (editing ? ' is-editing' : '')} ref={wrapRef}>
      <div className="office-vignette" aria-hidden="true" />
      <div className="office-canvas" ref={canvasRef}>
      {size.w > 0 && (
        <Canvas
          shadows
          dpr={sharp ? [1, 2] : 1}
          frameloop={paused ? 'never' : 'always'}
          orthographic
          camera={camProps}
          gl={{ antialias: true }}
          onCreated={({ gl }) => {
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
            // filmic tone mapping: the single biggest step from "flat primitives" to
            // "rendered scene", because highlights roll off instead of clipping
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.25;
            // react-three writes touch-action:auto inline; without this a finger
            // drag on the room scrolls the page instead of orbiting it
            gl.domElement.style.setProperty('touch-action', 'none', 'important');
          }}
          style={{ width: '100%', height: '100%', touchAction: 'none' }}
        >
          <color attach="background" args={['#0b1020']} />
          <fog attach="fog" args={['#0b1020', 120, 240]} />
          <SceneGuard />
          <CameraRig view={view} focus={focus} meet={meetShot} resetToken={resetToken} controlsRef={controlsRef} span={span} crowdedRoom={crowded} editFocus={stage} posRef={posRef} fitToken={fitToken} />
          <OrbitControls
            ref={controlsRef}
            makeDefault
            enabled={!editing && !fp}
            enableDamping
            dampingFactor={0.09}
            rotateSpeed={0.55}
            zoomSpeed={0.7}
            panSpeed={0.6}
            minZoom={3}
            maxZoom={260}
            maxPolarAngle={1.35}
            minPolarAngle={0.5}
            enablePan
            touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
          />

          <ambientLight intensity={0.5} />
          <hemisphereLight args={['#dcebff', '#5f7a48', 0.6]} />
          <directionalLight
            position={[-12, 22, 14]}
            color="#fff2dd"
            intensity={1.95}
            castShadow
            shadow-mapSize-width={narrow ? 2048 : 4096}
            shadow-mapSize-height={narrow ? 2048 : 4096}
            shadow-camera-left={-48}
            shadow-camera-right={48}
            shadow-camera-top={48}
            shadow-camera-bottom={-48}
            shadow-camera-far={160}
          />
          <directionalLight position={[10, 12, -8]} color="#cfe0ff" intensity={0.55} />

          <WorldFoliage.Provider value={!stage}>
            {/* reading up close: the floor captions are DOM and would print
                over the board, so they step out while the member reads */}
            <WorldLabels.Provider value={!reading && !(size.w < 520 && view !== 'world')}>
              <World meetOpen={!!meeting} />
            </WorldLabels.Provider>
          </WorldFoliage.Provider>
          <Floor />
          <Walls />
          {PLAN_ROOMS.slice(0, 2).map((r) => (
            <Window key={`win${r.id}`} x={r.x} />
          ))}
          {PLAN_ROOMS.map((r) => (
            <RoomRug key={`rug${r.id}`} room={r} />
          ))}
          <DepartmentLabel department={department} tagScale={Math.min(tagScale, 1.5)} />

          {/* furnishing: what makes it read as an office rather than a diagram,
              the same four pieces in every room */}
          {PLAN_ROOMS.map((r) => (
            <group key={`fur${r.id}`}>
              <Bookshelf x={r.x - 4.4} z={r.z - ROOM_D / 2 + 0.5} />
              <Bookshelf x={r.x + 4.4} z={r.z - ROOM_D / 2 + 0.5} />
              <FloorLamp x={r.x - ROOM_W / 2 + 1.2} z={r.z - ROOM_D / 2 + 2.2} />
              <FloorLamp x={r.x + ROOM_W / 2 - 1.2} z={r.z - ROOM_D / 2 + 2.2} />
            </group>
          ))}
          {/* an easel: the board stands on two legs with a bar between them and
              a foot behind, out in the plaza, so it reads as an object you walk
              up to rather than as a wall or a panel hung on one */}
          {[-1, 1].map((side) => (
            <mesh
              key={`leg${side}`}
              position={[BOARD_X + 0.5, (BOARD_Y + BOARD_H / 2) / 2, BOARD_Z + side * (BOARD_W / 2 - 0.7)]}
              rotation={[0, 0, -0.14]}
              castShadow
            >
              <boxGeometry args={[0.16, BOARD_Y + BOARD_H / 2, 0.16]} />
              <meshLambertMaterial color="#8a6a45" />
            </mesh>
          ))}
          {[-1, 1].map((side) => (
            <mesh
              key={`back${side}`}
              position={[BOARD_X + 1.5, 1.0, BOARD_Z + side * (BOARD_W / 2 - 0.7)]}
              rotation={[0, 0, 0.5]}
              castShadow
            >
              <boxGeometry args={[0.12, 2.2, 0.12]} />
              <meshLambertMaterial color="#8a6a45" />
            </mesh>
          ))}
          <mesh position={[BOARD_X + 0.5, 0.55, BOARD_Z]} castShadow>
            <boxGeometry args={[0.12, 0.12, BOARD_W - 1.2]} />
            <meshLambertMaterial color="#8a6a45" />
          </mesh>
          <TtTable x={TT_SPOT.x} z={TT_SPOT.z} />
          <TtBoard x={TT_SPOT.x + 3.6} z={TT_SPOT.z} results={ttResults} error={ttResultsError} loading={!ttLoaded} />
          <Whiteboard
            x={BOARD_X}
            z={BOARD_Z}
            rotY={-Math.PI / 2}
            unread={boardUnread}
            posts={boardPosts}
            reading={reading}
            index={readIndex}
            wide={size.w / Math.max(1, size.h) > 1.1}
            small={size.w < 620}
            pickable={nearBoard && !editing && !fp}
            onPick={(i) => {
              setReadIndex(i);
              setReading(true);
              if (onBoardRead) onBoardRead();
            }}
          />

          {!(editing && narrow) &&
            rows.map((row) =>
              row.members.map((m) => {
                const seat = seats[m.id] || { x: 0, z: 0, row: 0, index: 0 };
                if (!seat) return null;
                return <Desk key={`d-${m.id}`} x={seat.x} z={seat.z} />;
              }),
            )}
          {rows.map((row, ri) =>
            row.members.map((m, ci) => {
              const seat = seats[m.id] || { x: 0, z: 0, row: 0, index: 0 };
              if (!seat) return null;
              return (
                <Character
                  key={`c-${m.id}`}
                  member={m}
                  seat={seat}
                  showTag={
                    !reading &&
                    !(editing && me && m.id !== me.id) &&
                    !!tagOwner[m.id] &&
                    // On a phone the map shows the whole world in a few hundred
                    // pixels: sixteen pills cannot sit by their own figures
                    // there, so the map carries only your own name. The office
                    // view keeps every name, and so does the map on a desktop.
                    (view !== 'world' || size.w >= 600 || !!(me && m.id === me.id)) &&
                    // In a meeting only the people who have been unmuted carry a
                    // name: a room of sixteen tags is unreadable, and the leader
                    // opening a microphone is the moment a name matters. Your own
                    // tag stays, so you can always find yourself.
                    (!meeting ||
                      !meeting.people.includes(m.id) ||
                      (me && m.id === me.id) ||
                      mics[m.id] === 'open')
                  }
                  tagScale={tagScale}
                  shortTag={crowded}
                  lift={(ri % 2) * 1.25 + (ci % 2) * 0.62}
                  overrideLook={editing && me && m.id === me.id ? editLook : undefined}
                  /* his own seat comes first: the walking target used to win, so the
                     leader on his own screen never took the head spot */
                  place={me && m.id === me.id ? places[m.id] || stage || walkTo || undefined : places[m.id] || undefined}
                  dim={presenceKnown && !!online && !online.has(m.id)}
                  mic={meeting && meeting.people.includes(m.id) ? (mics[m.id] === 'open' ? 'open' : 'muted') : null}
                  level={levelOf(m.id)}
                  posRef={posRef}
                  lookAt={speakerSpot && meeting && meeting.people.includes(m.id) && m.id !== speakerId ? speakerSpot : null}
                  hide={(fp || reading) && me && m.id === me.id}
                  eyeRef={fp || reading ? fpEye : null}
                  isSelf={!!(me && m.id === me.id)}
                  netPos={peerPos ? peerPos[m.id] : null}
                  netKnown={!!(peerPos && peerPos[m.id])}
                  netFallback={peerFallback}
                  snapNonce={snapNonce}
                  netOffline={(!presenceKnown || (!!online && !online.has(m.id))) && !(me && m.id === me.id)}
                  seated={!!seats[m.id]}
                  onSelfPos={onSelfPos}
                  faceCamera={!!(editing && me && m.id === me.id)}
                  onClick={me && m.id === me.id && onStartLookEdit && !editing && !fp ? onStartLookEdit : undefined}
                />
              );
            }),
          )}

          <FirstPerson
            active={(fp || reading) && !!me}
            me={me}
            posRef={posRef}
            seat={mySeat}
            place={mine}
            spot={reading ? null : fpSpot}
            controlsRef={controlsRef}
            seated={deskSit}
            from={reading ? { x: BOARD_READ_FROM.x, y: 3.0, z: BOARD_READ_FROM.z } : null}
            lookAtPoint={reading ? BOARD_LOOK : null}
            eyeRef={fpEye}
          />
          <BoardNear me={me} seat={mySeat} posRef={posRef} onNear={setNearBoard} />
          {meeting && <MeetingBoard entries={board} room={MEET_ROOMS[0]} />}
          {!meeting && (
            <DeskNear me={me} seat={mySeat} posRef={posRef} onNear={setNearDesk} fallback={walkTo || mySeat} />
          )}
          <TtNear me={me} posRef={posRef} onNear={setNearTable} />
          <WalkSurface enabled={!!me && !editing && (!fp || deskSit)} onPick={goTo} />
          {!editing && <WalkMarker target={walkTo} />}

          <ContactShadows position={[0, 0.02, 0]} opacity={0.35} scale={HALF_W * 2 + 10} blur={2.4} far={6} />
        </Canvas>
      )}
      </div>

      {!editing && !fp && !ttMatch && nearTable && (
        <div className="board-prompt tt-prompt">
          <button className="board-btn" onClick={() => setTtLobby(true)}>Play table tennis</button>
          <button className="board-btn ghost" onClick={() => { refreshTtResults(); setTtReading(true); }}>
            Read the winners board
          </button>
        </div>
      )}

      {ttReading && !ttMatch && (
        <div className="tt-board-read" role="dialog" aria-label="Winners board">
          <div className="tt-board-read-head">
            <button type="button" className="ghost tt-board-read-x" onClick={() => setTtReading(false)} aria-label="Close the board">×</button>
          </div>
          <TtWinners results={ttResults} error={ttResultsError} loading={!ttLoaded} />
        </div>
      )}

      {!editing && deskSit && !meeting && (
        <DeskComputer me={me} members={members} onClose={() => setDeskSit(false)} />
      )}

      {!editing && deskSit && !reading && !meeting && mySeat && (
        <div className="board-prompt desk-prompt">
          <button
            className="board-btn"
            onClick={() => {
              setDeskSit(false);
              goTo({ x: mySeat.x, z: mySeat.z + 1.15 });
            }}
          >
            Stand up
          </button>
        </div>
      )}

      {!editing && !fp && !deskSit && !reading && nearDesk && !nearBoard && !meeting && mySeat && (
        <div className="board-prompt desk-prompt">
          <button className="board-btn" onClick={() => setDeskSit(true)}>
            Sit at your desk
          </button>
        </div>
      )}

      {!editing && !fp && (nearBoard || reading) && (
        <div className="board-prompt">
          {reading ? (
            <>
              <button className="board-btn" onClick={() => setReading(false)}>
                Done reading
              </button>
              {boardPosts.length > 1 && (
                <button className="board-btn ghost" onClick={() => setReadIndex((i) => (i + 1) % boardPosts.length)}>
                  Next note
                </button>
              )}
            </>
          ) : (
            <>
              <button
                className="board-btn"
                onClick={() => {
                  setReadIndex(0);
                  setReading(true);
                  if (onBoardRead) onBoardRead();
                }}
              >
                {boardUnread > 0 ? `Read ${boardUnread} new post${boardUnread > 1 ? 's' : ''}` : 'Read the board'}
              </button>
              {onBoardWrite && (
                <button className="board-btn ghost" onClick={() => onBoardWrite()}>
                  New post
                </button>
              )}
            </>
          )}
        </div>
      )}

      {walkHint && !editing && !fp && !reading && mySeat && (
        <div className="walk-hint" role="status">
          Tap the floor to walk. Drag the view to look around.
        </div>
      )}

      <div className="office-hud">
        {!editing && meeting && (
          <button className={'hud-btn fp-toggle' + (fp ? ' on' : '')} onClick={() => {
            // the panel covers most of a phone screen: it gets out of the way
            // when the member looks through their own eyes
            if (!fp && typeof window !== 'undefined') window.dispatchEvent(new Event('hq:close-panel'));
            setFp((v) => !v);
          }}>
            {fp ? 'Back to office view' : 'First person'}
          </button>
        )}
        {!editing && (
        <div className="hud-right">
          {/* the way into the tasks room sits on the map itself, in the same
              row as the desk and map buttons, so a phone finds it without
              opening the drawer */}
          <button
            className="hud-btn tasks-btn"
            onClick={() => {
              if (onOpenTasks) { onOpenTasks(); return; }
              if (typeof window !== 'undefined') window.dispatchEvent(new Event('hq:open-tasks'));
            }}
          >
            Tasks
          </button>
          <button className="hud-btn" onClick={() => {
              setMeetOff(meeting ? meeting.id : '');
              setView('office');
              setFocus(mySeat ? { x: mySeat.x, z: mySeat.z } : null);
            }}>
            My desk
          </button>
          <button
            className="hud-btn"
            onClick={() => {
              setMeetOff(meeting ? meeting.id : '');
              setFocus(null);
              setView('world');
              setResetToken((t) => t + 1);
            }}
          >
            Map
          </button>
          <button
            className="hud-btn"
            onClick={() => {
              setMeetOff(meeting ? meeting.id : '');
              setFocus(null);
              setView('office');
              setResetToken((t) => t + 1);
            }}
          >
            Reset view
          </button>
        </div>
        )}
      </div>

      {ttLobby && !ttMatch && (
        <TtLobby
          members={members}
          me={me}
          invite={ttInvite}
          waiting={ttWaiting}
          results={ttResults}
          error={ttResultsError}
          onAccept={(inv) => {
            if (inv && inv.from && inv.from.id) sendTt({ type: 'tt_accept', to: inv.from.id, mode: '1v1' });
            setTtInvite(null);
          }}
          onDecline={() => setTtInvite(null)}
          onChallenge={(who) => {
            const sent = sendTt({ type: 'tt_challenge', to: who.id, mode: '1v1' });
            setTtWaiting(sent ? who.display_name : '');
          }}
          onStart={(who) => { setTtLobby(false); setTtMatch({ opponent: who }); }}
          onClose={() => { setTtLobby(false); setTtWaiting(''); }}
        />
      )}
      {ttMatch && (
        <TableTennis
          me={me}
          opponent={ttMatch.opponent}
          net={ttMatch.net || null}
          onEnd={() => refreshTtResults()}
          onLeave={() => setTtMatch(null)}
        />
      )}

      {editing && editLook && (
        <div className="look-overlay" role="dialog" aria-label="Change your look">
          <div className="look-overlay-head">
            <strong>YOUR LOOK</strong>
            <span className="muted small">The office behind you is the preview.</span>
          </div>
          <div className="look-scroll">
            <LookPanel
              look={editLook}
              onChange={onLookChange}
              onSave={onSaveLook}
              onCancel={onCancelLook}
              busy={lookBusy}
              error={lookError}
              actions={false}
            />
          </div>
          {/* the footer sits below the scroll area, so no row is ever half
              hidden behind the buttons */}
          <div className="look-actions">
            <button type="button" className="ghost" onClick={onCancelLook} disabled={lookBusy}>
              Cancel
            </button>
            <button type="button" className="primary" disabled={lookBusy} onClick={() => onSaveLook(editLook)}>
              {lookBusy ? 'Saving...' : 'Save and go back'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
