// Soft "clay" artwork for the empty intake view, drawn here so that nothing is fetched.

function Shades() {
  const radial = (id: string, light: string, dark: string) => (
    <radialGradient id={id} cx="0.3" cy="0.22" r="0.95">
      <stop offset="0" stopColor={light} />
      <stop offset="1" stopColor={dark} />
    </radialGradient>
  );
  return (
    <defs>
      {radial("hero-blue", "#a8c7fa", "#3b6fe0")}
      {radial("hero-red", "#f6aea9", "#dc4a3d")}
      {radial("hero-yellow", "#ffe29a", "#f2a60c")}
      {radial("hero-green", "#a8e0b7", "#2f9e57")}
      {radial("hero-paper", "#ffffff", "#e6ecf5")}
      <filter id="hero-lift" x="-40%" y="-40%" width="180%" height="190%">
        <feDropShadow
          dx="0"
          dy="9"
          stdDeviation="8"
          floodColor="#3c4043"
          floodOpacity="0.2"
        />
      </filter>
    </defs>
  );
}

function Slip() {
  return (
    <g transform="rotate(-6 180 112)" filter="url(#hero-lift)">
      <rect x="116" y="26" width="128" height="166" rx="22" fill="url(#hero-paper)" />
      <rect x="136" y="50" width="56" height="12" rx="6" fill="url(#hero-blue)" />
      <rect x="136" y="80" width="88" height="9" rx="4.5" fill="#cfd8e6" />
      <rect x="136" y="100" width="70" height="9" rx="4.5" fill="#cfd8e6" />
      <rect x="136" y="120" width="82" height="9" rx="4.5" fill="#cfd8e6" />
      <rect x="136" y="150" width="42" height="18" rx="9" fill="url(#hero-green)" />
      <path d="m148 159 5 5 9-10" fill="none" stroke="#fff" strokeWidth="3.5" />
    </g>
  );
}

function Capsule() {
  return (
    <g transform="rotate(34 66 70)" filter="url(#hero-lift)">
      <rect x="42" y="30" width="48" height="94" rx="24" fill="url(#hero-paper)" />
      <path d="M42 54a24 24 0 0 1 48 0v23H42Z" fill="url(#hero-red)" />
      <ellipse cx="55" cy="55" rx="6" ry="14" fill="#fff" opacity="0.45" />
    </g>
  );
}

function Lens() {
  return (
    <g filter="url(#hero-lift)">
      <rect
        x="283"
        y="98"
        width="18"
        height="52"
        rx="9"
        fill="url(#hero-yellow)"
        transform="rotate(-42 292 124)"
      />
      <circle cx="262" cy="86" r="36" fill="url(#hero-blue)" />
      <circle cx="262" cy="86" r="22" fill="url(#hero-paper)" />
      <ellipse cx="254" cy="77" rx="9" ry="6" fill="#fff" />
    </g>
  );
}

function Microphone() {
  return (
    <g filter="url(#hero-lift)">
      <circle cx="76" cy="164" r="31" fill="url(#hero-green)" />
      <rect x="68" y="145" width="16" height="27" rx="8" fill="#fff" />
      <path
        d="M61 163a15 15 0 0 0 30 0m-15 15v6"
        fill="none"
        stroke="#fff"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </g>
  );
}

export function HeroArt() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className="mx-auto h-auto w-full max-w-md"
      width="360"
      height="220"
      viewBox="0 0 360 220"
    >
      <Shades />
      <Slip />
      <Capsule />
      <Lens />
      <Microphone />
      <g filter="url(#hero-lift)">
        <circle cx="296" cy="174" r="21" fill="url(#hero-yellow)" />
        <path d="m285 185 22-22" stroke="#fff" strokeWidth="3" opacity="0.8" />
        <circle cx="318" cy="38" r="11" fill="url(#hero-red)" />
        <circle cx="34" cy="116" r="9" fill="url(#hero-yellow)" />
      </g>
    </svg>
  );
}
