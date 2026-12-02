/**
 * Small illustrations for the 404, error, unable-to-load and offline pages, plus the faint
 * block-grid background they share. Pure SVG in theme colours; decorative (aria-hidden).
 */

/** Very faint hex lattice (like a network of cells), fading out from the centre. */
export function BlockGridBackground() {
  // Pointy-top hexagons, side 18px: tile is 31.18 wide (√3·18) and 54 tall (3·18).
  return (
    <svg className="err-grid" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="err-hex" width="31.18" height="54" patternUnits="userSpaceOnUse">
          <path d="M15.59 0L31.18 9V27L15.59 36L0 27V9Z M15.59 36V54 M0 27L-15.59 36 M31.18 27L46.77 36" className="err-hex" />
        </pattern>
        <radialGradient id="err-grid-fade" cx="50%" cy="45%" r="62%">
          <stop offset="0%" stopColor="#fff" stopOpacity="1" />
          <stop offset="100%" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <mask id="err-grid-mask">
          <rect width="100%" height="100%" fill="url(#err-grid-fade)" />
        </mask>
      </defs>
      <rect width="100%" height="100%" fill="url(#err-hex)" mask="url(#err-grid-mask)" />
    </svg>
  );
}

/**
 * Something went wrong: a cracked block. An isometric cube (one block of the chain) with a clean
 * fracture down its faces, a chipped-off shard and a small spark where it broke.
 */
export function CrackedBlockArt() {
  // Isometric cube: top (120,30), left (64,62), right (176,62), centre (120,94), bottom (120,158).
  // One fracture runs down the top face (T) and the front edge (F); both halves share it.
  const T = "120,30 126,46 114,60 124,76 120,94";
  const F = "126,110 115,124 123,140 120,158";
  return (
    <svg className="err-art err-art-block" viewBox="0 0 240 190" aria-hidden="true" focusable="false">
      <ellipse cx="123" cy="168" rx="64" ry="9" className="cb-shadow" />
      <g>
        <polygon points={`${T} 64,62`} className="cb-top" />
        <polygon points={`64,62 120,94 ${F} 64,126`} className="cb-left" />
        <path d="M78 87L104 102M78 101L96 111.5" className="cb-lines" />
      </g>
      <g className="cb-right-half">
        <polygon points={`${T} 176,62`} className="cb-top lit" />
        <polygon points={`176,62 120,94 ${F} 176,126`} className="cb-right" />
      </g>
      <polyline points={`${T} ${F}`} className="cb-crack" />
      <path d="M190 98L201 93L198 107Z" className="cb-shard" />
      <path d="M205 118L212 116L209 125Z" className="cb-shard small" />
      <path d="M140 10V26M132 18H148M135 13L145 23M145 13L135 23" className="cb-spark" />
    </svg>
  );
}

/** Unable to load: a chain of blocks with the middle link broken. */
export function BrokenChainArt() {
  return (
    <svg className="err-art" viewBox="0 0 240 160" aria-hidden="true" focusable="false">
      <rect x="20" y="58" width="52" height="44" rx="10" className="art-block" />
      <rect x="168" y="58" width="52" height="44" rx="10" className="art-block" />
      <rect x="96" y="58" width="48" height="44" rx="10" className="art-block missing" />
      <path d="M32 74H60M32 86H52" className="art-block-lines" />
      <path d="M180 74H208M180 86H200" className="art-block-lines" />
      {/* links */}
      <path d="M72 80H84" className="art-link" />
      <path d="M156 80H168" className="art-link" />
      {/* the break */}
      <path d="M84 80L90 74" className="art-link broken" />
      <path d="M156 80L150 86" className="art-link broken" />
      <circle cx="120" cy="80" r="11" className="art-question" />
      <path d="M116.5 77C116.5 74.5 118.2 73 120.3 73C122.4 73 124 74.4 124 76.4C124 79.6 120 79.4 120 82.4" className="art-question-mark" />
      <circle cx="120" cy="86.5" r="1.4" className="art-question-dot" />
      {/* falling bits */}
      <rect x="104" y="114" width="7" height="7" rx="2" className="art-bit" />
      <rect x="126" y="124" width="5" height="5" rx="1.5" className="art-bit" />
      <rect x="114" y="132" width="4" height="4" rx="1" className="art-bit" />
    </svg>
  );
}

/** Offline: two network nodes with the connection cut. */
export function OfflineArt() {
  return (
    <svg className="err-art" viewBox="0 0 240 160" aria-hidden="true" focusable="false">
      <path d="M58 80H104" className="art-link" />
      <path d="M136 80H182" className="art-link" />
      <path d="M108 70L132 90M132 70L108 90" className="art-cut" />
      <circle cx="44" cy="80" r="20" className="art-node" />
      <circle cx="196" cy="80" r="20" className="art-node dim" />
      <circle cx="44" cy="80" r="6" className="art-node-core" />
      <circle cx="196" cy="80" r="6" className="art-node-core dim" />
      {/* wifi arcs above the left node, the outer ones faded */}
      <path d="M32 46C39 40 49 40 56 46" className="art-wifi" />
      <path d="M24 38C36 28 52 28 64 38" className="art-wifi faded" />
      <path d="M16 30C33 16 55 16 72 30" className="art-wifi faded more" />
    </svg>
  );
}
