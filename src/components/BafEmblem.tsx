import React from 'react';

interface BafEmblemProps {
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  title?: string;
}

export const BafEmblem: React.FC<BafEmblemProps> = ({
  className = 'w-20 h-20',
  onClick,
  title = 'Office Management Emblem',
}) => {
  const innerSvg = (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full drop-shadow-[0_6px_16px_rgba(0,0,0,0.45)]"
      aria-hidden="true"
    >
      {/* Outer Crown Crest */}
      <path
        d="M60 8 L65 20 L74 12 L71 24 L82 19 L74 29 H46 L38 19 L49 24 L46 12 L55 20 Z"
        fill="#CBD5E1"
        stroke="#475569"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Left & Right Laurel / Wing Feathers */}
      <path
        d="M16 40 C24 38, 34 40, 42 46 L40 53 C30 48, 21 48, 13 50 Z"
        fill="url(#goldWing)"
        stroke="#92400E"
        strokeWidth="1"
      />
      <path
        d="M12 52 C22 50, 32 52, 40 57 L39 63 C29 59, 20 59, 13 61 Z"
        fill="url(#goldWing)"
        stroke="#92400E"
        strokeWidth="1"
      />
      <path
        d="M16 63 C24 61, 33 63, 41 67 L40 73 C31 70, 23 70, 17 71 Z"
        fill="url(#goldWing)"
        stroke="#92400E"
        strokeWidth="1"
      />

      <path
        d="M104 40 C96 38, 86 40, 78 46 L80 53 C90 48, 99 48, 107 50 Z"
        fill="url(#goldWing)"
        stroke="#92400E"
        strokeWidth="1"
      />
      <path
        d="M108 52 C98 50, 88 52, 80 57 L81 63 C91 59, 100 59, 107 61 Z"
        fill="url(#goldWing)"
        stroke="#92400E"
        strokeWidth="1"
      />
      <path
        d="M104 63 C96 61, 87 63, 79 67 L80 73 C89 70, 97 70, 103 71 Z"
        fill="url(#goldWing)"
        stroke="#92400E"
        strokeWidth="1"
      />

      {/* Top Sky-Blue Arch */}
      <path
        d="M34 36 C44 27, 76 27, 86 36 L82 44 C73 37, 47 37, 38 44 Z"
        fill="#38BDF8"
        stroke="#0284C7"
        strokeWidth="1.2"
      />

      {/* Central Shield */}
      <path
        d="M37 42 H83 V66 C83 82, 60 95, 60 95 C60 95, 37 82, 37 66 Z"
        fill="#0F766E"
        stroke="#EAB308"
        strokeWidth="2.4"
      />

      {/* Crimson Roundel Disc */}
      <circle cx="60" cy="61" r="15" fill="#DC2626" stroke="#F59E0B" strokeWidth="1.5" />

      {/* Center Golden Eagle Silhouette */}
      <path
        d="M60 47 L63 54 L76 52 L66 61 L71 72 L60 66 L49 72 L54 61 L44 52 L57 54 Z"
        fill="url(#goldWing)"
        stroke="#78350F"
        strokeWidth="0.9"
        strokeLinejoin="round"
      />

      {/* Shield Stars */}
      <circle cx="44" cy="74" r="2" fill="#FDE047" />
      <circle cx="76" cy="74" r="2" fill="#FDE047" />
      <circle cx="60" cy="83" r="2" fill="#FDE047" />

      {/* Bottom Scroll Ribbon */}
      <path
        d="M27 89 C40 99, 80 99, 93 89 L96 97 C80 108, 40 108, 24 97 Z"
        fill="#0284C7"
        stroke="#BAE6FD"
        strokeWidth="1.1"
      />
      <path
        d="M42 96 H78"
        stroke="#FDE047"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeDasharray="2 3"
      />

      <defs>
        <linearGradient id="goldWing" x1="12" y1="38" x2="108" y2="75" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="50%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>
    </svg>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={title}
        className={`inline-flex items-center justify-center rounded-xl transition-transform duration-150 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 cursor-pointer select-none ${className}`}
      >
        {innerSvg}
      </button>
    );
  }

  return <div className={`inline-flex items-center justify-center select-none ${className}`}>{innerSvg}</div>;
};
