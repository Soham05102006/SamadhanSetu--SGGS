"use client";

import React, { useEffect, useRef } from "react";
import type { AvatarController, AvatarPoseSnapshot } from "@/lib/interviewer/avatar-controller";

/**
 * Real-time 60fps 2D Rigged Virtual Help-Desk Representative.
 * Driven by AvatarController for natural eye blinking, eye gaze, eyebrow
 * expression, breathing, head tilt, and viseme-based lip/jaw synchronization.
 */
export function Avatar2DCanvas({
  controller,
}: {
  controller: AvatarController;
}) {
  const headGroupRef = useRef<SVGGElement | null>(null);
  const torsoGroupRef = useRef<SVGGElement | null>(null);
  const leftPupilRef = useRef<SVGGElement | null>(null);
  const rightPupilRef = useRef<SVGGElement | null>(null);
  const leftLidRef = useRef<SVGPathElement | null>(null);
  const rightLidRef = useRef<SVGPathElement | null>(null);
  const leftBrowRef = useRef<SVGPathElement | null>(null);
  const rightBrowRef = useRef<SVGPathElement | null>(null);
  const mouthCavityRef = useRef<SVGEllipseElement | null>(null);
  const upperTeethRef = useRef<SVGPathElement | null>(null);
  const upperLipRef = useRef<SVGPathElement | null>(null);
  const lowerLipRef = useRef<SVGPathElement | null>(null);
  const chinRef = useRef<SVGEllipseElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let disposed = false;

    const applyPose = (pose: AvatarPoseSnapshot) => {
      // 1. Subtle breathing on shoulders/torso
      if (torsoGroupRef.current) {
        const breathY = pose.breathingOffset * 320;
        torsoGroupRef.current.setAttribute(
          "transform",
          `translate(0, ${breathY.toFixed(2)})`
        );
      }

      // 2. Natural head tilt, nod, and turn
      if (headGroupRef.current) {
        const tx = pose.headYaw * 36;
        const ty = pose.headPitch * 32 + pose.breathingOffset * 180;
        const rotDeg = pose.headRoll * (180 / Math.PI) * 0.85;
        headGroupRef.current.setAttribute(
          "transform",
          `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) rotate(${rotDeg.toFixed(2)} 200 185)`
        );
      }

      // 3. Independent eye gaze
      const gx = (pose.gazeX * 22).toFixed(2);
      const gy = (pose.gazeY * 18).toFixed(2);
      leftPupilRef.current?.setAttribute("transform", `translate(${gx}, ${gy})`);
      rightPupilRef.current?.setAttribute("transform", `translate(${gx}, ${gy})`);

      // 4. Natural eye blinking (eyelids)
      const leftBlinkH = Math.max(0, Math.min(1, pose.blinkLeft));
      const rightBlinkH = Math.max(0, Math.min(1, pose.blinkRight));
      if (leftLidRef.current) {
        const yBottom = 148 + leftBlinkH * 18;
        leftLidRef.current.setAttribute(
          "d",
          `M 145 147 Q 163 136 181 147 L 181 ${yBottom.toFixed(1)} Q 163 ${(
            144 +
            leftBlinkH * 22
          ).toFixed(1)} 145 ${yBottom.toFixed(1)} Z`
        );
      }
      if (rightLidRef.current) {
        const yBottom = 148 + rightBlinkH * 18;
        rightLidRef.current.setAttribute(
          "d",
          `M 219 147 Q 237 136 255 147 L 255 ${yBottom.toFixed(1)} Q 237 ${(
            144 +
            rightBlinkH * 22
          ).toFixed(1)} 219 ${yBottom.toFixed(1)} Z`
        );
      }

      // 5. Eyebrow expressions (happy / attentive / concerned)
      const browY =
        -pose.happyWeight * 3.5 -
        pose.attentiveWeight * 2 +
        pose.concernedWeight * 2.5;
      const concernedTilt = pose.concernedWeight * 3.5;
      leftBrowRef.current?.setAttribute(
        "d",
        `M 143 ${(136 + browY + concernedTilt).toFixed(1)} Q 163 ${(
          127 + browY
        ).toFixed(1)} 183 ${(134 + browY - concernedTilt).toFixed(1)}`
      );
      rightBrowRef.current?.setAttribute(
        "d",
        `M 217 ${(134 + browY - concernedTilt).toFixed(1)} Q 237 ${(
          127 + browY
        ).toFixed(1)} 257 ${(136 + browY + concernedTilt).toFixed(1)}`
      );

      // 6. Viseme-based lip & jaw synchronization
      const openAmt = Math.max(0, pose.jawOpen * (1 - pose.lipPress * 0.78));
      const rx = Math.max(
        9,
        19 + pose.mouthWidth * 6 - pose.mouthRound * 7
      );
      const ry = Math.max(1.2, openAmt * 12.5);
      const smileLift = pose.happyWeight * 4.5 - pose.concernedWeight * 3;
      const mouthCenterY = 216;

      if (mouthCavityRef.current) {
        mouthCavityRef.current.setAttribute("rx", rx.toFixed(1));
        mouthCavityRef.current.setAttribute("ry", ry.toFixed(1));
        mouthCavityRef.current.setAttribute(
          "cy",
          (mouthCenterY + ry * 0.35).toFixed(1)
        );
        mouthCavityRef.current.setAttribute(
          "opacity",
          openAmt > 0.06 ? "1" : "0"
        );
      }

      if (upperTeethRef.current) {
        upperTeethRef.current.setAttribute(
          "opacity",
          openAmt > 0.18 ? Math.min(0.95, openAmt * 1.4).toFixed(2) : "0"
        );
      }

      const leftX = 200 - rx;
      const rightX = 200 + rx;
      const cornerY = mouthCenterY - smileLift * 0.65;

      upperLipRef.current?.setAttribute(
        "d",
        `M ${leftX.toFixed(1)} ${cornerY.toFixed(1)} Q 190 ${(
          mouthCenterY - 4
        ).toFixed(1)} 200 ${(mouthCenterY - 2.5).toFixed(1)} Q 210 ${(
          mouthCenterY - 4
        ).toFixed(1)} ${rightX.toFixed(1)} ${cornerY.toFixed(1)}`
      );

      const lowerCurveY = mouthCenterY + 3 + ry * 1.45;
      lowerLipRef.current?.setAttribute(
        "d",
        `M ${leftX.toFixed(1)} ${cornerY.toFixed(1)} Q 200 ${lowerCurveY.toFixed(
          1
        )} ${rightX.toFixed(1)} ${cornerY.toFixed(1)}`
      );

      if (chinRef.current) {
        chinRef.current.setAttribute(
          "cy",
          (246 + openAmt * 5.5).toFixed(1)
        );
      }
    };

    const tick = (now: number) => {
      if (disposed) return;
      const dt = (now - lastTime) / 1000;
      lastTime = now;
      const pose = controller.update(dt);
      applyPose(pose);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, [controller]);

  return (
    <div className="relative w-full h-full min-h-[300px] sm:min-h-[380px] flex items-center justify-center select-none">
      <svg
        viewBox="0 0 400 380"
        className="w-full h-full max-h-[370px]"
        role="img"
        aria-label="2D AI Virtual Grievance Interviewer"
      >
        <defs>
          <radialGradient id="bgGlow" cx="50%" cy="42%" r="58%">
            <stop offset="0%" stopColor="#FFFDFB" />
            <stop offset="100%" stopColor="#F5E5D5" />
          </radialGradient>
          <linearGradient id="skinGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#D99B78" />
            <stop offset="100%" stopColor="#C58360" />
          </linearGradient>
          <linearGradient id="kurtaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#1B3A63" />
            <stop offset="100%" stopColor="#102542" />
          </linearGradient>
          <linearGradient id="hairGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#26201D" />
            <stop offset="100%" stopColor="#14100E" />
          </linearGradient>
          <clipPath id="leftEyeClip">
            <ellipse cx="163" cy="154" rx="16" ry="9.5" />
          </clipPath>
          <clipPath id="rightEyeClip">
            <ellipse cx="237" cy="154" rx="16" ry="9.5" />
          </clipPath>
        </defs>

        {/* Studio backdrop */}
        <rect width="400" height="380" fill="url(#bgGlow)" />
        <circle cx="200" cy="165" r="130" fill="#FCEEE5" opacity="0.55" />

        {/* Torso & Formal Indian Attire */}
        <g ref={torsoGroupRef}>
          {/* Back hair bun */}
          <ellipse cx="200" cy="135" rx="76" ry="82" fill="url(#hairGrad)" />
          <ellipse cx="200" cy="186" rx="44" ry="30" fill="#181311" />

          {/* Shoulders & Navy Kurta */}
          <path
            d="M 78 380 C 82 308 118 272 162 266 L 238 266 C 282 272 318 308 322 380 Z"
            fill="url(#kurtaGrad)"
          />
          {/* Formal Cream Stole / Dupatta */}
          <path
            d="M 152 268 L 178 268 L 168 380 L 130 380 Z"
            fill="#FAF0E6"
            opacity="0.95"
          />
          <path
            d="M 222 268 L 248 268 L 270 380 L 232 380 Z"
            fill="#FAF0E6"
            opacity="0.95"
          />
          {/* Neckline */}
          <path
            d="M 176 266 Q 200 295 224 266 Z"
            fill="#B77553"
          />
          {/* SamadhanSetu Terracotta Badge Pin */}
          <circle cx="256" cy="316" r="9" fill="#D9561F" stroke="#FFFDFB" strokeWidth="2" />
          <circle cx="256" cy="316" r="3" fill="#FFFDFB" />
        </g>

        {/* Neck & Head Group */}
        <g ref={headGroupRef}>
          {/* Neck */}
          <path
            d="M 177 216 L 177 272 Q 200 284 223 272 L 223 216 Z"
            fill="#BE7B59"
          />
          <ellipse cx="200" cy="236" rx="22" ry="12" fill="#A96848" opacity="0.38" />

          {/* Ears */}
          <ellipse cx="129" cy="166" rx="8" ry="16" fill="#C78562" />
          <ellipse cx="271" cy="166" rx="8" ry="16" fill="#C78562" />
          {/* Subtle Pearl Studs */}
          <circle cx="128" cy="178" r="3.2" fill="#FFFDFB" stroke="#E2A93B" strokeWidth="1" />
          <circle cx="272" cy="178" r="3.2" fill="#FFFDFB" stroke="#E2A93B" strokeWidth="1" />

          {/* Face Silhouette */}
          <path
            d="M 131 148 C 131 92 162 72 200 72 C 238 72 269 92 269 148 C 269 196 244 248 200 254 C 156 248 131 196 131 148 Z"
            fill="url(#skinGrad)"
          />
          {/* Soft Cheek Blush */}
          <ellipse cx="155" cy="182" rx="16" ry="9" fill="#D9725B" opacity="0.18" />
          <ellipse cx="245" cy="182" rx="16" ry="9" fill="#D9725B" opacity="0.18" />

          {/* Chin shadow hint */}
          <ellipse
            ref={chinRef}
            cx="200"
            cy="246"
            rx="16"
            ry="4"
            fill="#A66244"
            opacity="0.22"
          />

          {/* Hair Framing (Parted) */}
          <path
            d="M 127 154 C 122 92 154 58 200 58 C 246 58 278 92 273 154 C 268 118 246 98 214 94 C 194 92 178 102 158 112 C 142 120 132 136 127 154 Z"
            fill="url(#hairGrad)"
          />

          {/* Traditional Small Bindi */}
          <circle cx="200" cy="133" r="3.2" fill="#C24A18" />

          {/* Eyebrows */}
          <path
            ref={leftBrowRef}
            d="M 143 136 Q 163 127 183 134"
            fill="none"
            stroke="#1F1916"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            ref={rightBrowRef}
            d="M 217 134 Q 237 127 257 136"
            fill="none"
            stroke="#1F1916"
            strokeWidth="3.6"
            strokeLinecap="round"
          />

          {/* Left Eye */}
          <g clipPath="url(#leftEyeClip)">
            <ellipse cx="163" cy="154" rx="16" ry="9.5" fill="#FCFBF9" />
            <g ref={leftPupilRef}>
              <circle cx="163" cy="154" r="7.4" fill="#3B2314" />
              <circle cx="163" cy="154" r="3.6" fill="#120C09" />
              <circle cx="165.5" cy="151.5" r="1.6" fill="#FFFFFF" opacity="0.9" />
            </g>
            <path
              ref={leftLidRef}
              d="M 145 147 Q 163 136 181 147 L 181 148 Q 163 144 145 148 Z"
              fill="#C78562"
            />
          </g>
          <path
            d="M 147 154 Q 163 143 179 154"
            fill="none"
            stroke="#2B1F1B"
            strokeWidth="2.1"
            strokeLinecap="round"
          />

          {/* Right Eye */}
          <g clipPath="url(#rightEyeClip)">
            <ellipse cx="237" cy="154" rx="16" ry="9.5" fill="#FCFBF9" />
            <g ref={rightPupilRef}>
              <circle cx="237" cy="154" r="7.4" fill="#3B2314" />
              <circle cx="237" cy="154" r="3.6" fill="#120C09" />
              <circle cx="239.5" cy="151.5" r="1.6" fill="#FFFFFF" opacity="0.9" />
            </g>
            <path
              ref={rightLidRef}
              d="M 219 147 Q 237 136 255 147 L 255 148 Q 237 144 219 148 Z"
              fill="#C78562"
            />
          </g>
          <path
            d="M 221 154 Q 237 143 253 154"
            fill="none"
            stroke="#2B1F1B"
            strokeWidth="2.1"
            strokeLinecap="round"
          />

          {/* Natural Nose */}
          <path
            d="M 200 152 L 197 183 Q 200 189 206 184"
            fill="none"
            stroke="#A56444"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Viseme-Synchronized Mouth */}
          <ellipse
            ref={mouthCavityRef}
            cx="200"
            cy="216"
            rx="16"
            ry="1.5"
            fill="#4A1A1D"
            opacity="0"
          />
          <path
            ref={upperTeethRef}
            d="M 188 214 L 212 214 L 210 218 L 190 218 Z"
            fill="#FAF8F5"
            opacity="0"
          />
          <path
            ref={upperLipRef}
            d="M 181 216 Q 190 212 200 213.5 Q 210 212 219 216"
            fill="none"
            stroke="#9C4D48"
            strokeWidth="3.4"
            strokeLinecap="round"
          />
          <path
            ref={lowerLipRef}
            d="M 181 216 Q 200 220 219 216"
            fill="none"
            stroke="#B45E58"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
        </g>
      </svg>
    </div>
  );
}
