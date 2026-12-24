/*
 * Icon.jsx — the small line icons the top menu and the room controls use.
 *
 * One path set, drawn at 24x24 with a 1.8 stroke so a button reads as a symbol
 * before it reads as a word. Every icon is decorative: the button that holds it
 * carries the accessible name.
 */

const PATHS = {
  menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  admin: ['M12 3l7 3v5.5c0 4.3-2.9 7.7-7 9.5-4.1-1.8-7-5.2-7-9.5V6l7-3z', 'M9 12l2.2 2.2L15.5 10'],
  sound: ['M4 9.5h3.5L12 6v12l-4.5-3.5H4z', 'M15.5 9a4.2 4.2 0 010 6', 'M18 6.6a7.5 7.5 0 010 10.8'],
  mute: ['M4 9.5h3.5L12 6v12l-4.5-3.5H4z', 'M16 9.5l4.5 5', 'M20.5 9.5l-4.5 5'],
  panel: ['M3.5 5.5h17v13h-17z', 'M9.5 5.5v13'],
  board: ['M3.5 5.5h17v13h-17z', 'M9.2 5.5v13', 'M14.8 5.5v13'],
  look: ['M9 4.5l3 1.7 3-1.7 3 2.6-1.7 2.7-1.3-1v9.7H9v-9.7l-1.3 1L6 6.6z'],
  profile: ['M12 4.6a3.6 3.6 0 100 7.2 3.6 3.6 0 000-7.2z', 'M4.8 19.4c.7-3.3 3.7-5.6 7.2-5.6s6.5 2.3 7.2 5.6'],
  settings: ['M4 7h9', 'M17 7h3', 'M4 17h3', 'M11 17h9', 'M15 7a2 2 0 11-4 0 2 2 0 014 0z', 'M9 17a2 2 0 11-4 0 2 2 0 014 0z'],
  signout: ['M14.5 4.5h4.5v15h-4.5', 'M10 8l4 4-4 4', 'M14 12H3.5'],
};

export default function Icon({ name, size = 18 }) {
  const paths = PATHS[name];
  if (!paths) return null;
  return (
    <svg
      className="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
