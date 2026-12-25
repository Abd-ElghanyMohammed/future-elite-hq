/*
 * OfficeScene.jsx — the three-dimensional office and everything in it.
 *
 * The room, the desks, the members, the camera, and the near-detection that
 * decides which action to offer. It owns no state: it is given everything and
 * reports back through the callbacks it is handed.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, ContactShadows, Html } from '@react-three/drei';
import * as THREE from 'three';
import Figure from '../Figure.jsx';
import { play } from '../../lib/sound.js';
import { summonPlaces } from '../../lib/summons.js';
import { lookOf } from '../../office/look.js';
import { postText, postTitle, postAuthorName } from '../../lib/posts.js';
import { toneOf } from '../../lib/notes.js';
import LookPanel from '../LookPanel.jsx';
import TableTennis, { TtTable, TtLobby, TtBoard, TtWinners, TT_SPOT } from '../TableTennis.jsx';
import { WalkSurface, WalkMarker, BoardNear, TtNear, DeskNear } from './Nearby.jsx';
import { CameraRig, FirstPerson } from './Camera.jsx';
import { TRACE } from '../../office/trace.js';
import { shortArc, insideRect, crosses, routeFor, walkable, TAG_EDGE, MEET_ROOMS } from '../../office/walk.js';
import { WOOD_A, WOOD_B, WALL, WALL_BAND, SKIRT, CEIL, SCALE_MAX, SCALE_MIN, POS_Y_MAX } from '../../office/palette.js';
import { boardNoteLayout } from '../../office/notes.js';
import { drawBoard, Walls, Floor, Window, MeetingBoard, SceneGuard } from './Rooms.jsx';
import { Desk, Whiteboard, stageSpot, pick, BOARD_W, BOARD_H, BOARD_Y, BOARD_X, BOARD_Z, BOARD_STAND, BOARD_READ_FROM, BOARD_LOOK, BOARD_CW, BOARD_CH, NOTE_PAPER, SKIN, HAIR, SHIRT } from './Props.jsx';
import { Character, spreadTags, NameTag, MicBadge } from './Character.jsx';
import { Bookshelf, SideTable, FloorLamp, RoomRug, DepartmentLabel } from './Furniture.jsx';
import { WALL_H } from '../../office/plan.js';
import DeskComputer from '../DeskComputer.jsx';
import { sendTt, onTtMessage } from '../../lib/ttLink.js';
import { api } from '../../lib/api.js';
import { layOut, frameBox, cameraOffset, azimuthFor, DESK_W, DESK_D } from '../../office/layout.js';
import {
  BUILDING, CORRIDOR, FLOORS, HALF_D, HALF_W, ROOM_D, ROOM_W, ROOMS as PLAN_ROOMS, WALLS, aisleOf,
} from '../../office/plan.js';
import { blocked, route as planRoute, setSeats as setCollisionSeats, step as collideStep } from '../../office/collide.js';
import World, { WORLD, ZONES, WorldFoliage, WorldLabels } from '../../office/World.jsx';
import { DuelFilmRig, filmMode } from './DuelFilm.jsx';
import { DUEL_DOOR } from '../../office/duelPlan.js';
import { DuelEntrance, DuelMusic, DuelNear, seatAnchor } from './DuelRoom.jsx';
import { wantDuelModels } from '../../office/duelModels.js';
import DuelPanel, { useDuelSession } from './DuelPanel.jsx';
import DuelGreeterView from './DuelGreeter.jsx';
import { announceChoice, onPeerLeft } from '../../lib/duelBriefingLink.js';
import { GreeterNear } from './Greeter.jsx';
import { DuelSeatView, DuelStandingView } from './DuelSeat.jsx';
import { meetingSeats, meetingRoomCentre, ROOMS } from '../../lib/meeting.js';
import { uidForMember } from '../../lib/voice.js';

export default function OfficeScene({
  editLook,
  board,
  boardPosts,
  boardUnread,
  camProps,
  controlsRef,
  crowded,
  department,
  deskSit,
  editing,
  fitToken,
  focus,
  fp,
  fpEye,
  fpSpot,
  goTo,
  levelOf,
  me,
  meetShot,
  meeting,
  mics,
  mine,
  mySeat,
  narrow,
  nearBoard,
  onBoardRead,
  onSelfPos,
  onStartLookEdit,
  online,
  paused,
  peerFallback,
  peerPos,
  places,
  posRef,
  presenceKnown,
  readIndex,
  reading,
  resetToken,
  rows,
  overflow,
  spawns,
  seats,
  setNearBoard,
  setNearDesk,
  setNearTable,
  setReadIndex,
  setReading,
  sharp,
  size,
  snapNonce,
  span,
  speakerId,
  speakerSpot,
  stage,
  tagOwner,
  tagScale,
  ttLoaded,
  ttResults,
  ttResultsError,
  view,
  walkTo,
}) {
  const film = filmMode();
  /* The room's own trigger: stand at the table and it offers a seat; sit and the
   * camera becomes the member's eyes across it. Who may sit opposite, and what
   * happens once both seats are filled, is the match's business - this is the
   * room's, so it works before any match exists. */
  const [duelNear, setDuelNear] = useState(false);
  const [duelInside, setDuelInside] = useState(false);
  const [duelSeat, setDuelSeat] = useState(null);
  /* the match as the panel last saw it: the room draws its end-of-match prop
     from this, and the panel is the only thing holding a socket */
  const [duelMatch, setDuelMatch] = useState(null);

  /* the man at the door: near is "he is offering himself", open is "the
   * briefing is on screen". Both belong to the room, not to a match. */
  const [greeterNear, setGreeterNear] = useState(false);
  const [briefing, setBriefing] = useState(false);
  /* the other player walked out of the briefing, and this one is being sent back
     with a line saying so */
  const [briefingNotice, setBriefingNotice] = useState(null);
  /* a member who walks back out of the room does not leave the briefing open
     behind them */
  useEffect(() => {
    if (!duelInside) setBriefing(false);
  }, [duelInside]);

  /* The fork binds both players: when the other one leaves, this one is told and
     sent back out of the room rather than left standing at a table alone. */
  useEffect(() => onPeerLeft((detail) => {
    setBriefing(false);
    setDuelSeat(null);
    const who = detail && detail.name ? detail.name : '';
    setBriefingNotice(who ? `${who} مشي. مفيش ماتش.` : 'اللي معاك مشي. مفيش ماتش.');
    goTo({ x: DUEL_DOOR.mark.x, z: DUEL_DOOR.mark.z + 1.4 });
  }), [goTo]);

  useEffect(() => {
    if (!briefingNotice) return undefined;
    const timer = setTimeout(() => setBriefingNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [briefingNotice]);

  /* every table in the room and who is at it: open, or taken and by whom */
  const [duelSlots, setDuelSlots] = useState([]);
  /* The table's own answer when a member tries to sit at a table that is in a
   * match: sitting used to be a local camera move, so a third member could sit
   * down beside two people mid-round and be told the room was empty. */
  const [seatNotice, setSeatNotice] = useState(null);
  /* the newest shot event, handed to the seat view so the weapon comes up for
     the shot and goes down after it */
  const [duelShot, setDuelShot] = useState(null);
  /* Nothing renders in a tab nobody is looking at: the room is a canvas and a
   * canvas in a hidden tab still asks for frames. */
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const onVis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  /* The duel room's props are 1.6 MB of GLB and are fetched only when the
   * member is near or inside that room. Walking away does not unload them: once
   * fetched they stay for the session, so coming back costs nothing. */
  useEffect(() => {
    wantDuelModels(duelNear || duelInside || duelSeat !== null);
  }, [duelNear, duelInside, duelSeat]);
  const coarse = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(pointer: coarse)').matches
    : false;

  /* Who, if anyone, is already playing at the table. A seat that is free is not
   * a refusal: sitting down is how a member joins an open match. Two members
   * mid-round is a refusal, in the server's own words. */
  const tableBusy = useMemo(() => {
    const list = Array.isArray(duelSlots) ? duelSlots : [];
    const slot = list.find((s) => s && s.table === 0) || list[0];
    if (!slot || slot.open) return null;
    const myName = me ? me.display_name || me.username || '' : '';
    const holder = String(slot.holder || '');
    const names = holder.split('&').map((n) => n.trim()).filter(Boolean);
    if (myName && names.includes(myName)) return null;
    return holder || 'another pair';
  }, [duelSlots, me]);

  const sitDown = useCallback(() => {
    if (tableBusy) {
      setSeatNotice(`The table is taken by ${tableBusy}, who are playing. Come back when it is free.`);
      return;
    }
    setSeatNotice(null);
    const anchor = seatAnchor(0);
    goTo({ x: anchor.position[0], z: anchor.position[2] });
    setDuelSeat(0);
  }, [tableBusy, goTo]);

  /* One panel for the whole room, not one per view. Standing up used to unmount
   * the seated view's panel and mount the standing view's own, which closed the
   * duel socket and opened a second one at the worst possible moment: mid-match.
   * It also meant the standing panel never published the table state, so the
   * sit gate had nothing to refuse with. The room owns the socket now and hands
   * the same panel to both views. */
  const duelSession = useDuelSession({
    active: !film && (duelInside || duelSeat !== null),
    me,
    onMatch: setDuelMatch,
    onTables: setDuelSlots,
    onShot: setDuelShot,
    onSeat: () => setDuelSeat(0),
    onExit: () => {
      setDuelSeat(null);
      goTo({ x: DUEL_DOOR.mark.x, z: DUEL_DOOR.mark.z + 1.4 });
    },
  });
  const duelPanel = !film && (duelInside || duelSeat !== null) ? <DuelPanel session={duelSession} /> : null;

  useEffect(() => {
    if (!seatNotice) return undefined;
    const timer = setTimeout(() => setSeatNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [seatNotice]);

  /* near is "the seat is offered", inside is "you are in the room": the room
   * cannot be seen from the office camera, so being inside it opens its own
   * view rather than leaving the member looking at a wall. */
  const onDuelNear = useCallback((near, inside) => {
    setDuelNear(!!near);
    setDuelInside(!!inside);
  }, []);

  /* everybody on the floor, in one list: the seated sixteen in room order, then
   * anyone past the sixteenth desk standing on the corridor with a body of
   * their own. Rendering from the rows alone is what left those members with
   * no figure, no name tag, and nothing a click could move. */
  const cast = [];
  rows.forEach((row, ri) => row.members.forEach((m, ci) => cast.push({ m, ri, ci, seat: seats[m.id] })));
  (overflow || []).forEach((m, ci) => {
    if (spawns && spawns[m.id]) cast.push({ m, ri: 0, ci, seat: spawns[m.id], stand: true });
  });


  return (
    <>
          <Canvas
            /* a phone drawing this scene at 2x its own pixels is paying four
             * times the fill for detail nobody can see, and a soft shadow map
             * on a tile GPU is worse again: both are capped on a coarse
             * pointer, and the desktop keeps what it had */
            shadows={!coarse}
            dpr={coarse ? [1, 1.5] : sharp ? [1, 2] : 1}
            frameloop={paused || hidden ? 'never' : 'always'}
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
            {!film && duelSeat === null && <CameraRig view={view} focus={focus} meet={meetShot} resetToken={resetToken} controlsRef={controlsRef} span={span} crowdedRoom={crowded} editFocus={stage} posRef={posRef} fitToken={fitToken} />}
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
              {/* film mode draws no floor captions: the words for the padel
                  court and the pool are DOM inside the canvas and would print
                  straight over the clip */}
              <WorldLabels.Provider value={!film && !reading && !(size.w < 520 && view !== 'world')}>
                <World meetOpen={!!meeting} />
                {/* the film rig, only when the page was opened to film: it takes
                    the camera for the clip and puts it back. Never on in a
                    normal session - see DuelFilm.filmMode. */}
                {film && <DuelFilmRig />}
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
            {cast.map(({ m, ri, ci, seat, stand }) => {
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
                    place={me && m.id === me.id
                      ? places[m.id] || stage || walkTo || (stand ? seat : undefined)
                      : places[m.id] || (stand ? seat : undefined)}
                    dim={presenceKnown && !!online && !online.has(m.id)}
                    mic={meeting && meeting.people.includes(m.id) ? (mics[m.id] === 'open' ? 'open' : 'muted') : null}
                    level={levelOf(m.id)}
                    voiceUid={uidForMember(m.id)}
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
                    seated={!stand && !!seats[m.id]}
                    onSelfPos={onSelfPos}
                    faceCamera={!!(editing && me && m.id === me.id)}
                    onClick={me && m.id === me.id && onStartLookEdit && !editing && !fp ? onStartLookEdit : undefined}
                  />
                );
              })}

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
            <DuelNear me={me} posRef={posRef} onNear={onDuelNear} />
            <GreeterNear me={me} posRef={posRef} onNear={setGreeterNear} />
            {/* the way in, marked on the floor of the office's north door,
                because the room itself is behind that wall from this camera */}
            {!film && <DuelEntrance onEnter={() => goTo(DUEL_DOOR.inside)} />}
            {/* the room's theme: in the room and nowhere else, and never in film
                mode, because the clip is shot without music */}
            {!film && <DuelMusic me={me} posRef={posRef} />}

            <WalkSurface enabled={!!me && !editing && (!fp || deskSit)} onPick={goTo} />
            {!editing && <WalkMarker target={walkTo} />}

            <ContactShadows position={[0, 0.02, 0]} opacity={0.35} scale={HALF_W * 2 + 10} blur={2.4} far={6} />
          </Canvas>
      {!film && duelSeat === null && duelInside && (
        <DuelStandingView
          panel={duelPanel}
          onSit={sitDown}
          onLeave={() => goTo({ x: DUEL_DOOR.mark.x, z: DUEL_DOOR.mark.z + 1.4 })}
          greeterNear={greeterNear}
          onBrief={() => setBriefing(true)}
          /* skip hands the member straight to the table and tells the match so */
          onSkip={() => {
            announceChoice('skip');
            sitDown();
          }}
        />
      )}
      {/* the briefing takes the screen, the way the seat does: it is the room
          seen from in front of him, not a dialog over the office */}
      {!film && briefing && (
        <DuelGreeterView
          onClose={() => setBriefing(false)}
          onChoice={(choice) => {
            announceChoice(choice);
            if (choice === 'leave') goTo({ x: DUEL_DOOR.mark.x, z: DUEL_DOOR.mark.z + 1.4 });
          }}
          /* the member's own gender, off their record: he addresses a boy and a
             girl differently, and an unknown gender takes the masculine words */
          gender={me && me.avatar && typeof me.avatar === 'object' ? me.avatar.gender : null}
          /* the name he greets them by, off the same record the office draws
             name tags from */
          name={(me && (me.display_name || me.username)) || ''}
        />
      )}
      {!film && duelNear && duelSeat === null && !duelInside && (
        <div className="board-prompt duel-prompt">
          <button
            className="board-btn"
            onClick={sitDown}
          >
            Sit at the table
          </button>
        </div>
      )}
      {!film && seatNotice && (
        <div className="board-prompt duel-notice">{seatNotice}</div>
      )}
      {!film && briefingNotice && (
        <div className="board-prompt greeter-notice" dir="rtl">{briefingNotice}</div>
      )}
      {!film && duelSeat !== null && (
        <DuelSeatView
          seat={duelSeat}
          table={duelMatch && duelMatch.table !== undefined && duelMatch.table !== null ? duelMatch.table : 0}
          slots={duelSlots}
          over={!!duelMatch && duelMatch.phase === 'over'}
          shot={duelShot}
          panel={duelPanel}
          onStand={() => setDuelSeat(null)}
        />
      )}
    </>
  );
}
