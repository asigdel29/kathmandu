# Patan Durbar Square: Krishna Mandir, Bhimsen, Taleju Bell, palace

Tier A landmark on tile `x16_y12` (the north end reaches into `x16_y13`). `build.py` models the royal square of Patan: the row of temples in front of the palace and the palace front itself.

- **Krishna Mandir** (1637), the hero of the square: a dark sandstone temple on a three-tier plinth. It has a ground-floor arcade of cusped arches round the sanctum, a first-floor gallery with a balustrade and domed corner and mid-face pavilions, a second floor with four corner chhatris, and a curvilinear ribbed shikhara with four smaller towers on its faces. A ribbed amalaka and a gilt kalasha with a banner pole crown the shikhara, about 17.5 m above the square. Stone lions guard the east steps, and the kneeling gilt Garuda on its pillar faces the temple from the east inside a wooden rail.
- **Temple row**, from south to north:
  - Chyasin Dega: octagonal stone temple, two arcaded floors under a ribbed bell dome with eight small chhatris.
  - Taleju Bell: a bronze bell between two stone pillars under a small tiled roof with three gilt pinnacles. It sits on a walled stone base, with tiled booths at both ends.
  - Hari Shankar: three-tiered pagoda with a timber ambulatory and gilt bell fringes.
  - King Yoganarendra Malla's column: kneeling gilt king under a cobra hood, facing the palace.
  - A small stone shikhara.
  - Jagannarayan (Char Narayan): two-tiered brick pagoda on a high stepped plinth, with lions on the steps.
  - Vishwanath: two-tiered pagoda, with stone elephants at the east steps.
  - A small octagonal shrine.
  - **Bhimsen**: three-roofed brick temple with a gilt balcony across the east front and gilt finials on the top ridge.
- **Royal palace**: Sundari Chowk, Mul Chowk and Keshav Narayan Chowk are brick courtyard blocks with three storeys of Newar windows, eave struts and hipped tile roofs round their courtyards. Gilt finials run along the ridges of Sundari Chowk and Mul Chowk. The Taleju block carries the tall three-roofed Taleju temple, with a slender octagonal three-roofed tower beside it. Keshav Narayan Chowk has the Golden Gate (studded doors, gilt torana) with the golden window above it, and Mul Chowk has its gate with lions and the small gilt temple in its courtyard. A low brick platform runs along the palace front, and the two Mani Mandap pavilions stand on their platform at the north end.

## Layout

The anchor (`lat`/`lon` in `hero.json`) is the centroid of the Krishna Mandir footprint (OSM way 240886614). OSM shows the square, the palace and the temples on one grid turned 15° clockwise from north. The script authors everything in that square frame (u across to the palace, v north along the temple row) and turns the meshes into the Blender frame at the end.

Positions and sizes come from the OSM footprints of `x16_y12` and `x16_y13`. Vishwanath is not in OSM; it is placed from aerial imagery between Krishna Mandir and Bhimsen.

The footprint covers the temple row, the Garuda and Yoganarendra columns, the palace from Sundari Chowk to Keshav Narayan Chowk, and the Mani Mandap platform. It leaves out the shops west of the row, Bhai Dega, Bahadur Shah Baithak and the buildings south-east of the palace. The next tile builds remove the OSM buildings whose centroids fall inside it, and the model rebuilds every one of them:

- Krishna Mandir, the unnamed temple that is Jagannarayan, the small shikhara, Hari Shankar, the Taleju Bell, Chyasin Deval and the column.
- The palace blocks: the Sundari/Mul Chowk ring, its north wing, Taleju, the block beside it and Mani Keshar Chowk.
- The two gatehouses, the two Mani Mandap roofs, the small temple, the steps, and Bhimsen in `x16_y13`.

## Frame and levels

The model is built in Blender's frame (X east, Y north, Z up, metres). The glTF export (`export_yup=True`) turns that into the world frame, so `rotationDeg` is 0. The model origin is the terrain height at the anchor.

The 12.5 m terrain grid under the square is not flat: it varies by about ±2 m. Each temple therefore has its own plinth level, set to `max(mean + 0.2, max − 0.45)` of the terrain under it, so the lowest plinth tier absorbs the slope and is buried by at most 0.45 m. Each palace block sits at most 0.45 m below the highest terrain point along its west front. Every plinth and wall reaches 3.2 m below its level.

In the paper recipe (`paper.json`), each piece stands on the highest ground under its own plan, with a stone skirt on the low side. Krishna Mandir, its pillar, its lions and its stair plinth are different: they stand at the anchor height. The ground under them is level within 0.15 m. With a ground fit, the walker can use less of the plinth of the temple.

## Build

```
bun run heroes build patan-durbar-square
# or directly
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P world/heroes/patan-durbar-square/build.py -- --out dist/heroes/patan-durbar-square/model.glb
```

The output is byte-for-byte reproducible:

- Every mesh is triangulated in the script.
- Lathed and ellipsoid parts are built vertex by vertex.
- Each placed part is built in its own bmesh and then appended to the per-material mesh. Vertices are never split by index, because bmesh reuses freed vertex slots.

The model is about 105,000 triangles and 6.3 MB, with 14 materials (palette colours) and one mesh per material.
