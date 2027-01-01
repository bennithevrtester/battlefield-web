# 57 battles, from above and from among the men

A web page with 57 battles that run through their whole day.

- **Antiquity:** Marathon 490 BC, Thermopylae 480 BC, Salamis 480 BC, Syracuse 413 BC, Issus 333 BC, Gaugamela 331 BC, Cannae 216 BC, Zama 202 BC, Alesia 52 BC, Ilerda 49 BC, Pharsalus 48 BC, Teutoburg Forest AD 9, Catalaunian Fields 451.
- **Middle Ages:** Tours 732, Lechfeld 955, Stamford Bridge 1066, Hastings 1066, Bouvines 1214, Bannockburn 1314, Tannenberg 1410, Agincourt 1415, Orléans 1429, Patay 1429, Constantinople 1453.
- **1500 to 1700:** Vienna 1529, Lepanto 1571, Breitenfeld 1631, Lützen 1632, Marston Moor 1644, Vienna 1683.
- **1700 to 1800:** Blenheim 1704, Hohenfriedberg 1745, Kolin 1757, Gross-Jägersdorf 1757, Rossbach 1757, Leuthen 1757, Zorndorf 1758, Kunersdorf 1759, Liegnitz 1760, Torgau 1760, Freiberg 1762, Bunker Hill 1775, Saratoga 1777, Yorktown 1781.
- **Napoleon:** Trafalgar 1805, Austerlitz 1805, Jena 1806, Auerstedt 1806, Borodino 1812, Leipzig I  16 Oct 1813, Leipzig II  18 Oct 1813, Waterloo 1815.
- **1859 to 1870:** Solferino 1859, Königgrätz 1866, Gravelotte 1870, Sedan 1870.
- **Invented:** The Long Weir (invented).

It runs in the browser of a headset as a fully immersive scene, 360 degrees around (WebXR with WebGPU), and on a flat screen: https://bennithevrtester.github.io/battlefield-web/

- **Apple Vision Pro:** Safari on visionOS 26.2 or newer, best with the newest update. Open the page, choose a battle, press "Enter the battlefield".
- **Galaxy XR:** Chrome with the flags "WebXR/WebGPU Bindings" and "WebXR Projection Layers" switched on.
- **Flat screen:** a browser with WebGPU whose graphics can read ASTC pictures (Macs with Apple silicon, iPhones, iPads, most Android phones).

## If something looks wrong or runs slowly

1. In the headset: **Settings > Test this battle** (about a minute). The page tries every level of detail and keeps the best one that runs smoothly.
2. Take a photo of the board that shows the result, or of **Settings > Report**.

The page looks after itself: it takes detail back before the picture stutters, asks again for files that did not arrive, and opens the battle at the same place again if the browser's graphics have stopped.

For trying things out, these can be added to the address: `?detail=0` (least detail, up to 3), `?msaa=1` (rougher edges), `?indirect` (another way into the headset). `?res=0.7` (smaller picture) works on the Galaxy XR only.

The ground of the battlefields is the real one where it is known, from laser scans and satellites. Its makers, and those of sounds and pictures, are named in [Sources and credits](credits.html).

## Four repositories

This one holds the page and the files of the first seventeen battles. The files of the others lie in `battlefield-web-2`, `battlefield-web-3` and `battlefield-web-4`, because one repository has room for about 1 GB. The page fetches them by itself, so all four have to stay public and switched on (Settings > Pages).

They hold only the finished page. A file in `store` is named by its contents, so a new version loads only what has changed.
