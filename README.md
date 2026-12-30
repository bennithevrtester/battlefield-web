# Ten battles, from above and from among the men

A web page with ten historical battles that run through their whole day: Thermopylae 480 BC, Cannae 216 BC, Alesia 52 BC, Hastings 1066, Vienna 1683, Leuthen 1757, Trafalgar 1805, Austerlitz 1805, Waterloo 1815, Königgrätz 1866.

It runs in the browser of a headset as a fully immersive scene (WebXR with WebGPU), and on a flat screen.

- **Apple Vision Pro:** Safari on visionOS 26.2 or newer. Open the page, choose a battle, press "Enter the battlefield".
- **Galaxy XR:** Chrome with the flags "WebXR/WebGPU Bindings" and "WebXR Projection Layers" switched on.
- **Flat screen:** a browser with WebGPU whose graphics can read ASTC pictures (Macs with Apple silicon, iPhones, iPads, most Android phones).

If something looks wrong or runs slowly, these can be added to the address: `?detail=0` (least detail, up to 3), `?res=0.7` (smaller picture), `?msaa=1`, `?foveate=1`, `?indirect`.

This repository holds only the finished page.
