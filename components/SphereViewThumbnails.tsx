'use client';

import type { SphereViewId } from '@/lib/sphere-math';

interface ViewThumbnailProps {
  viewId: SphereViewId | 'inside';
  active?: boolean;
  insideMode?: boolean;
}

const LAT_Y = Math.sin(Math.acos(0.75)); // ~0.6614
const LAT_X = 0.75;
const DIAG_OUT = Math.SQRT1_2; // ~0.7071
const DIAG_IN = LAT_X * DIAG_OUT; // ~0.5303
const ARC_CTRL_X = 2 * DIAG_OUT - DIAG_IN; // ~0.8839 (midpoint x = +/-0.7071)

export function SphereViewThumbnail({
  viewId,
  active = false,
  insideMode = false,
}: ViewThumbnailProps) {
  const stroke = active ? '#ffffff' : '#0a0a0a';
  const fill = active ? '#0a0a0a' : '#ffffff';

  if (viewId === 'inside') {
    return (
      <svg
        viewBox="-1.2 -1.2 2.4 2.4"
        className="h-7 w-7 shrink-0 sm:h-9 sm:w-9"
        aria-hidden="true"
      >
        <rect
          x="-1.02"
          y="-1.02"
          width="2.04"
          height="2.04"
          rx="0.28"
          fill={fill}
          stroke={stroke}
          strokeWidth="0.115"
        />
        {/* Upper and lower latitude arcs curving inside the field of view */}
        <path
          d="M -0.92 -0.58 Q 0 -0.26 0.92 -0.58"
          fill="none"
          stroke={stroke}
          strokeWidth="0.095"
        />
        <path
          d="M -0.92 0.58 Q 0 0.26 0.92 0.58"
          fill="none"
          stroke={stroke}
          strokeWidth="0.095"
        />
        {/* Paired +/-45 deg longitude arcs framing the center */}
        <path
          d="M -0.54 -0.49 Q -0.42 0 -0.54 0.49"
          fill="none"
          stroke={stroke}
          strokeWidth="0.09"
        />
        <path
          d="M 0.54 -0.49 Q 0.42 0 0.54 0.49"
          fill="none"
          stroke={stroke}
          strokeWidth="0.09"
        />
      </svg>
    );
  }

  if (viewId === 'top' || viewId === 'bottom') {
    return (
      <svg
        viewBox="-1.2 -1.2 2.4 2.4"
        className="h-7 w-7 shrink-0 sm:h-9 sm:w-9"
        aria-hidden="true"
      >
        <circle
          cx="0"
          cy="0"
          r="1"
          fill={fill}
          stroke={stroke}
          strokeWidth="0.115"
          strokeDasharray={insideMode ? '0.18 0.12' : undefined}
        />
        <circle
          cx="0"
          cy="0"
          r={LAT_X}
          fill="none"
          stroke={stroke}
          strokeWidth="0.095"
        />
        <line
          x1={-DIAG_OUT}
          y1={-DIAG_OUT}
          x2={-DIAG_IN}
          y2={-DIAG_IN}
          stroke={stroke}
          strokeWidth="0.095"
        />
        <line
          x1={DIAG_OUT}
          y1={-DIAG_OUT}
          x2={DIAG_IN}
          y2={-DIAG_IN}
          stroke={stroke}
          strokeWidth="0.095"
        />
        <line
          x1={-DIAG_OUT}
          y1={DIAG_OUT}
          x2={-DIAG_IN}
          y2={DIAG_IN}
          stroke={stroke}
          strokeWidth="0.095"
        />
        <line
          x1={DIAG_OUT}
          y1={DIAG_OUT}
          x2={DIAG_IN}
          y2={DIAG_IN}
          stroke={stroke}
          strokeWidth="0.095"
        />
      </svg>
    );
  }

  // Equatorial views (North, South, East, West): centered between +/-45 deg longitude arcs
  return (
    <svg
      viewBox="-1.2 -1.2 2.4 2.4"
      className="h-7 w-7 shrink-0 sm:h-9 sm:w-9"
      aria-hidden="true"
    >
      <circle
        cx="0"
        cy="0"
        r="1"
        fill={fill}
        stroke={stroke}
        strokeWidth="0.115"
        strokeDasharray={insideMode ? '0.18 0.12' : undefined}
      />
      <line
        x1={-LAT_X}
        y1={-LAT_Y}
        x2={LAT_X}
        y2={-LAT_Y}
        stroke={stroke}
        strokeWidth="0.095"
      />
      <line
        x1={-LAT_X}
        y1={LAT_Y}
        x2={LAT_X}
        y2={LAT_Y}
        stroke={stroke}
        strokeWidth="0.095"
      />
      <path
        d={`M ${-DIAG_IN} ${-LAT_Y} Q ${-ARC_CTRL_X} 0 ${-DIAG_IN} ${LAT_Y}`}
        fill="none"
        stroke={stroke}
        strokeWidth="0.095"
      />
      <path
        d={`M ${DIAG_IN} ${-LAT_Y} Q ${ARC_CTRL_X} 0 ${DIAG_IN} ${LAT_Y}`}
        fill="none"
        stroke={stroke}
        strokeWidth="0.095"
      />
    </svg>
  );
}
