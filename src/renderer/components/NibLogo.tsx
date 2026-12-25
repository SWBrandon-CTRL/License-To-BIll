import React from 'react';

interface NibLogoProps {
  className?: string;
}

export const NibLogo: React.FC<NibLogoProps> = ({ className = 'w-9 h-9' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    fill="none"
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="ltbBg" x1="64" y1="32" x2="448" y2="480" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1B2027" />
        <stop offset="100%" stopColor="#0B0D10" />
      </linearGradient>
      <linearGradient id="ltbGold" x1="170" y1="90" x2="342" y2="380" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#E6CB78" />
        <stop offset="52%" stopColor="#C9A84C" />
        <stop offset="100%" stopColor="#9A7A2B" />
      </linearGradient>
      <linearGradient id="ltbSilver" x1="184" y1="376" x2="328" y2="416" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#CDD5DA" />
        <stop offset="50%" stopColor="#A7B1B7" />
        <stop offset="100%" stopColor="#7C868E" />
      </linearGradient>
    </defs>
    <rect
      x="20"
      y="20"
      width="472"
      height="472"
      rx="108"
      fill="url(#ltbBg)"
      stroke="#A7B1B7"
      strokeOpacity="0.28"
      strokeWidth="8"
    />
    <rect
      x="42"
      y="42"
      width="428"
      height="428"
      rx="88"
      stroke="#C9A84C"
      strokeOpacity="0.2"
      strokeWidth="3"
    />
    <path d="M256 88 L352 260 L306 360 L206 360 L160 260 Z" fill="url(#ltbGold)" />
    <rect x="249" y="92" width="14" height="162" fill="#0F1114" />
    <circle
      cx="256"
      cy="260"
      r="22"
      fill="#0F1114"
      stroke="#A7B1B7"
      strokeOpacity="0.5"
      strokeWidth="5"
    />
    <rect x="194" y="378" width="124" height="34" rx="12" fill="url(#ltbSilver)" />
  </svg>
);
