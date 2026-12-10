# Private operator-view concept
Approved direction: generated thumbnails for Message, preserving the item model, renderer and cue behavior.

The service/rundown stays left. The middle becomes the content the operator needs to recognize:
- Songs: readable words and named section jumps, with the existing Follow behavior.
- Message: generated still thumbnails of the Item's pinned revision and bound data, plus the existing explicit Take action in Cue mode.
- Advanced console: the original layout remains available.

The right inspector and confirmed program remain. A content preview is labelled as such, never as proof of output.
A destination selector changes only the thumbnail treatment. It cannot fire a cue.
The existing node-reported on-air set alone drives confirmed badges. Selection, pending request and output stay distinct.
Views are stored per browser/playlist; changing views never changes the playlist's Cue/Follow setting.

Thumbnails use the same Rust WASM DesignSession as Design, with the pinned revision checked by recompilation.
Generation is lazy and serial; small raw-RGBA thumbnails are cached with bounded entries.
Unavailable WebGPU, missing fonts/assets/mirrors and video/timer limitations show explicit fallback copy.
No fake image is substituted and no JavaScript layout renderer is introduced.
Video playback, SDI color/key, and live timers must be assessed from the real node program, not a still preview.
No content/schema migration, publishing, cloud service or live hardware is part of this prototype.
