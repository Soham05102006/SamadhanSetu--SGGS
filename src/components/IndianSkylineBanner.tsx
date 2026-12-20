import React from "react";
import {
  Activity,
  Award,
  FileText,
  ShieldCheck,
  Users,
} from "lucide-react";

const FEATURE_ITEMS = [
  { label: "File Grievance", icon: FileText },
  { label: "AI Verification", icon: ShieldCheck },
  { label: "Real-time Tracking", icon: Activity },
  { label: "Transparent Redressal", icon: Award },
  { label: "Community Impact", icon: Users },
] as const;

export function IndianSkylineBanner() {
  return (
    <section
      aria-label="Indian civic heritage and SamadhanSetu platform pillars"
      className="relative w-full overflow-hidden pt-6 pb-8 bg-gradient-to-b from-transparent to-[#FAEFE4]"
    >
      {/* Full-width Flat-Vector Indian Architectural Skyline (~250px tall) */}
      <div className="relative w-full max-w-[1440px] mx-auto">
        <svg
          viewBox="0 0 1440 250"
          className="w-full h-[180px] sm:h-[220px] lg:h-[250px] block"
          preserveAspectRatio="xMidYMax slice"
          role="img"
          aria-label="Flat vector illustration of iconic Indian architectural landmarks"
        >
          {/* Soft warm sky glow */}
          <defs>
            <linearGradient id="skylineGlow" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FDF8F3" stopOpacity="0" />
              <stop offset="100%" stopColor="#F7ECDF" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          <rect x="0" y="0" width="1440" height="250" fill="url(#skylineGlow)" />

          {/* Distant subtle birds */}
          <path d="M 380 48 Q 386 43 392 48 Q 398 43 404 48" fill="none" stroke="#7A7068" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M 416 60 Q 420 56 424 60 Q 428 56 432 60" fill="none" stroke="#7A7068" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 1030 44 Q 1036 39 1042 44 Q 1048 39 1054 44" fill="none" stroke="#7A7068" strokeWidth="1.5" strokeLinecap="round" />

          {/* 1. Gateway of India (Left) */}
          <g transform="translate(36, 92)">
            <rect x="10" y="34" width="110" height="106" fill="#D9B98A" />
            <rect x="4" y="28" width="122" height="8" rx="2" fill="#C8553D" />
            <path d="M 46 140 V 80 C 46 62, 84 62, 84 80 V 140 Z" fill="#F3E9D8" />
            <path d="M 18 140 V 100 C 18 90, 36 90, 36 100 V 140 Z" fill="#B9C4C9" />
            <path d="M 94 140 V 100 C 94 90, 112 90, 112 100 V 140 Z" fill="#B9C4C9" />
            <circle cx="24" cy="20" r="9" fill="#E2A93B" />
            <circle cx="106" cy="20" r="9" fill="#E2A93B" />
            <path d="M 45 28 C 45 6, 85 6, 85 28 Z" fill="#D9B98A" />
            <line x1="65" y1="2" x2="65" y2="10" stroke="#C8553D" strokeWidth="2.5" />
          </g>

          {/* 2. Hawa Mahal */}
          <g transform="translate(178, 86)">
            <rect x="8" y="36" width="94" height="110" fill="#C8553D" />
            <rect x="20" y="18" width="70" height="22" fill="#D9561F" />
            <rect x="34" y="4" width="42" height="16" fill="#C8553D" />
            <g fill="#F3E9D8">
              <rect x="18" y="48" width="12" height="16" rx="6" />
              <rect x="38" y="48" width="12" height="16" rx="6" />
              <rect x="58" y="48" width="12" height="16" rx="6" />
              <rect x="78" y="48" width="12" height="16" rx="6" />
              <rect x="18" y="76" width="12" height="16" rx="6" />
              <rect x="38" y="76" width="12" height="16" rx="6" />
              <rect x="58" y="76" width="12" height="16" rx="6" />
              <rect x="78" y="76" width="12" height="16" rx="6" />
              <rect x="18" y="104" width="12" height="16" rx="6" />
              <rect x="38" y="104" width="12" height="16" rx="6" />
              <rect x="58" y="104" width="12" height="16" rx="6" />
              <rect x="78" y="104" width="12" height="16" rx="6" />
            </g>
          </g>

          {/* 3. Indian Hill Fort */}
          <g transform="translate(292, 118)">
            <path d="M 0 114 L 18 36 H 104 L 122 114 Z" fill="#D9B98A" />
            <rect x="18" y="24" width="14" height="12" fill="#C8553D" />
            <rect x="40" y="24" width="14" height="12" fill="#C8553D" />
            <rect x="62" y="24" width="14" height="12" fill="#C8553D" />
            <rect x="84" y="24" width="14" height="12" fill="#C8553D" />
            <path d="M 48 114 V 74 C 48 64, 74 64, 74 74 V 114 Z" fill="#4A423B" />
          </g>

          {/* 4. Qutub Minar */}
          <g transform="translate(425, 22)">
            <polygon points="18,210 26,34 42,34 50,210" fill="#C8553D" />
            <rect x="23" y="66" width="22" height="5" rx="2" fill="#D9B98A" />
            <rect x="21" y="110" width="26" height="5" rx="2" fill="#D9B98A" />
            <rect x="19" y="156" width="30" height="5" rx="2" fill="#D9B98A" />
            <path d="M 27 34 C 27 22, 41 22, 41 34 Z" fill="#E2A93B" />
          </g>

          {/* 5. Taj Mahal (Center-Left Focal) */}
          <g transform="translate(500, 56)">
            <rect x="16" y="116" width="176" height="60" fill="#F3E9D8" stroke="#E9DDD0" strokeWidth="1" />
            <path d="M 68 86 C 68 32, 140 32, 140 86 Z" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1.5" />
            <line x1="104" y1="20" x2="104" y2="42" stroke="#E2A93B" strokeWidth="2.5" />
            <circle cx="104" cy="18" r="3" fill="#E2A93B" />
            <rect x="64" y="86" width="80" height="90" fill="#F3E9D8" />
            <path d="M 86 176 V 126 C 86 108, 122 108, 122 126 V 176 Z" fill="#B9C4C9" />
            <path d="M 30 176 V 140 C 30 130, 50 130, 50 140 V 176 Z" fill="#B9C4C9" />
            <path d="M 158 176 V 140 C 158 130, 178 130, 178 140 V 176 Z" fill="#B9C4C9" />
            {/* Minarets */}
            <rect x="4" y="66" width="10" height="110" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1" />
            <rect x="194" y="66" width="10" height="110" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1" />
            <circle cx="9" cy="62" r="5" fill="#E2A93B" />
            <circle cx="199" cy="62" r="5" fill="#E2A93B" />
          </g>

          {/* 6. Lotus Temple */}
          <g transform="translate(712, 134)">
            <path d="M 16 98 L 42 36 L 62 98 Z" fill="#F3E9D8" stroke="#E9DDD0" strokeWidth="1" />
            <path d="M 36 98 L 62 18 L 88 98 Z" fill="#FFFDFB" stroke="#E9DDD0" strokeWidth="1" />
            <path d="M 62 98 L 82 36 L 108 98 Z" fill="#F3E9D8" stroke="#E9DDD0" strokeWidth="1" />
          </g>

          {/* 7. Red Fort */}
          <g transform="translate(828, 102)">
            <rect x="6" y="42" width="144" height="88" fill="#C8553D" />
            <rect x="52" y="20" width="52" height="24" fill="#D9561F" />
            <path d="M 62 20 C 62 4, 94 4, 94 20 Z" fill="#F3E9D8" />
            <line x1="78" y1="-8" x2="78" y2="8" stroke="#15110E" strokeWidth="2" />
            <rect x="78" y="-8" width="14" height="8" fill="#D9561F" />
            <path d="M 64 130 V 88 C 64 76, 92 76, 92 88 V 130 Z" fill="#4A423B" />
          </g>

          {/* 8. India Gate */}
          <g transform="translate(996, 86)">
            <rect x="12" y="34" width="96" height="112" fill="#D9B98A" />
            <rect x="6" y="24" width="108" height="12" fill="#C8553D" />
            <rect x="26" y="12" width="68" height="12" fill="#D9B98A" />
            <path d="M 40 146 V 84 C 40 66, 80 66, 80 84 V 146 Z" fill="#FAEFE4" />
          </g>

          {/* 9. Golden Temple */}
          <g transform="translate(1132, 114)">
            <rect x="6" y="102" width="116" height="16" fill="#B9C4C9" />
            <rect x="20" y="54" width="88" height="48" fill="#F3E9D8" />
            <rect x="20" y="46" width="88" height="10" fill="#E2A93B" />
            <path d="M 42 46 C 42 18, 86 18, 86 46 Z" fill="#E2A93B" />
            <path d="M 52 102 V 76 C 52 68, 76 68, 76 76 V 102 Z" fill="#D9561F" />
          </g>

          {/* 10. Traditional North Indian Temple */}
          <g transform="translate(1272, 74)">
            <polygon points="34,158 56,34 86,34 108,158" fill="#D9B98A" />
            <polygon points="46,158 62,56 80,56 96,158" fill="#C8553D" opacity="0.35" />
            <circle cx="71" cy="28" r="7" fill="#E2A93B" />
            <line x1="71" y1="8" x2="71" y2="24" stroke="#E2A93B" strokeWidth="2.5" />
            <rect x="16" y="114" width="28" height="44" fill="#D9B98A" />
            <rect x="98" y="114" width="28" height="44" fill="#D9B98A" />
          </g>

          {/* Foreground Trees (Tree Green #5E7F3A) */}
          <g fill="#5E7F3A">
            <circle cx="24" cy="212" r="22" />
            <circle cx="158" cy="216" r="18" />
            <circle cx="486" cy="214" r="20" />
            <circle cx="702" cy="218" r="16" />
            <circle cx="984" cy="214" r="18" />
            <circle cx="1116" cy="216" r="17" />
            <circle cx="1414" cy="212" r="22" />
          </g>

          {/* Ground baseline */}
          <rect x="0" y="230" width="1440" height="20" fill="#E9DDD0" />
        </svg>

        {/* Centered Frosted-Glass Floating Feature Bar */}
        <div className="relative z-10 -mt-7 sm:-mt-8 max-w-[920px] mx-auto px-4">
          <div className="bg-[#FFFDFB]/90 backdrop-blur-md border border-[#E9DDD0] rounded-2xl shadow-md px-3 py-2.5 flex items-center justify-between gap-2 overflow-x-auto">
            {FEATURE_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#FBF4EC] border border-[#E8D7C3] text-xs font-medium text-[#2B2420] whitespace-nowrap shrink-0"
                >
                  <Icon className="w-3.5 h-3.5 text-[#D9561F] shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
