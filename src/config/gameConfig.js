/**
 * Central configuration constants for Storm Shelter (Phase 1 Foundation).
 */
export const GAME_CONFIG = Object.freeze({
  title: 'Storm Shelter',
  phaseLabel: 'PHASE 01 — FOUNDATION',
  logicalWidth: 1280,
  logicalHeight: 720,
  maxDpr: 2,
  fixedTimeStep: 1 / 60,
  maxFrameDelta: 0.05,
  worldBounds: {
    width: 1920,
    height: 1080,
  },
  palette: {
    skyTop: '#070c16',
    skyBottom: '#132136',
    stormGlow: '#29486d',
    horizonMist: 'rgba(130, 168, 206, 0.14)',
    shelterHull: '#1b2430',
    shelterTrim: '#344459',
    shelterInterior: '#161c24',
    shelterFloor: '#242d38',
    warmLantern: '#f6b352',
    warmLanternSoft: 'rgba(246, 179, 82, 0.22)',
    accentCyan: '#6ec6ff',
    textPrimary: '#eaf2fb',
    textMuted: '#8ea5c0',
    danger: '#e56b6f',
    success: '#5cd69c',
  },
  rainCount: 140,
});
