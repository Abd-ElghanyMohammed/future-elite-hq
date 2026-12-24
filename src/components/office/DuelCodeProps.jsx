/*
 * DuelCodeProps.jsx - every prop built out of boxes and cylinders in code.
 *
 * These are the fallbacks and the pieces that never had a model: the table has
 * to read as a laid-out table before a single GLB has finished downloading, and
 * a few of the props the clip shows have no file at all. Plain geometry, no
 * textures, sized from the same measurements the models were made to.
 */
import * as THREE from 'three';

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
  note: '#8d9c86',
  noteBand: '#d8d2bc',
  case: '#2c2f33',
  wood: '#6b5233',
  woodDark: '#4a3a24',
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

/* The shotgun, built to be recognised in one glance from the far side of a dark
 * table. It was one pale cylinder with a block under it, which read as a mop -
 * and it is the object the whole game is named after.
 *
 * So it is a real 12-gauge pump's silhouette in primitives: two stacked tubes
 * with the barrel longer than the magazine, an open muzzle, a wooden pump forend
 * with ribs, a squared receiver with a step where the barrel meets it, a trigger
 * guard with a trigger inside it, and a stock with a drop and a butt plate.
 * Overall it is about four times as long as the receiver is tall, because a
 * stubby gun reads as a tool.
 *
 * The metal is a dark standard material so the lamp picks an edge out of it, and
 * the wood is warmer and darker than the table it lies on, so the gun separates
 * from the felt instead of blending into it. */
export function Shotgun({ x = 0, z = 0, ry = 0, broken = 0 }) {
  const metal = { color: '#242932', metalness: 0.85, roughness: 0.34 };
  const metalLit = { color: '#39414d', metalness: 0.8, roughness: 0.4 };
  const wood = { color: '#4a2c19', metalness: 0.05, roughness: 0.72 };
  const woodDark = { color: '#37200f', metalness: 0.05, roughness: 0.8 };
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      {/* barrel: long, thin, and the top of the two stacked tubes */}
      <mesh position={[0, 0.118, -0.2]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.019, 0.019, 0.46, 12]} />
        <meshStandardMaterial {...metal} />
      </mesh>
      {/* the muzzle: a bright ring with a dark hole, so the far end reads as open */}
      <mesh position={[0, 0.118, -0.428]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.021, 0.006, 8, 14]} />
        <meshStandardMaterial color="#5c6672" metalness={0.9} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.118, -0.431]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.017, 0.017, 0.004, 12]} />
        <meshBasicMaterial color="#07080a" />
      </mesh>
      {/* magazine tube: under the barrel and shorter, so there are two tubes */}
      <mesh position={[0, 0.074, -0.17]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.024, 0.024, 0.38, 12]} />
        <meshStandardMaterial {...metalLit} />
      </mesh>
      {/* the pump forend, ribbed, wrapped round the magazine tube */}
      <mesh position={[0, 0.072, -0.26]} castShadow receiveShadow>
        <boxGeometry args={[0.062, 0.075, 0.17]} />
        <meshStandardMaterial {...wood} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={`rib${i}`} position={[0, 0.072, -0.325 + i * 0.043]}>
          <boxGeometry args={[0.068, 0.08, 0.008]} />
          <meshStandardMaterial {...woodDark} />
        </mesh>
      ))}
      {/* receiver: squared, with a step where the barrel meets it */}
      <mesh position={[0, 0.085, 0.055]} castShadow receiveShadow>
        <boxGeometry args={[0.085, 0.135, 0.19]} />
        <meshStandardMaterial {...metal} />
      </mesh>
      <mesh position={[0, 0.128, 0.008]} castShadow>
        <boxGeometry args={[0.072, 0.05, 0.1]} />
        <meshStandardMaterial {...metalLit} />
      </mesh>
      {/* trigger guard and the trigger inside it */}
      <mesh position={[0, 0.028, 0.055]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[0.033, 0.006, 8, 14, Math.PI]} />
        <meshStandardMaterial {...metalLit} />
      </mesh>
      <mesh position={[0, 0.038, 0.052]} rotation={[0.35, 0, 0]}>
        <boxGeometry args={[0.008, 0.032, 0.01]} />
        <meshStandardMaterial color="#5c6672" metalness={0.9} roughness={0.3} />
      </mesh>
      {/* stock: a drop, then a butt plate rather than a square block */}
      <mesh position={[0, 0.062, 0.2]} rotation={[0.12, 0, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.072, 0.105, 0.22]} />
        <meshStandardMaterial {...wood} />
      </mesh>
      <mesh position={[0, 0.028, 0.36]} rotation={[0.2, 0, 0]} castShadow>
        <boxGeometry args={[0.078, 0.125, 0.16]} />
        <meshStandardMaterial {...wood} />
      </mesh>
      <mesh position={[0, 0.012, 0.447]} rotation={[0.2, 0, 0]} castShadow>
        <boxGeometry args={[0.082, 0.135, 0.018]} />
        <meshStandardMaterial {...woodDark} />
      </mesh>
      {/* the break: the gun opens here when it is reloaded */}
      <group rotation={[broken * -0.5, 0, 0]} position={[0, 0.1, -0.02]}>
        <mesh position={[0, 0, -0.06]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.023, 0.023, 0.12, 10]} />
          <meshStandardMaterial {...metalLit} />
        </mesh>
      </group>
    </group>
  );
}

/* The handsaw: a plate blade with visible teeth, a brass back and a fat
 * wooden handle. The teeth are what makes it readable, so they are drawn. */
export function Saw({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Box p={[0, 0.008, -0.1]} s={[0.34, 0.012, 0.1]} c={M.steel} />
      {Array.from({ length: 12 }).map((_, i) => (
        <Box
          key={i}
          p={[-0.15 + i * 0.028, 0.005, -0.152]}
          s={[0.016, 0.016, 0.014]}
          c={M.steel}
        />
      ))}
      <Box p={[0, 0.02, -0.06]} s={[0.34, 0.012, 0.02]} c={M.brass} />
      <Box p={[0.2, 0.025, -0.1]} s={[0.1, 0.05, 0.055]} c="#7d2b21" />
      <Box p={[0.26, 0.03, -0.1]} s={[0.04, 0.06, 0.06]} c="#962f22" />
    </group>
  );
}

/* A beer can: a body, a dark printed label with a star on it, two rims and a
 * tab. The label is what makes it a can and not a tin at table distance. */
export function BeerCan({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <mesh position={[0, 0.075, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.033, 0.033, 0.13, 14]} />
        <meshStandardMaterial color="#8d9aa4" metalness={0.75} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.072, 0]}>
        <cylinderGeometry args={[0.0335, 0.0335, 0.075, 14]} />
        <meshStandardMaterial color="#1b1f24" metalness={0.2} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.075, 0.034]} rotation={[0, 0, Math.PI / 4]}>
        <boxGeometry args={[0.016, 0.016, 0.004]} />
        <meshStandardMaterial color="#c9a469" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.145, 0]}>
        <cylinderGeometry args={[0.03, 0.033, 0.012, 14]} />
        <meshStandardMaterial color="#b9c2c9" metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh position={[0, 0.006, 0]}>
        <cylinderGeometry args={[0.03, 0.033, 0.012, 14]} />
        <meshStandardMaterial color="#b9c2c9" metalness={0.85} roughness={0.28} />
      </mesh>
      <mesh position={[0.012, 0.152, 0]}>
        <boxGeometry args={[0.026, 0.005, 0.012]} />
        <meshStandardMaterial color="#d3dade" metalness={0.9} roughness={0.25} />
      </mesh>
    </group>
  );
}

/* A small bottle of pills: an amber body, a white cap and a paper label. */
export function PillBottle({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <mesh position={[0, 0.045, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.026, 0.028, 0.09, 12]} />
        <meshStandardMaterial color="#a2632c" metalness={0.1} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0.045, 0]}>
        <cylinderGeometry args={[0.0265, 0.0265, 0.045, 12]} />
        <meshStandardMaterial color="#e8e2d0" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.098, 0]} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.018, 12]} />
        <meshStandardMaterial color="#f2f2ef" roughness={0.5} />
      </mesh>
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
      <Cyl p={[0, 0.007, 0]} rt={0.055} rb={0.055} h={0.012} c={M.brass} r={[Math.PI / 2, 0, 0]} />
      <mesh position={[0, 0.007, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.045, 0.045, 0.014, 16]} />
        <meshLambertMaterial color={M.glass} transparent opacity={0.45} />
      </mesh>
      <Cyl p={[0, 0.008, 0.085]} rt={0.011} rb={0.013} h={0.09} c={M.woodDark} r={[1.47, 0, 0]} />
    </group>
  );
}

/* Adrenaline: a syringe. Barrel, plunger, a red band at the dose and a bright
 * needle, which is the part that has to read at distance. */
export function Adrenaline({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Cyl p={[0, 0.017, 0]} rt={0.016} rb={0.016} h={0.15} c="#dfe6ea" r={[0, 0, Math.PI / 2]} />
      <Cyl p={[0, 0.017, 0]} rt={0.017} rb={0.017} h={0.03} c={M.shell} r={[0, 0, Math.PI / 2]} />
      <Cyl p={[-0.09, 0.02, 0]} rt={0.02} rb={0.02} h={0.02} c={M.steel} r={[0, 0, Math.PI / 2]} />
      <Cyl p={[-0.115, 0.02, 0]} rt={0.006} rb={0.006} h={0.04} c={M.steel} r={[0, 0, Math.PI / 2]} />
      <Cyl p={[0.088, 0.005, 0]} rt={0.0015} rb={0.0015} h={0.06} c={M.steel} r={[0, 0, Math.PI / 2]} />
      <Box p={[0.13, 0.025, 0]} s={[0.008, 0.05, 0.03]} c={M.paper} />
    </group>
  );
}

/* The burner phone: a fat slab with a screen and a keypad block, tilted so the
 * screen catches the lamp. */
export function BurnerPhone({ x = 0, z = 0, ry = 0 }) {
  return (
    <group position={[x, 0.006, z]} rotation={[0, ry, 0.12]}>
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
/* The cuffs: two rings and a short chain, flat on the felt. There is a model
 * for a pair; this is what both pairs fall back to before it lands. */
export function Cuffs({ x = 0, z = 0, ry = 0, scale = 1 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]} scale={scale}>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.062, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.045, 0.011, 8, 18]} />
          <meshStandardMaterial color="#6d7178" roughness={0.42} metalness={0.7} />
        </mesh>
      ))}
      {[0, 0.03, 0.06].map((dx, i) => (
        <mesh key={i} position={[dx - 0.015, 0.012, 0.004]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.009, 0.004, 6, 10]} />
          <meshStandardMaterial color="#5d6168" roughness={0.5} metalness={0.65} />
        </mesh>
      ))}
    </group>
  );
}

/* The item case: a crate with rows of small models, at the far right corner. */
export function ItemCase({ x = 0, z = 0, ry = 0 }) {
  const rows = [0, 1, 2];
  const cols = [0, 1, 2, 3];
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <mesh position={[0, 0.055, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.34, 0.11, 0.24]} />
        <meshStandardMaterial color="#3a2a1d" roughness={0.85} metalness={0.05} />
      </mesh>
      <mesh position={[0, 0.112, 0]} castShadow>
        <boxGeometry args={[0.36, 0.012, 0.26]} />
        <meshStandardMaterial color="#4a3625" roughness={0.7} />
      </mesh>
      {rows.map((r) => cols.map((c) => (
        <mesh key={`${r}-${c}`} position={[-0.12 + c * 0.08, 0.135, -0.07 + r * 0.07]} castShadow>
          <boxGeometry args={[0.045, 0.035, 0.045]} />
          <meshStandardMaterial color={r % 2 ? '#8a6a45' : '#6c7a6a'} roughness={0.8} />
        </mesh>
      )))}
    </group>
  );
}

/* The cash case on its trolley: what the match ends on.
 *
 * An open briefcase packed with bundles of notes, standing on a small wooden
 * trolley with wheels. There is no model for it, so it is boxes: a case is a box
 * with a lid, a bundle is a box with a band round it, and the trolley is a plank
 * on four legs with two wheels at the front.
 */
export function CashCase({ x = 0, z = 0, ry = 0 }) {
  const notes = [];
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      notes.push(
        <group key={`${row}-${col}`} position={[-0.12 + col * 0.12, 0.62 + row * 0.055, -0.08 + row * 0.16]}>
          <Box p={[0, 0, 0]} s={[0.1, 0.05, 0.14]} c={M.note} />
          <Box p={[0, 0.002, 0]} s={[0.104, 0.052, 0.026]} c={M.noteBand} />
        </group>,
      );
    }
  }
  return (
    <group position={[x, 0, z]} rotation={[0, ry, 0]}>
      <Box p={[0, 0.44, 0]} s={[0.62, 0.035, 0.42]} c={M.wood} />
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
        <Box key={i} p={[sx * 0.27, 0.22, sz * 0.17]} s={[0.045, 0.42, 0.045]} c={M.woodDark} />
      ))}
      {[-1, 1].map((sx) => (
        <Cyl key={`wheel${sx}`} p={[sx * 0.27, 0.06, 0.17]} rt={0.06} rb={0.06} h={0.035} c={M.dark} r={[Math.PI / 2, 0, 0]} />
      ))}
      <Box p={[0, 0.53, 0]} s={[0.44, 0.16, 0.34]} c={M.case} />
      <group position={[0, 0.61, -0.17]} rotation={[-1.15, 0, 0]}>
        <Box p={[0, 0, -0.09]} s={[0.44, 0.035, 0.2]} c={M.case} />
      </group>
      <Box p={[0, 0.61, 0.185]} s={[0.14, 0.03, 0.03]} c={M.steel} />
      {notes}
    </group>
  );
}

export function CodeProp({ kind, x = 0, z = 0, ry = 0, ...rest }) {
  switch (kind) {
    /* the code gun is 0.9 m long and its butt plate hangs 5.6 cm below its own
       origin, so it is scaled and lifted to rest on the felt the way the model
       does; the model itself needs neither */
    case 'shotgun': return (
      <group scale={0.85} position={[0, 0.05, 0]}>
        <Shotgun x={x} z={z} ry={ry} {...rest} />
      </group>
    );
    case 'saw': return <Saw x={x} z={z} ry={ry} />;
    case 'beer': return <BeerCan x={x} z={z} ry={ry} />;
    case 'beer2': return <BeerCan x={x} z={z} ry={ry} />;
    case 'beer3': return <BeerCan x={x} z={z} ry={ry} />;
    case 'cuffs': return <Cuffs x={x} z={z} ry={ry} />;
    case 'cuffs2': return <Cuffs x={x} z={z} ry={ry} scale={1.2} />;
    case 'itemcase': return <ItemCase x={x} z={z} ry={ry} />;
    case 'pills': return <PillBottle x={x} z={z} ry={ry} />;
    case 'cigarettes': return <CigarettePack x={x} z={z} ry={ry} />;
    case 'glass': return <Magnifier x={x} z={z} ry={ry} />;
    case 'adrenaline': return <Adrenaline x={x} z={z} ry={ry} />;
    case 'phone': return <BurnerPhone x={x} z={z} ry={ry} />;
    case 'inverter': return <Inverter x={x} z={z} ry={ry} />;
    case 'jammer': return <Jammer x={x} z={z} ry={ry} />;
    case 'coin': return <Coin x={x} z={z} ry={ry} {...rest} />;
    /* the shells and the counter arrived as models only: there is no primitive
       version of either, and a wrong box is worse than a gap */
    default: return null;
  }
}

