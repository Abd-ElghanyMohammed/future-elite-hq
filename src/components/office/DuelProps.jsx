/*
 * DuelProps.jsx — the things on the duel table, built the way the members are.
 *
 * Procedural geometry from primitives, in code, in the office's own materials:
 * no Blender, no imported files, nothing downloaded. Every prop is a handful of
 * boxes, cylinders and cones at the size a hand would hold, and each one is
 * built to read from the far side of a dark table - a chunky silhouette, one
 * bright edge, and a colour that survives a single warm lamp. A shotgun that
 * only looks like a shotgun from ten centimetres away is a failure at the only
 * distance the game is played at.
 *
 * The props sit on the table by kind, at PROP_SPOTS, so the match layer places
 * them once and never has to think about where the gun goes.
 */

/* The office's own materials, plus the three the props need: gunmetal, brass
 * and shell red. Kept here rather than in palette.js because nothing else in
 * the office is made of them. */
const M = {
  gunmetal: '#3d434c',
  gunmetalLit: '#59616c',
  wood: '#5a4331',
  woodDark: '#3f2f22',
  brass: '#b08d57',
  shell: '#b4402f',
  paper: '#e6dfcd',
  glass: '#9fd0d8',
  steel: '#8b939c',
  dark: '#22262b',
  red: '#c0392b',
};

/* Where each prop stands on the table, in the table's own coordinates: the gun
 * in the middle, the items in two rows either side of it, the coin beside the
 * gun where a coin would be. */
export const PROP_SPOTS = {
  shotgun: { x: 0, z: 0, ry: 0 },
  coin: { x: 0.62, z: 0.12, ry: 0.4 },
  beer: { x: -0.62, z: -0.3, ry: 0 },
  cigarettes: { x: -0.6, z: 0.32, ry: 0.2 },
  glass: { x: 0.6, z: -0.34, ry: -0.3 },
  saw: { x: -0.18, z: 0.42, ry: 0.1 },
  adrenaline: { x: 0.34, z: 0.4, ry: -0.5 },
  phone: { x: -0.42, z: 0.02, ry: 0.15 },
  inverter: { x: 0.42, z: 0.02, ry: -0.15 },
  jammer: { x: 0.62, z: 0.34, ry: 0.5 },
};

const Box = ({ p, s, c, r }) => (
  <mesh position={p} rotation={r} castShadow receiveShadow>
    <boxGeometry args={s} />
    <meshLambertMaterial color={c} />
  </mesh>
);

const Cyl = ({ p, rt, rb, h, c, seg = 12, r }) => (
  <mesh position={p} rotation={r} castShadow receiveShadow>
    <cylinderGeometry args={[rt, rb, h, seg]} />
    <meshLambertMaterial color={c} />
  </mesh>
);

/* The shotgun, seen from across a table: a long barrel over a fat tube, a
 * squared receiver, a wooden stock and a pump with two ribs. Everything is
 * exaggerated in section so the silhouette holds at two and a half metres. */
export function Shotgun({ x = 0, z = 0, ry = 0, broken = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      {/* barrel and magazine tube */}
      <Cyl p={[0, 0.075, -0.42]} rt={0.028} rb={0.028} h={0.72} c={M.gunmetal} r={[Math.PI / 2, 0, 0]} />
      <Cyl p={[0, 0.035, -0.38]} rt={0.034} rb={0.034} h={0.6} c={M.gunmetalLit} r={[Math.PI / 2, 0, 0]} />
      {/* the muzzle, bright, so the far end reads */}
      <Cyl p={[0, 0.075, -0.79]} rt={0.038} rb={0.038} h={0.05} c={M.dark} r={[Math.PI / 2, 0, 0]} />
      {/* receiver */}
      <Box p={[0, 0.06, -0.02]} s={[0.12, 0.13, 0.26]} c={M.gunmetal} />
      <Box p={[0.07, 0.05, -0.02]} s={[0.02, 0.05, 0.14]} c={M.gunmetalLit} />
      {/* the pump */}
      <Box p={[0, 0.03, -0.36]} s={[0.1, 0.09, 0.2]} c={M.woodDark} />
      <Box p={[0, 0.085, -0.36]} s={[0.104, 0.012, 0.18]} c={M.wood} />
      {/* stock and grip */}
      <Box p={[0, 0.03, 0.24]} s={[0.1, 0.1, 0.28]} c={M.wood} />
      <Box p={[0, -0.02, 0.42]} s={[0.11, 0.16, 0.12]} c={M.woodDark} />
      {/* the break: the gun opens here when it is reloaded */}
      <group rotation={[broken * -0.5, 0, 0]} position={[0, 0.06, -0.16]}>
        <Cyl p={[0, 0.01, -0.28]} rt={0.026} rb={0.026} h={0.56} c={M.gunmetalLit} r={[Math.PI / 2, 0, 0]} />
      </group>
    </group>
  );
}

/* The handsaw: a plate blade with visible teeth, a brass back and a fat
 * wooden handle. The teeth are what makes it readable, so they are drawn. */
export function Saw({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Box p={[0, 0.02, -0.1]} s={[0.34, 0.012, 0.1]} c={M.steel} />
      {Array.from({ length: 12 }).map((_, i) => (
        <Box
          key={i}
          p={[-0.15 + i * 0.028, 0.012, -0.152]}
          s={[0.016, 0.016, 0.014]}
          c={M.steel}
        />
      ))}
      <Box p={[0, 0.032, -0.06]} s={[0.34, 0.012, 0.02]} c={M.brass} />
      <Box p={[0.2, 0.03, -0.1]} s={[0.1, 0.05, 0.055]} c={M.woodDark} />
      <Box p={[0.26, 0.03, -0.1]} s={[0.04, 0.06, 0.06]} c={M.wood} />
    </group>
  );
}

/* A beer can: a body, two rings and a tab. Short and fat so it is not mistaken
 * for the shotgun's barrel at distance. */
export function BeerCan({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Cyl p={[0, 0.075, 0]} rt={0.033} rb={0.033} h={0.13} c={M.shell} />
      <Cyl p={[0, 0.145, 0]} rt={0.03} rb={0.033} h={0.012} c={M.steel} />
      <Cyl p={[0, 0.006, 0]} rt={0.03} rb={0.033} h={0.012} c={M.steel} />
      <Box p={[0.012, 0.152, 0]} s={[0.026, 0.006, 0.012]} c={M.steel} />
    </group>
  );
}

/* A cigarette packet: a soft box with a lifted lid and one cigarette out of
 * it, so it reads as cigarettes and not as a bar of soap. */
export function CigarettePack({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Box p={[0, 0.035, 0]} s={[0.075, 0.07, 0.045]} c={M.paper} />
      <Box p={[0, 0.062, -0.024]} s={[0.075, 0.014, 0.02]} c={M.red} r={[-0.5, 0, 0]} />
      <Cyl p={[0.012, 0.082, 0.006]} rt={0.006} rb={0.006} h={0.05} c={M.paper} r={[0.25, 0, 0]} />
      <Cyl p={[0.012, 0.108, 0.013]} rt={0.0062} rb={0.0062} h={0.008} c={M.brass} r={[0.25, 0, 0]} />
    </group>
  );
}

/* The magnifying glass: a fat brass rim, a lens you can see through, and a
 * handle. The rim is thick on purpose - a thin ring vanishes at this light. */
export function Magnifier({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Cyl p={[0, 0.06, 0]} rt={0.055} rb={0.055} h={0.012} c={M.brass} r={[Math.PI / 2, 0, 0]} />
      <mesh position={[0, 0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.045, 0.045, 0.014, 16]} />
        <meshLambertMaterial color={M.glass} transparent opacity={0.45} />
      </mesh>
      <Cyl p={[0, 0.03, 0.085]} rt={0.011} rb={0.013} h={0.09} c={M.woodDark} r={[0.9, 0, 0]} />
    </group>
  );
}

/* Adrenaline: a syringe. Barrel, plunger, a red band at the dose and a bright
 * needle, which is the part that has to read at distance. */
export function Adrenaline({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Cyl p={[0, 0.03, 0]} rt={0.016} rb={0.016} h={0.15} c="#dfe6ea" r={[0, 0, Math.PI / 2]} />
      <Cyl p={[0, 0.03, 0]} rt={0.017} rb={0.017} h={0.03} c={M.shell} r={[0, 0, Math.PI / 2]} />
      <Cyl p={[-0.09, 0.03, 0]} rt={0.02} rb={0.02} h={0.02} c={M.steel} r={[0, 0, Math.PI / 2]} />
      <Cyl p={[-0.115, 0.03, 0]} rt={0.006} rb={0.006} h={0.04} c={M.steel} r={[0, 0, Math.PI / 2]} />
      <Cyl p={[0.088, 0.03, 0]} rt={0.0015} rb={0.0015} h={0.06} c={M.steel} r={[0, 0, Math.PI / 2]} />
      <Box p={[0.13, 0.03, 0]} s={[0.008, 0.05, 0.03]} c={M.paper} />
    </group>
  );
}

/* The burner phone: a fat slab with a screen and a keypad block, tilted so the
 * screen catches the lamp. */
export function BurnerPhone({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0.12]}>
      <Box p={[0, 0.012, 0]} s={[0.07, 0.024, 0.14]} c={M.dark} />
      <Box p={[0, 0.026, -0.035]} s={[0.05, 0.004, 0.05]} c="#7fb2c4" />
      {Array.from({ length: 6 }).map((_, i) => (
        <Box
          key={i}
          p={[-0.016 + (i % 3) * 0.016, 0.026, 0.02 + Math.floor(i / 3) * 0.018]}
          s={[0.012, 0.003, 0.012]}
          c={M.steel}
        />
      ))}
      <Cyl p={[0.026, 0.03, 0.06]} rt={0.004} rb={0.004} h={0.03} c={M.steel} />
    </group>
  );
}

/* The inverter: a chunky box with a lever and two lamps, one live-red and one
 * blank-white, because that is what it does to the chambered shell. */
export function Inverter({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Box p={[0, 0.03, 0]} s={[0.12, 0.06, 0.08]} c={M.gunmetal} />
      <Box p={[0, 0.062, 0]} s={[0.12, 0.006, 0.08]} c={M.gunmetalLit} />
      <mesh position={[0.03, 0.066, 0]} castShadow>
        <sphereGeometry args={[0.014, 10, 8]} />
        <meshLambertMaterial color={M.shell} />
      </mesh>
      <mesh position={[-0.03, 0.066, 0]} castShadow>
        <sphereGeometry args={[0.014, 10, 8]} />
        <meshLambertMaterial color={M.paper} />
      </mesh>
      <Cyl p={[0, 0.08, 0.01]} rt={0.006} rb={0.008} h={0.05} c={M.brass} r={[0.3, 0, 0]} />
      <Box p={[0, 0.1, 0.01]} s={[0.03, 0.012, 0.012]} c={M.brass} />
    </group>
  );
}

/* The jammer: a black box with an antenna and a grille, the one prop that is
 * obviously electronic. */
export function Jammer({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Box p={[0, 0.035, 0]} s={[0.11, 0.07, 0.09]} c="#1c1f24" />
      {Array.from({ length: 4 }).map((_, i) => (
        <Box key={i} p={[-0.03 + i * 0.02, 0.05, 0.046]} s={[0.008, 0.03, 0.004]} c={M.steel} />
      ))}
      <Cyl p={[0.035, 0.1, -0.02]} rt={0.003} rb={0.003} h={0.09} c={M.steel} r={[0.2, 0, 0]} />
      <mesh position={[0.035, 0.145, -0.028]}>
        <sphereGeometry args={[0.008, 8, 6]} />
        <meshLambertMaterial color={M.shell} />
      </mesh>
    </group>
  );
}

/* The coin: a thick brass disc with a raised face on each side, and a milled
 * edge drawn as a ring of small boxes. It is the one prop that moves, so it is
 * built to be seen spinning. */
export function Coin({ x = 0, z = 0, ry = 0, y = 0, spin = 0, flip = 0 }) {
  return (
    <group position={[x, y, z]} rotation={[flip, spin, 0]}>
      <Cyl p={[0, 0, 0]} rt={0.055} rb={0.055} h={0.012} c={M.brass} seg={20} />
      <Cyl p={[0, 0.008, 0]} rt={0.03} rb={0.03} h={0.004} c="#c9a469" seg={16} />
      <Cyl p={[0, -0.008, 0]} rt={0.03} rb={0.03} h={0.004} c="#97784a" seg={16} />
      {Array.from({ length: 16 }).map((_, i) => {
        const a = (i / 16) * Math.PI * 2;
        return (
          <Box
            key={i}
            p={[Math.cos(a) * 0.055, 0, Math.sin(a) * 0.055]}
            s={[0.008, 0.014, 0.008]}
            c="#9c7c4d"
            r={[0, -a, 0]}
          />
        );
      })}
    </group>
  );
}

/* Everything the game can put on the table, by the id duel.js uses for it. The
 * match layer asks for one by name and gets the right object, so a new item is
 * one entry here and one entry in the catalogue. */
export function PropFor({ kind, x = 0, z = 0, ry = 0, ...rest }) {
  switch (kind) {
    case 'shotgun': return <Shotgun x={x} z={z} ry={ry} {...rest} />;
    case 'saw': return <Saw x={x} z={z} ry={ry} />;
    case 'beer': return <BeerCan x={x} z={z} ry={ry} />;
    case 'cigarettes': return <CigarettePack x={x} z={z} ry={ry} />;
    case 'glass': return <Magnifier x={x} z={z} ry={ry} />;
    case 'adrenaline': return <Adrenaline x={x} z={z} ry={ry} />;
    case 'phone': return <BurnerPhone x={x} z={z} ry={ry} />;
    case 'inverter': return <Inverter x={x} z={z} ry={ry} />;
    case 'jammer': return <Jammer x={x} z={z} ry={ry} />;
    case 'coin': return <Coin x={x} z={z} ry={ry} {...rest} />;
    default: return null;
  }
}

/* The table as the game starts: the gun, the coin, and one of each item in its
 * spot. Everything is lifted to the table's top, which is the one thing that
 * cannot be left to the caller - a prop at y = 0 is a prop on the floor, and a
 * gun on the floor is the whole room reading wrong. */
export function DuelTableProps({ items = [], top = 0.75 }) {
  return (
    <group position={[0, top, 0]}>
      <group scale={0.82}>
        <PropFor kind="shotgun" {...PROP_SPOTS.shotgun} />
      </group>
      <PropFor kind="coin" {...PROP_SPOTS.coin} y={0.006} />
      {items.map((id) => {
        const spot = PROP_SPOTS[id];
        if (!spot) return null;
        return <PropFor key={id} kind={id} {...spot} />;
      })}
    </group>
  );
}

export default DuelTableProps;
