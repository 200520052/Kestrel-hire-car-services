import { useState } from 'react';
import type { VehicleTier } from '../types';

interface VehicleArtworkProps {
  name: string;
  tier: VehicleTier;
  imagePath: string | null;
  className?: string;
}

export function VehicleArtwork({
  name,
  tier,
  imagePath,
  className = '',
}: VehicleArtworkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imagePath && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-slate-100 dark:bg-slate-800 ${className}`}>
        <img
          src={imagePath}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-slate-100 via-slate-50 to-slate-200 px-6 py-4 text-slate-700 dark:from-slate-800 dark:via-slate-900 dark:to-slate-800 dark:text-slate-300 ${className}`}
    >
      {tier === 'SUV' || tier === 'Executive' ? (
        <svg
          viewBox="0 0 240 110"
          className="h-24 w-48 text-slate-700 dark:text-slate-300"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M24 72L32 45C34 39 40 35 47 35H148C157 35 166 40 173 48L196 53C205 55 212 62 214 71L216 78H202C200 68 191 61 181 61C171 61 162 68 160 78H82C80 68 71 61 61 61C51 61 42 68 40 78H24V72Z"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M46 41H104V55H39L46 41ZM112 41H151L166 55H112V41Z"
            fill="currentColor"
            fillOpacity="0.08"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="61" cy="78" r="14" className="fill-slate-900 dark:fill-slate-950" />
          <circle cx="61" cy="78" r="6" className="fill-slate-300 dark:fill-slate-400" />
          <circle cx="181" cy="78" r="14" className="fill-slate-900 dark:fill-slate-950" />
          <circle cx="181" cy="78" r="6" className="fill-slate-300 dark:fill-slate-400" />
        </svg>
      ) : (
        <svg
          viewBox="0 0 240 110"
          className="h-24 w-48 text-slate-700 dark:text-slate-300"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M22 73L34 55C39 47 47 41 58 41H134C146 41 157 47 166 56L198 60C208 62 215 68 216 76V79H201C199 69 190 62 180 62C170 62 161 69 159 79H83C81 69 72 62 62 62C52 62 43 69 41 79H22V73Z"
            fill="currentColor"
            fillOpacity="0.14"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M52 46H100V58H43L52 46ZM108 46H140L156 58H108V46Z"
            fill="currentColor"
            fillOpacity="0.08"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <circle cx="62" cy="79" r="13.5" className="fill-slate-900 dark:fill-slate-950" />
          <circle cx="62" cy="79" r="5.5" className="fill-slate-300 dark:fill-slate-400" />
          <circle cx="180" cy="79" r="13.5" className="fill-slate-900 dark:fill-slate-950" />
          <circle cx="180" cy="79" r="5.5" className="fill-slate-300 dark:fill-slate-400" />
        </svg>
      )}
      <span className="mt-1 font-display text-xs font-medium tracking-tight text-slate-500 dark:text-slate-400">
        {name}
      </span>
    </div>
  );
}
