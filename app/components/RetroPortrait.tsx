'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState } from 'react';

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

// Curated 5-tone warm retro handheld palette (deep charcoal -> arcade amber -> cream)
const RETRO_PALETTE: [number, number, number][] = [
  [21, 19, 16],
  [54, 46, 35],
  [118, 98, 69],
  [198, 152, 78],
  [243, 232, 206],
];

const PIXEL_GRID = 52;

export default function RetroPortrait() {
  const [pixelMode, setPixelMode] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const renderPixelPortrait = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !img.complete || img.naturalWidth === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const offscreen = document.createElement('canvas');
    offscreen.width = PIXEL_GRID;
    offscreen.height = PIXEL_GRID;
    const offCtx = offscreen.getContext('2d');
    if (!offCtx) return;

    // Center-crop square from the already-loaded Next.js portrait image
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;
    offCtx.drawImage(img, sx, sy, side, side, 0, 0, PIXEL_GRID, PIXEL_GRID);

    const imageData = offCtx.getImageData(0, 0, PIXEL_GRID, PIXEL_GRID);
    const data = imageData.data;
    const levels = RETRO_PALETTE.length - 1;

    for (let y = 0; y < PIXEL_GRID; y++) {
      for (let x = 0; x < PIXEL_GRID; x++) {
        const idx = (y * PIXEL_GRID + x) * 4;
        const lum =
          (0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2]) / 255;
        // Slight contrast lift for punchy sprite readability
        const contrasted = Math.min(1, Math.max(0, (lum - 0.5) * 1.18 + 0.52));
        const bayer = (BAYER_4X4[y % 4][x % 4] / 16 - 0.5) * 0.22;
        const paletteIdx = Math.min(
          levels,
          Math.max(0, Math.round((contrasted + bayer) * levels)),
        );
        const [r, g, b] = RETRO_PALETTE[paletteIdx];
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = 255;
      }
    }

    offCtx.putImageData(imageData, 0, 0);

    canvas.width = PIXEL_GRID;
    canvas.height = PIXEL_GRID;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(offscreen, 0, 0);
  }, []);

  useEffect(() => {
    if (!pixelMode) return;
    renderPixelPortrait();
  }, [pixelMode, renderPixelPortrait]);

  return (
    <div className='shrink-0 flex flex-col items-center'>
      {/* Retro portrait cartridge frame */}
      <div className='relative p-2 bg-[#1e1c18] border-2 border-[#4a4338] shadow-[6px_6px_0_#090807]'>
        {/* Subtle 4-corner pixel rivets */}
        <span aria-hidden className='absolute top-1 left-1 w-1 h-1 bg-[#f0b44c]' />
        <span aria-hidden className='absolute top-1 right-1 w-1 h-1 bg-[#f0b44c]' />
        <span aria-hidden className='absolute bottom-1 left-1 w-1 h-1 bg-[#f0b44c]' />
        <span aria-hidden className='absolute bottom-1 right-1 w-1 h-1 bg-[#f0b44c]' />

        <button
          id='portrait-pixel-toggle-frame'
          type='button'
          onClick={() => setPixelMode((prev) => !prev)}
          aria-pressed={pixelMode}
          aria-label={
            pixelMode
              ? 'Switch portrait back to crisp photo'
              : 'Switch portrait to 8-bit sprite'
          }
          className='group relative block w-52 h-52 sm:w-64 sm:h-64 overflow-hidden border-2 border-[#090807] bg-[#151412] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#f0b44c]'
        >
          <Image
            ref={imgRef}
            src='/Matt-Stucky.jpg'
            alt='Matt Stucky'
            width={288}
            height={288}
            onLoad={() => {
              if (pixelMode) renderPixelPortrait();
            }}
            className={`object-cover w-full h-full transition-opacity duration-150 ${
              pixelMode ? 'opacity-0' : 'opacity-100 contrast-[1.03]'
            }`}
            priority
          />
          {pixelMode && (
            <canvas
              ref={canvasRef}
              aria-hidden
              className='absolute inset-0 w-full h-full'
              style={{ imageRendering: 'pixelated' }}
            />
          )}
          {/* Subtle scanline sheen on portrait */}
          <span
            aria-hidden
            className='pointer-events-none absolute inset-0 retro-scanlines opacity-80'
          />
        </button>

        {/* Frame footer bar */}
        <div className='mt-2 flex items-center justify-between px-1 gap-3'>
          <span className='font-pixel-ui text-[10px] tracking-wider text-[#857d6e]'>
            {pixelMode ? 'SPRITE_8BIT' : 'PORTRAIT.RAW'}
          </span>
          <button
            id='portrait-pixel-toggle-btn'
            type='button'
            onClick={() => setPixelMode((prev) => !prev)}
            aria-pressed={pixelMode}
            className='inline-flex items-center gap-1.5 font-pixel-ui text-[10px] tracking-wider px-2 py-0.5 border border-[#3a352c] bg-[#151412] text-[#b5ad9d] hover:border-[#f0b44c] hover:text-[#f0b44c] transition-colors cursor-pointer'
          >
            <span
              aria-hidden
              className={`inline-block w-1.5 h-1.5 ${
                pixelMode ? 'bg-[#6dd6a2]' : 'bg-[#5e5648]'
              }`}
            />
            8-BIT {pixelMode ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>
    </div>
  );
}
