/*
 * palette.js — the office's colours and the limits of its view.
 *
 * One place for the wood, the walls, the skirting and the ceiling, and for how
 * far the camera may zoom. Anything that draws part of the office reads them
 * from here, so a colour is never written twice.
 */
export const WOOD_A = '#e0c9a6';
export const WOOD_B = '#d6bd97';
export const WALL = '#f1ece2';
export const WALL_BAND = '#e2dbcd';
export const SKIRT = '#4a4640';
export const CEIL = '#efeae0';
export const SCALE_MAX = 2;
export const SCALE_MIN = 0.05;
export const POS_Y_MAX = 20;

/* the shell camera and the meeting-room opening */
export const ELEV = 35 * (Math.PI / 180);
export const CAM_R = 34;
export const ROOM_DOOR = 2.4;
