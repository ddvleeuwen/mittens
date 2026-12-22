import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const CHROME =
  process.env.CHROME_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const OUT = resolve("preview.png");
const WIDTH = 800;
const HEIGHT = 500;
const SCALE = 2; // 1600x1000 retina PNG (16:10 — matches Herdr Mods gallery cards)

// Three super-thick, uniform, playful swirly ribbons evenly spaced across the page.
const SWIRLS = [
  "M -50  84 C  85  16, 195 154, 345  82 C 475  16, 565 150, 695  80 C 755  46, 805  76, 855  60",
  "M -50 250 C  75 318, 170 178, 315 246 C 460 314, 575 176, 710 248 C 765 278, 815 234, 855 250",
  "M -50 416 C  90 350, 205 480, 360 410 C 510 342, 615 478, 760 408 C 805 386, 830 418, 855 406",
];

// Official OpenCode wordmark paths from https://opencode.ai/brand (viewBox 0 0 234 42).
const OPENCODE_WORDMARK = `
  <svg class="opencode-wordmark" height="21" viewBox="0 0 234 42" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="OpenCode">
    <g fill="#7C7770">
      <path d="M18 12H6V30H18V12ZM24 36H0V6H24V36Z"/>
      <path d="M36 30H48V12H36V30ZM54 36H36V42H30V6H54V36Z"/>
      <path d="M84 24H66V30H84V36H60V6H84V24ZM66 18H78V12H66V18Z"/>
      <path d="M108 12H96V36H90V6H108V12ZM114 36H108V12H114V36Z"/>
    </g>
    <g fill="#18181C">
      <path d="M144 12H126V30H144V36H120V6H144V12Z"/>
      <path d="M168 12H156V30H168V12ZM174 36H150V6H174V36Z"/>
      <path d="M198 12H186V30H198V12ZM204 36H180V6H198V0H204V36Z"/>
      <path d="M216 12V18H228V12H216ZM234 24H216V30H234V36H210V6H234V24Z"/>
    </g>
  </svg>
`;

const html = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${WIDTH}px;
    height: ${HEIGHT}px;
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Inter", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    background: #faf4ea;
    color: #18181c;
  }

  .canvas {
    position: relative;
    width: 100%;
    height: 100%;
    background: #faf4ea;
    padding: 36px 38px 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  /* Three super-thick single-colour swirly ribbons */
  .swirls {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 1;
  }

  /* Top hero bar */
  .hero {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 18px;
  }

  .mark {
    width: 88px;
    height: 88px;
    border-radius: 22px;
    background: #18181c;
    box-shadow: 0 6px 0 #e0a07d;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .titles {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    height: 92px;
    padding-top: 1px;
  }

  .title {
    font-size: 56px;
    font-weight: 900;
    letter-spacing: -0.045em;
    line-height: 0.86;
    color: #18181c;
  }

  /* Official OpenCode lockup directly under Mittens */
  .for-opencode {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    width: fit-content;
    height: 36px;
    padding: 0 13px 0 11px;
    border-radius: 10px;
    background: #faf4ea;
    border: 2px solid #18181c;
    box-shadow: 0 4px 0 #18181c;
  }

  .for-label {
    font-size: 13px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    line-height: 1;
    color: #f06529;
  }

  .opencode-wordmark {
    display: block;
    transform: translateY(1px);
  }

  /* Chunky flat-tactile macOS keycaps */
  .shortcut {
    display: flex;
    align-items: center;
    gap: 7px;
    flex-shrink: 0;
  }

  .key {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 50px;
    height: 52px;
    padding: 0 11px;
    border-radius: 12px;
    background: #18181c;
    color: #faf7f2;
    font-size: 23px;
    font-weight: 700;
    border: 2px solid #2b2c33;
    box-shadow: 0 5px 0 #e0a07d;
  }

  /* Authentic Mittens Herdr popup (matches src/main.ts) */
  .popup {
    position: relative;
    z-index: 2;
    margin-top: 32px;
    flex: 1;
    background: #1e1f22;
    border: 1.5px solid #32343b;
    border-bottom: none;
    border-radius: 16px 16px 0 0;
    padding: 20px 22px 22px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    color: #f2f3f5;
    box-shadow: 0 16px 36px rgba(48, 30, 14, 0.24);
  }

  .popup-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 0 2px;
  }

  .popup-title {
    font-size: 21px;
    font-weight: 600;
    letter-spacing: -0.015em;
    color: #f2f3f5;
  }

  .popup-hint {
    font-size: 14px;
    font-weight: 500;
    color: #7e838f;
  }

  .search {
    height: 48px;
    border-radius: 11px;
    background: #151618;
    border: 1.5px solid #6e93b8;
    padding: 0 14px;
    display: flex;
    align-items: center;
    font-size: 17.5px;
    color: #808693;
  }

  .list {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .row {
    height: 42px;
    padding: 0 14px;
    border-radius: 9px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 18px;
    font-weight: 600;
    color: #e6e8ec;
  }

  .row.selected {
    background: #2c2e33;
    color: #ffffff;
  }

  .row-note {
    font-size: 14.5px;
    font-weight: 500;
    color: #7a7f8a;
  }
</style>
</head>
<body>
  <div class="canvas">
    <!-- Three super-thick uniform single-colour swirly lines -->
    <svg class="swirls" viewBox="0 0 800 500" fill="none" xmlns="http://www.w3.org/2000/svg">
      ${SWIRLS.map(
        (d) =>
          `<path d="${d}" stroke="#F49D6E" stroke-width="34" stroke-linecap="round" />`,
      ).join("\n      ")}
    </svg>

    <div class="hero">
      <div class="brand">
        <div class="mark">
          <!-- Mayor Mittens: geometric cat in top hat, monocle, and bow tie -->
          <svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M21.5 19L23.3 6.5C23.5 5.6 24.3 5 25.2 5H38.8C39.7 5 40.5 5.6 40.7 6.5L42.5 19H21.5Z" fill="#2A2B33" stroke="#FAF7F2" stroke-width="2" stroke-linejoin="round"/>
            <rect x="22" y="14.5" width="20" height="4" fill="#EAB308"/>
            <rect x="14.5" y="18.5" width="35" height="4" rx="2" fill="#FAF7F2"/>
            <path d="M14.5 29L13.5 19.5L23 23.5L14.5 29Z" fill="#FAF7F2"/>
            <path d="M49.5 29L50.5 19.5L41 23.5L49.5 29Z" fill="#FAF7F2"/>
            <path d="M14.5 34.5C14.5 26 22 22 32 22C42 22 49.5 26 49.5 34.5C49.5 43.2 42 49 32 49C22 49 14.5 43.2 14.5 34.5Z" fill="#FAF7F2"/>
            <circle cx="24.5" cy="34.5" r="2.7" fill="#18181C"/>
            <circle cx="39.5" cy="34.5" r="2.7" fill="#18181C"/>
            <circle cx="39.5" cy="34.5" r="5.6" stroke="#EAB308" stroke-width="2.3"/>
            <path d="M44.5 37.5L48 45.5" stroke="#EAB308" stroke-width="1.9" stroke-linecap="round"/>
            <path d="M29.6 39.2L32 41.4L34.4 39.2" stroke="#F06529" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
            <path d="M10.5 35.5H17.5M11.5 39.5H18" stroke="#18181C" stroke-width="1.8" stroke-linecap="round"/>
            <path d="M46.5 35.5H53.5M46 39.5H52.5" stroke="#18181C" stroke-width="1.8" stroke-linecap="round"/>
            <path d="M22.5 50.5L32 54.5L22.5 58.5V50.5Z" fill="#F06529"/>
            <path d="M41.5 50.5L32 54.5L41.5 58.5V50.5Z" fill="#F06529"/>
            <circle cx="32" cy="54.5" r="3" fill="#EAB308"/>
          </svg>
        </div>
        <div class="titles">
          <div class="title">Mittens</div>
          <div class="for-opencode">
            <span class="for-label">for</span>
            <!-- Official OpenCode icon mark -->
            <svg width="16" height="20" viewBox="0 0 240 300" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M180 240H60V120H180V240Z" fill="#9A958E"/>
              <path d="M180 60H60V240H180V60ZM240 300H0V0H240V300Z" fill="#18181C"/>
            </svg>
            ${OPENCODE_WORDMARK}
          </div>
        </div>
      </div>

      <div class="shortcut">
        <span class="key">⌘</span>
        <span class="key">⌥</span>
        <span class="key">O</span>
      </div>
    </div>

    <!-- Real Mittens popup UI (exact structure & palette from src/main.ts) -->
    <div class="popup">
      <div class="popup-head">
        <span class="popup-title">Open OpenCode in…</span>
        <span class="popup-hint">↵ next · Esc</span>
      </div>

      <div class="search">Type to filter, or a new branch name…</div>

      <div class="list">
        <div class="row selected">
          <span>catalog-api</span>
          <span class="row-note">Projects/acme</span>
        </div>
        <div class="row">
          <span>checkout-service</span>
          <span class="row-note">Projects/acme</span>
        </div>
        <div class="row">
          <span>design-system</span>
          <span class="row-note">Projects/acme</span>
        </div>
        <div class="row">
          <span>mittens</span>
          <span class="row-note">Projects/side</span>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

const dir = mkdtempSync(join(tmpdir(), "mittens-preview-"));
const htmlPath = join(dir, "preview.html");

try {
  writeFileSync(htmlPath, html, "utf8");
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      `--window-size=${WIDTH},${HEIGHT}`,
      `--force-device-scale-factor=${SCALE}`,
      `--screenshot=${OUT}`,
      `file://${htmlPath}`,
    ],
    { stdio: "pipe" },
  );
  console.log(`Wrote ${OUT} (${WIDTH * SCALE}x${HEIGHT * SCALE})`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
