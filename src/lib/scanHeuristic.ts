/*
 * SPDX-License-Identifier: MIT
 * Copyright (C) 2026 Lebedev Igor Viktorovich + Gemini
 */

export interface ScanHeuristicAnalysis {
  isLikelyDocumentScan: boolean;
  hasBlueStamp: boolean;
  confidence: number;
  paperRatio: number;
  darkInkRatio: number;
  blueInkRatio: number;
  colorfulPhotoRatio: number;
}

/**
 * Pure pixel-level classifier that distinguishes scanned paper documents
 * (including pages bearing blue ink stamps and wet signatures) from color
 * photographs or rich illustrations.
 *
 * Designed to run fast on downscaled thumbnails (e.g. 160x220 RGBA) inside the
 * browser without blocking the UI thread.
 */
export function analyzeImageForDocumentScan(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
): ScanHeuristicAnalysis {
  const totalPixels = Math.max(0, Math.floor(width) * Math.floor(height));
  if (totalPixels === 0 || rgba.length < totalPixels * 4) {
    return {
      isLikelyDocumentScan: false,
      hasBlueStamp: false,
      confidence: 0,
      paperRatio: 0,
      darkInkRatio: 0,
      blueInkRatio: 0,
      colorfulPhotoRatio: 0,
    };
  }

  let paperCount = 0;
  let darkInkCount = 0;
  let blueInkCount = 0;
  let colorfulNonBlueCount = 0;

  for (let i = 0; i < totalPixels; i++) {
    const offset = i * 4;
    const r = rgba[offset];
    const g = rgba[offset + 1];
    const b = rgba[offset + 2];

    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const chroma = maxC - minC;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;

    // Bright low-chroma paper background (tolerates slight yellow/gray scanner cast)
    if (luma >= 185 && chroma <= 36) {
      paperCount += 1;
      continue;
    }

    // Blue/indigo/violet stamp or ballpoint pen ink
    const isBlueInk = b >= r + 20 && b >= g + 8 && luma < 215 && chroma >= 22;
    if (isBlueInk) {
      blueInkCount += 1;
      continue;
    }

    // Dark neutral printed text / black signatures / table borders
    if (luma <= 135 && chroma <= 32) {
      darkInkCount += 1;
      continue;
    }

    // Non-blue vivid colors typical of real photographs, charts, or UI screenshots
    if (chroma >= 40) {
      colorfulNonBlueCount += 1;
    }
  }

  const paperRatio = paperCount / totalPixels;
  const darkInkRatio = darkInkCount / totalPixels;
  const blueInkRatio = blueInkCount / totalPixels;
  const colorfulPhotoRatio = colorfulNonBlueCount / totalPixels;

  // Typical document scan: >= 55% bright paper, >= 1.5% ink (black or blue), and < 12% non-blue colorful photo pixels
  const hasInk = darkInkRatio + blueInkRatio >= 0.015;
  const hasBlueStamp = blueInkRatio >= 0.0025 && paperRatio >= 0.5;
  const isLikelyDocumentScan =
    paperRatio >= 0.55 && hasInk && colorfulPhotoRatio < 0.12;

  let confidence = 0;
  if (isLikelyDocumentScan) {
    const paperScore = Math.min(1, (paperRatio - 0.5) / 0.35);
    const purityScore = Math.max(0, 1 - colorfulPhotoRatio / 0.12);
    confidence = Number(
      Math.min(0.99, Math.max(0.5, 0.55 * paperScore + 0.35 * purityScore + (hasBlueStamp ? 0.1 : 0))).toFixed(2),
    );
  }

  return {
    isLikelyDocumentScan,
    hasBlueStamp,
    confidence,
    paperRatio: Number(paperRatio.toFixed(3)),
    darkInkRatio: Number(darkInkRatio.toFixed(3)),
    blueInkRatio: Number(blueInkRatio.toFixed(4)),
    colorfulPhotoRatio: Number(colorfulPhotoRatio.toFixed(3)),
  };
}
