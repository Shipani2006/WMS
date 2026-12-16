import { useEffect, useState } from 'react';

/**
 * Home-screen animation: a loaded truck drives onto the weighbridge, brakes, the load cells settle, the
 * display counts up to the gross weight and turns green, then the truck pulls away.
 * Truck, wheels, suspension, smoke and lights are CSS-animated on one 14-second cycle; the number follows
 * the same cycle.
 */
const CYCLE = 14000;
const GROSS = 18460;

function weightAt(p) {
  if (p < 0.31) return 0;
  if (p < 0.44) {
    const k = (p - 0.31) / 0.13;
    const ease = 1 - (1 - k) ** 3;
    return Math.round(GROSS * ease + (k < 1 ? Math.sin(k * 28) * 170 * (1 - k) : 0));
  }
  if (p < 0.73) return GROSS;
  if (p < 0.78) return Math.round(GROSS * (1 - (p - 0.73) / 0.05));
  return 0;
}

const WHEELS = [56, 106, 256];

function Wheel({ cx }) {
  return (
    <g transform={`translate(${cx} 112)`}>
      <g className="wscene__wheel">
        <circle r="17.5" fill="#111317" />
        <circle r="17.5" fill="none" stroke="#2b2f37" strokeWidth="2.5" strokeDasharray="3 2.4" />
        <circle r="11" fill="url(#ws-rim)" stroke="#6d7684" strokeWidth="0.8" />
        <circle r="7" fill="#8c95a3" />
        {[0, 72, 144, 216, 288].map((a) => <circle key={a} cx={Math.cos((a * Math.PI) / 180) * 4.6} cy={Math.sin((a * Math.PI) / 180) * 4.6} r="1.1" fill="#3b424d" />)}
        <circle r="2" fill="#2f353f" />
      </g>
    </g>
  );
}

export default function WeighbridgeScene() {
  const [w, setW] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const t = setInterval(() => setW(weightAt(((performance.now() - start) % CYCLE) / CYCLE)), 50);
    return () => clearInterval(t);
  }, []);
  const stable = w === GROSS;

  return (
    <svg viewBox="0 0 900 340" preserveAspectRatio="xMidYMax meet" className="wscene" role="img" aria-label="A loaded truck being weighed on a weighbridge">
      <defs>
        <linearGradient id="ws-sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="340"><stop offset="0" stopColor="#8cc4f0" /><stop offset="0.7" stopColor="#d6ebfb" /><stop offset="1" stopColor="#f3f8ec" /></linearGradient>
        <radialGradient id="ws-sun" cx="0.82" cy="0.12" r="0.5"><stop offset="0" stopColor="#fff7d1" stopOpacity="0.95" /><stop offset="1" stopColor="#fff7d1" stopOpacity="0" /></radialGradient>
        <linearGradient id="ws-box" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbfcfe" /><stop offset="0.55" stopColor="#e6ebf2" /><stop offset="1" stopColor="#b9c3d1" /></linearGradient>
        <linearGradient id="ws-cab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a86d8" /><stop offset="0.5" stopColor="#2c62b3" /><stop offset="1" stopColor="#16356a" /></linearGradient>
        <linearGradient id="ws-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#bfe0f7" /><stop offset="0.5" stopColor="#6fa7d6" /><stop offset="1" stopColor="#2e5d8c" /></linearGradient>
        <linearGradient id="ws-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d9dee6" /><stop offset="0.5" stopColor="#9aa3b0" /><stop offset="1" stopColor="#5d6674" /></linearGradient>
        <linearGradient id="ws-deck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b8c0ca" /><stop offset="1" stopColor="#6c7581" /></linearGradient>
        <radialGradient id="ws-rim" cx="0.4" cy="0.35" r="0.8"><stop offset="0" stopColor="#f1f3f6" /><stop offset="1" stopColor="#7a838f" /></radialGradient>
        <linearGradient id="ws-road" gradientUnits="userSpaceOnUse" x1="0" y1="250" x2="0" y2="340"><stop offset="0" stopColor="#6a727e" /><stop offset="1" stopColor="#474d57" /></linearGradient>
        <radialGradient id="ws-brake" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor="#ff4a3d" stopOpacity="0.9" /><stop offset="1" stopColor="#ff4a3d" stopOpacity="0" /></radialGradient>
        <linearGradient id="ws-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff3b0" stopOpacity="0.55" /><stop offset="1" stopColor="#fff3b0" stopOpacity="0" /></linearGradient>
        <filter id="ws-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" />
          <feColorMatrix values="0 0 0 0 0.1  0 0 0 0 0.1  0 0 0 0 0.12  0 0 0 0.55 0" />
        </filter>
        <filter id="ws-blur"><feGaussianBlur stdDeviation="2.2" /></filter>
      </defs>

      {/* ---------- backdrop ---------- */}
      <rect x="-3000" y="-3000" width="6900" height="3340" fill="url(#ws-sky)" />
      <rect width="900" height="340" fill="url(#ws-sun)" />
      <g className="wscene__cloud wscene__cloud--a" fill="#fff" opacity="0.92" filter="url(#ws-blur)">
        <ellipse cx="150" cy="58" rx="52" ry="13" /><ellipse cx="184" cy="48" rx="34" ry="14" /><ellipse cx="116" cy="52" rx="28" ry="10" />
      </g>
      <g className="wscene__cloud wscene__cloud--b" fill="#fff" opacity="0.8" filter="url(#ws-blur)">
        <ellipse cx="560" cy="84" rx="44" ry="11" /><ellipse cx="590" cy="76" rx="28" ry="11" />
      </g>
      <g className="wscene__bird" fill="none" stroke="#4b5666" strokeWidth="1.4" strokeLinecap="round">
        <path d="M300 72 q5 -6 10 0 q5 -6 10 0" /><path d="M330 88 q4 -5 8 0 q4 -5 8 0" />
      </g>
      <path d="M0 222 Q110 168 230 206 T470 196 T700 204 T900 180 V252 H0Z" fill="#9db7a0" />
      <path d="M0 236 Q140 198 290 226 T560 216 T900 226 V252 H0Z" fill="#7da084" />
      {/* trees */}
      {[[40, 230], [76, 236], [820, 226], [858, 234], [610, 228]].map(([x, y]) => (
        <g key={x}><rect x={x - 2} y={y} width="4" height="20" fill="#5b4632" /><ellipse cx={x} cy={y - 8} rx="17" ry="22" fill="#3f7a4a" /><ellipse cx={x - 5} cy={y - 13} rx="9" ry="12" fill="#58996a" /></g>
      ))}
      {/* sheds */}
      <g>
        <rect x="96" y="178" width="174" height="74" fill="#b5c0cf" /><polygon points="96,178 183,150 270,178" fill="#9aa8bb" />
        <rect x="96" y="178" width="174" height="5" fill="#8794a8" />
        <rect x="118" y="204" width="46" height="48" fill="#6f7d92" />
        <g stroke="#5d6a7e" strokeWidth="1">{[0, 1, 2, 3, 4, 5].map((i) => <line key={i} x1="118" x2="164" y1={210 + i * 8} y2={210 + i * 8} />)}</g>
        <rect x="190" y="198" width="60" height="22" fill="#cdd6e2" stroke="#8794a8" />
      </g>
      {/* control cabin */}
      <g>
        <rect x="690" y="186" width="96" height="66" fill="#d9dee6" stroke="#8c97a8" />
        <rect x="684" y="180" width="108" height="9" fill="#5d6a7e" />
        <rect x="702" y="198" width="52" height="30" fill="#2b4663" /><rect x="702" y="198" width="52" height="30" fill="url(#ws-glass)" opacity="0.5" />
        <rect x="760" y="206" width="16" height="46" fill="#7c889b" />
        <rect x="706" y="218" width="20" height="8" fill="#ffd55a" opacity="0.85" />
        <text x="738" y="196" textAnchor="middle" fontSize="7" fontWeight="700" fill="#3d4959" fontFamily="Arial, sans-serif" letterSpacing="1">WEIGHBRIDGE</text>
      </g>
      {/* fence + pole */}
      <g stroke="#7b8594" strokeWidth="1.2">
        <line x1="0" y1="238" x2="96" y2="238" /><line x1="0" y1="246" x2="96" y2="246" />
        {Array.from({ length: 10 }, (_, i) => <line key={i} x1={6 + i * 10} y1="232" x2={6 + i * 10} y2="252" />)}
      </g>
      <rect x="652" y="148" width="4" height="104" fill="#6c7684" /><rect x="640" y="146" width="22" height="5" rx="2" fill="#4c5563" /><ellipse cx="642" cy="152" rx="5" ry="2" fill="#fff4b8" />

      {/* ---------- road + weighbridge ---------- */}
      <rect x="-3000" y="250" width="6900" height="2000" fill="url(#ws-road)" />
      <rect x="-3000" y="250" width="6900" height="2000" filter="url(#ws-grain)" opacity="0.45" />
      <rect x="-3000" y="250" width="6900" height="3" fill="#8b94a1" />
      <g stroke="#f1f1f1" strokeWidth="3" strokeDasharray="30 24" opacity="0.9"><line x1="-3000" y1="322" x2="3900" y2="322" /></g>
      <rect x="-3000" y="300" width="6900" height="2" fill="#363b44" opacity="0.5" />
      {/* pit frame */}
      <rect x="232" y="250" width="436" height="30" fill="#2d323a" />
      <rect x="232" y="250" width="436" height="3" fill="#8e97a4" />
      {/* steel deck */}
      <rect x="246" y="250" width="408" height="13" rx="2" fill="url(#ws-deck)" stroke="#4c5460" strokeWidth="0.8" />
      <g stroke="#5a626e" strokeWidth="1.3">{Array.from({ length: 20 }, (_, i) => <line key={i} x1={262 + i * 19.6} y1="250" x2={262 + i * 19.6} y2="263" />)}</g>
      <g stroke="#e9e9e9" strokeWidth="0.7" opacity="0.5">{Array.from({ length: 20 }, (_, i) => <line key={i} x1={263 + i * 19.6} y1="251" x2={263 + i * 19.6} y2="262" />)}</g>
      <rect x="246" y="263" width="408" height="5" fill="#242830" />
      {/* load cells */}
      {[266, 450, 626].map((x) => (
        <g key={x}><rect x={x} y="268" width="18" height="12" fill="#c8ced8" stroke="#6a737f" /><rect x={x + 3} y="271" width="12" height="3" fill="#e4e8ee" /></g>
      ))}
      {/* edge rails (yellow / black) */}
      <g>
        <rect x="246" y="244" width="408" height="3" fill="#f2b705" opacity="0" />
        <rect x="232" y="276" width="436" height="5" fill="#f2b705" />
        <g fill="#1f2328">{Array.from({ length: 27 }, (_, i) => <polygon key={i} points={`${232 + i * 16.2},276 ${239 + i * 16.2},276 ${233 + i * 16.2},281 ${226 + i * 16.2},281`} />)}</g>
      </g>
      {/* traffic cones */}
      {[[212, 'a'], [688, 'b']].map(([x, k]) => (
        <g key={k}><polygon points={`${x},238 ${x + 8},238 ${x + 12},252 ${x - 4},252`} fill="#f26a1f" /><rect x={x - 5} y="252" width="18" height="3" fill="#2b2f36" /><rect x={x + 0.5} y="243" width="7" height="2.4" fill="#fff" /></g>
      ))}

      {/* ---------- weight display gantry ---------- */}
      <g>
        <rect x="334" y="30" width="9" height="220" fill="url(#ws-steel)" /><rect x="557" y="30" width="9" height="220" fill="url(#ws-steel)" />
        <rect x="334" y="30" width="232" height="11" fill="url(#ws-steel)" />
        <rect x="368" y="43" width="164" height="68" rx="5" fill="#0f1217" stroke="#8a94a3" strokeWidth="3" />
        <rect x="372" y="47" width="156" height="60" rx="3" fill="#06080b" />
        <text x="450" y="62" textAnchor="middle" fontSize="9.5" fill="#8fa3bd" fontFamily="Arial, sans-serif" letterSpacing="2.4">GROSS WEIGHT</text>
        <text x="446" y="94" textAnchor="middle" fontSize="31" fontWeight="700" fontFamily="'Courier New', monospace" fill={stable ? '#37e05a' : '#ffb020'} style={{ filter: `drop-shadow(0 0 4px ${stable ? '#37e05a' : '#ffb020'})` }}>
          {w.toLocaleString('en-IN')}
        </text>
        <text x="522" y="102" textAnchor="end" fontSize="10" fill="#8fa3bd" fontFamily="Arial, sans-serif">kg</text>
        <circle cx="381" cy="55" r="3.5" fill={stable ? '#37e05a' : '#e8b020'} className="wscene__lamp" />
        <rect x="342" y="112" width="216" height="3" fill="#7c8696" opacity="0.5" />
      </g>

      {/* ---------- truck ---------- */}
      <g className="wscene__truck">
        <g transform="translate(0 121)">
          <ellipse cx="150" cy="134" rx="162" ry="6" fill="#000" opacity="0.28" />

          {/* everything above the axles rides on the suspension */}
          <g className="wscene__body">
            {/* container */}
            <rect x="0" y="0" width="212" height="98" rx="3" fill="url(#ws-box)" stroke="#7d8999" strokeWidth="1" />
            <rect x="0" y="0" width="212" height="14" fill="#2b5ea8" /><rect x="0" y="14" width="212" height="3" fill="#e07b39" />
            <g stroke="#b3bdcb" strokeWidth="1.2">{Array.from({ length: 18 }, (_, i) => <line key={i} x1={10 + i * 11.2} y1="19" x2={10 + i * 11.2} y2="94" />)}</g>
            <g stroke="#ffffff" strokeWidth="0.8" opacity="0.7">{Array.from({ length: 18 }, (_, i) => <line key={i} x1={11 + i * 11.2} y1="19" x2={11 + i * 11.2} y2="94" />)}</g>
            <rect x="0" y="94" width="212" height="4" fill="#8794a8" />
            <rect x="0" y="0" width="5" height="98" fill="#9aa6b6" /><rect x="207" y="0" width="5" height="98" fill="#9aa6b6" />
            <text x="106" y="60" textAnchor="middle" fontSize="21" fontWeight="800" fill="#2b5ea8" fontFamily="Arial, sans-serif" letterSpacing="2.5">CLARITAS</text>
            <text x="106" y="75" textAnchor="middle" fontSize="8" fill="#5f6b7d" fontFamily="Arial, sans-serif" letterSpacing="3.4">RECYCLERS</text>
            {/* reflective tape + rear lights */}
            <rect x="8" y="84" width="196" height="3" fill="#d6342b" opacity="0.85" />
            <rect x="-3" y="62" width="5" height="12" rx="1" fill="#b3261e" />
            <ellipse cx="-4" cy="68" rx="14" ry="14" fill="url(#ws-brake)" className="wscene__brake" />

            {/* chassis, fuel tank, air tank, mudflaps */}
            <rect x="-4" y="98" width="302" height="12" rx="2" fill="#262a31" />
            <rect x="-4" y="98" width="302" height="2.5" fill="#444b57" />
            <rect x="150" y="104" width="46" height="20" rx="9" fill="url(#ws-steel)" stroke="#59616d" />
            <rect x="130" y="106" width="14" height="13" rx="6" fill="url(#ws-steel)" stroke="#59616d" />
            <rect x="8" y="110" width="5" height="22" fill="#15181d" /><rect x="132" y="110" width="5" height="20" fill="#15181d" />
            <rect x="52" y="104" width="62" height="3" fill="#3a414c" />

            {/* cab */}
            <path d="M214 20 h44 q16 0 24 17 l13 25 v46 h-81 z" fill="url(#ws-cab)" stroke="#12295a" strokeWidth="1" />
            <path d="M214 20 h44 q16 0 24 17 l2 4 h-70z" fill="#fff" opacity="0.16" />
            <path d="M236 28 h21 q9 0 14 11 l8 17 h-43z" fill="url(#ws-glass)" stroke="#142f59" strokeWidth="1.6" />
            <path d="M241 31 l14 0 l-9 22 l-9 0z" fill="#fff" opacity="0.32" />
            <rect x="216" y="34" width="16" height="22" rx="2" fill="url(#ws-glass)" stroke="#142f59" strokeWidth="1.2" opacity="0.9" />
            <line x1="235" y1="29" x2="235" y2="86" stroke="#122b57" strokeWidth="1.2" />
            <rect x="238" y="62" width="10" height="3" rx="1.5" fill="#cfd8e6" />
            <rect x="214" y="58" width="82" height="3.5" fill="#122b57" opacity="0.55" />
            {/* grille, headlight, bumper */}
            <rect x="282" y="66" width="14" height="22" rx="1.5" fill="#1b2230" stroke="#0e1522" />
            <g stroke="#7d8aa0" strokeWidth="1">{[70, 74, 78, 82].map((y) => <line key={y} x1="283" x2="295" y1={y} y2={y} />)}</g>
            <rect x="286" y="52" width="12" height="9" rx="3" fill="#fff6c8" stroke="#6b6a52" /><rect x="289" y="54" width="6" height="4" rx="2" fill="#fffdf0" />
            <rect x="272" y="92" width="30" height="8" rx="3" fill="url(#ws-steel)" stroke="#4c5460" />
            <rect x="262" y="96" width="28" height="9" rx="1.5" fill="#f3f3f3" stroke="#555" /><text x="276" y="103.5" textAnchor="middle" fontSize="6.4" fontWeight="700" fill="#1a1a1a" fontFamily="Arial, sans-serif">MH 12 AB 4321</text>
            {/* step, mirror, exhaust stack, roof lights */}
            <rect x="238" y="96" width="26" height="4" fill="#9aa3b0" stroke="#4c5460" />
            <rect x="262" y="42" width="3" height="22" fill="#1b2230" /><rect x="264" y="40" width="9" height="16" rx="2" fill="#1b2230" />
            <rect x="209" y="-10" width="5" height="46" rx="2" fill="url(#ws-steel)" stroke="#4c5460" /><rect x="207" y="-13" width="9" height="4" rx="1" fill="#2c313a" />
            <rect x="232" y="16" width="38" height="4" rx="1" fill="#d6dce6" /><g fill="#ffb93d"><circle cx="238" cy="18" r="1.4" /><circle cx="246" cy="18" r="1.4" /><circle cx="254" cy="18" r="1.4" /><circle cx="262" cy="18" r="1.4" /></g>
            {/* headlight beam while rolling */}
            <polygon className="wscene__beam" points="298,56 380,40 380,92 298,60" fill="url(#ws-beam)" />
          </g>

          {/* exhaust smoke */}
          <g className="wscene__smoke">
            {[0, 1, 2, 3].map((i) => <circle key={i} className={`wscene__puff wscene__puff--${i}`} cx="211" cy="-14" r="5" fill="#8d96a3" />)}
          </g>

          {/* wheels stay on the road */}
          {WHEELS.map((cx) => <Wheel key={cx} cx={cx} />)}
          {/* dust kicked up at the rear axles while moving */}
          <g className="wscene__dust" fill="#c8c0b0">
            <circle className="wscene__d wscene__d--0" cx="40" cy="128" r="6" /><circle className="wscene__d wscene__d--1" cx="30" cy="127" r="5" /><circle className="wscene__d wscene__d--2" cx="22" cy="129" r="4" />
          </g>
        </g>
      </g>

    </svg>
  );
}
