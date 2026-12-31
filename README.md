# New-year-27

An interactive 3D WebGL2 & GLSL fireworks showcase built for New Year 2027—featuring a 3-second countdown, real-time water reflections, custom name personalization, and 1080p MP4 Reel export.

[![Live Preview](https://img.shields.io/badge/LIVE_PREVIEW-f59e0b?style=for-the-badge&logoColor=white)](https://nsxstudio.github.io/New-year-27/)

## Features

- **12-Second Choreographed Show:** Opens with sky fireworks and a `3 · 2 · 1` particle countdown, detonates into a synchronized burst revealing **Happy New Year 2027**, and finishes with falling ember rain.
- **3D Water & Skyline Reflections:** Real-time mirrored reflections of rockets, sparks, and glowing text rippling across a dark harbor horizon.
- **Live Name Personalization:** Type any name in the bottom dock to sculpt it beneath `2027` in real time (`Happy New Year 2027 [Name]`).
- **Shareable Links:** Tap **Share** to copy a personalized recipient link (`?to=Name`) that opens in clean gift mode, or tap anywhere on the sky to launch extra fireworks.
- **1080p MP4 Export:** Built-in WebCodecs H.264 exporter renders a 12-second vertical Reel (full-screen or split-screen Code View) directly in the browser.

## Tech Stack

- **Engine:** Vanilla HTML5, CSS3 & raw **WebGL2 / GLSL ES 3.00** (zero external libraries)
- **Video Export:** Browser WebCodecs API + pure-JS MP4 muxer

## Run Locally

    git clone https://github.com/nsxstudio/New-year-27.git
    cd New-year-27
    npx serve .

## Author

Built by **Nischay Soni** (NSX Studio)
