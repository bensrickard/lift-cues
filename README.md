# Squat and bench cues

A phone camera tool for squat and bench press training, filmed from the side, with audio cues through headphones.

- **Squat:** beeps when the hip reaches a set depth, with a different tone for a high rep.
- **Bench:** follows the plate and beeps a press cue once the bar has paused.
- **Both:** rep counting, rep speed with an end-of-set cue, bar path, and set recording with playback.

It is a static web app with no build step. `index.html` holds the page and most of the code, `bar.js` holds the plate tracking and bench rep logic, `sw.js` makes it work offline, and `mp/` holds the MediaPipe Pose files.

Open the hosted page in Safari on an iPhone, then Share > Add to Home Screen. Recorded sets are stored on the phone.
