/*
 * OfficeHud.jsx — everything drawn over the office: the prompts an action
 * appears in, the desk screen, the table-tennis lobby and board, the look
 * editor and the meeting card.
 *
 * It is the shell's interface, not the office's: it owns no state and reads
 * nothing from the scene. It is given what to show and calls back when
 * something is pressed.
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
import OfficeScene from './OfficeScene.jsx';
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
import { meetingSeats, meetingRoomCentre, ROOMS } from '../../lib/meeting.js';
import { uidForMember } from '../../lib/voice.js';

export default function OfficeHud({
  board,
  boardPosts,
  boardUnread,
  deskSit,
  editLook,
  editing,
  fp,
  goTo,
  lookBusy,
  lookError,
  me,
  meeting,
  members,
  mySeat,
  nearBoard,
  nearDesk,
  nearTable,
  onBoardRead,
  onBoardWrite,
  onCancelLook,
  onLookChange,
  onOpenTasks,
  onSaveLook,
  reading,
  refreshTtResults,
  setDeskSit,
  setFocus,
  setFp,
  setMeetOff,
  setReadIndex,
  setReading,
  setResetToken,
  setTtInvite,
  setTtLobby,
  setTtMatch,
  setTtReading,
  setTtWaiting,
  setView,
  span,
  ttInvite,
  ttLoaded,
  ttLobby,
  ttMatch,
  ttReading,
  ttResults,
  ttResultsError,
  ttWaiting,
  view,
  walkHint,
}) {
  return (
    <>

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
    </>
  );
}
