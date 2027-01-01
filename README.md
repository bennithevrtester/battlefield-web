# Seventeen battles, from above and from among the men

A web page with seventeen historical battles that run through their whole day: Marathon 490 BC, Thermopylae 480 BC, Salamis 480 BC, Cannae 216 BC, Alesia 52 BC, Hastings 1066, Agincourt 1415, Constantinople 1453, Lepanto 1571, Vienna 1683, Blenheim 1704, Leuthen 1757, Trafalgar 1805, Austerlitz 1805, Borodino 1812, Waterloo 1815, Königgrätz 1866.

It runs in the browser of a headset as a fully immersive scene, 360 degrees around (WebXR with WebGPU), and on a flat screen.

- **Apple Vision Pro:** Safari on visionOS 26.2 or newer, best with the newest update. Open the page, choose a battle, press "Enter the battlefield".
- **Galaxy XR:** Chrome with the flags "WebXR/WebGPU Bindings" and "WebXR Projection Layers" switched on.
- **Flat screen:** a browser with WebGPU whose graphics can read ASTC pictures (Macs with Apple silicon, iPhones, iPads, most Android phones).

## If something looks wrong or runs slowly

1. In the headset: **Settings > Test this battle** (about a minute). The page tries every level of detail and keeps the best one that runs smoothly.
2. Take a photo of the board that shows the result, or of **Settings > Report**.

The page looks after itself: it takes detail back before the picture stutters, asks again for files that did not arrive, and opens the battle at the same place again if the browser's graphics have stopped.

For trying things out, these can be added to the address: `?detail=0` (least detail, up to 3), `?msaa=1` (rougher edges), `?indirect` (another way into the headset). `?res=0.7` (smaller picture) works on the Galaxy XR only.

The ground of the battlefields is the real one, from laser scans and satellites. Its makers, and those of sounds and pictures, are named in [Sources and credits](credits.html).

This repository holds only the finished page. A file in `store` is named by its contents, so a new version loads only what has changed.
