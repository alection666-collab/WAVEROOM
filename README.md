# WAVEROOM
**Professional Music Streaming Platform · 0.2.0**

WAVEROOM is a responsive internet-radio discovery and listening interface with a dark, DJ-inspired design.

## What's included
- Responsive React + TypeScript + Vite application.
- Internet-radio discovery, search and playback through the public Radio Browser directory.
- Genre explorer with curated electronic and non-electronic styles and subgenre discovery.
- Country and minimum-bitrate filters (based on metadata supplied by each station).
- Persistent favorites, listening history and a persistent play-next queue (local browser storage).
- Compact player and full-screen listening view.
- Volume control and animated playback visualizer treatment.
- No account required for this local MVP.

## Run locally
Requires Node.js 20+.

    npm install
    npm run dev

Create a production build:

    npm run build

## Important scope and limitations
This version plays public internet radio streams where the station stream is reachable. Radio Browser metadata, station availability, bitrate and codec labels are provided by third parties and may be incomplete or inaccurate. The visualizer is an animated interface effect, not a calibrated audio spectrum analyzer.

Licensed on-demand music catalogs, uploads, user accounts, cloud synchronization, lossless guarantees, subscriptions, native Windows/Android apps and production hosting are not implemented. Those require separate services, licensing, infrastructure and testing.
