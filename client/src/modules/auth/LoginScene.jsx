/**
 * Full-page animated scrap-yard scene behind the sign-in card: a truck drives over the weighbridge
 * past the godown while a crane lifts bales. Pure SVG + CSS, decorative only.
 */
export default function LoginScene() {
  return (
    <svg className="scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      {/* sky: faint grid + drifting clouds */}
      <g className="scene__grid">
        {Array.from({ length: 28 }, (_, i) => <line key={`v${i}`} x1={i * 60} y1="0" x2={i * 60} y2="860" />)}
        {Array.from({ length: 15 }, (_, i) => <line key={`h${i}`} x1="0" y1={i * 60} x2="1600" y2={i * 60} />)}
      </g>
      <g className="scene__cloud scene__cloud--a"><ellipse cx="260" cy="170" rx="70" ry="16" /><ellipse cx="300" cy="156" rx="44" ry="15" /></g>
      <g className="scene__cloud scene__cloud--b"><ellipse cx="1180" cy="260" rx="84" ry="17" /><ellipse cx="1230" cy="244" rx="50" ry="15" /></g>
      <g className="scene__cloud scene__cloud--a"><ellipse cx="760" cy="90" rx="60" ry="13" /><ellipse cx="795" cy="79" rx="36" ry="12" /></g>

      <g transform="translate(110 250) scale(1.3)">
        {/* road + weighbridge */}
        <rect x="-600" y="470" width="1800" height="150" className="scene__road" />
        <line x1="-600" y1="493" x2="1200" y2="493" className="scene__lane" />

        {/* godown */}
        <g className="scene__godown">
          <polygon points="40,330 160,285 280,330" className="scene__roof" />
          <rect x="40" y="330" width="240" height="140" className="scene__wall" />
          <rect x="62" y="372" width="62" height="98" className="scene__door" />
          <rect x="140" y="372" width="62" height="98" className="scene__door" />
          <rect x="218" y="352" width="44" height="26" className="scene__window" />
          <text x="160" y="322" className="scene__sign" textAnchor="middle">GODOWN</text>
        </g>

        {/* bale stack + crane lifting a bale */}
        <g className="scene__bales">
          <rect x="320" y="430" width="52" height="40" />
          <rect x="374" y="430" width="52" height="40" />
          <rect x="347" y="390" width="52" height="40" />
          <g className="scene__strap"><line x1="320" y1="450" x2="426" y2="450" /><line x1="347" y1="410" x2="399" y2="410" /></g>
        </g>
        <g className="scene__crane">
          <rect x="470" y="300" width="8" height="170" className="scene__mast" />
          <rect x="400" y="296" width="150" height="8" className="scene__mast" />
          <g className="scene__hook">
            <line x1="430" y1="304" x2="430" y2="350" className="scene__cable" />
            <rect x="406" y="350" width="48" height="36" className="scene__lift" />
          </g>
        </g>

        <g className="scene__bridge">
          <rect x="205" y="466" width="190" height="10" className="scene__plate" />
          <rect x="520" y="440" width="60" height="26" rx="3" className="scene__panel" />
          <text x="550" y="458" textAnchor="middle" className="scene__digits">12.4 t</text>
        </g>

        {/* truck */}
        <g className="scene__truck">
          <g className="scene__bounce">
            <rect x="0" y="428" width="104" height="48" rx="3" className="scene__cargo" />
            <rect x="6" y="436" width="92" height="6" className="scene__cargo-stripe" />
            <path d="M106 448 h30 l16 18 v10 h-46 z" className="scene__cab" />
            <path d="M112 452 h20 l10 12 h-30 z" className="scene__glass" />
            <circle cx="146" cy="470" r="3" className="scene__light" />
          </g>
          <g className="scene__wheel" style={{ transformOrigin: '28px 480px' }}><circle cx="28" cy="480" r="11" /><line x1="28" y1="472" x2="28" y2="488" /><line x1="20" y1="480" x2="36" y2="480" /></g>
          <g className="scene__wheel" style={{ transformOrigin: '60px 480px' }}><circle cx="60" cy="480" r="11" /><line x1="60" y1="472" x2="60" y2="488" /><line x1="52" y1="480" x2="68" y2="480" /></g>
          <g className="scene__wheel" style={{ transformOrigin: '128px 480px' }}><circle cx="128" cy="480" r="11" /><line x1="128" y1="472" x2="128" y2="488" /><line x1="120" y1="480" x2="136" y2="480" /></g>
        </g>
      </g>
    </svg>
  );
}

