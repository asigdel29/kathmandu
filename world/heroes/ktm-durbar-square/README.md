# Kathmandu Durbar Square: Hanuman Dhoka, Taleju, Kumari Ghar, Kasthamandap, Maju Dega

Tier A landmark on tile `x14_y17`. `build.py` models the palace and the temples of the square as one model, each building at its OpenStreetMap position:

- **Hanuman Dhoka palace**: the wings round Nasal Chowk, with the white four-storey west range and the north range. The Hanuman Dhoka gate is a painted and gilt doorway with lions, and Hanuman stands beside it on his plinth under a red umbrella. The other parts of the palace are:
  - **Gaddi Baithak**: the white neo-classical front on the square, with a colonnade.
  - **Basantapur tower**: the nine-storey tower, with a skirt roof over its brick block and three tiered storeys above.
  - **Panch Mukhi Hanuman**: the round five-roofed tower in the corner of Nasal Chowk.
  - **Degutaleju**: its three copper roofs rise from the palace roof.
  - **The other courts**: the brick ranges of Lohan Chowk (with two corner towers), Mul Chowk and Mohan Chowk.
  - **Pratap Malla's column** in front of Degutaleju.
- **Taleju**: three copper roofs with gilt hips and a gajur, about 33 m above the square. The temple stands on a twelve-stage plinth with a walled ninth stage. Twelve small two-roofed shrines stand on the eighth stage. The compound wall has the gate on the south and a tiled shop arcade along the south and west sides.
- **Kumari Ghar**: a three-storey brick quadrangle round its courtyard, with carved windows. The door on the north front has a torana, and two white lions guard the steps.
- **Kasthamandap**, as rebuilt: an open timber ground floor with posts round a brick core, a balcony on the first floor, three tile roofs with red valances, and lions at the east steps.
- **Maju Dega**: three tile roofs on a colonnaded ground storey, standing on the nine-stage plinth with a stair and white rails on the east side.
- **The other temples of the square**:
  - Trailokya Mohan Narayan, with the kneeling Garuda in front.
  - The Narayan temple.
  - Shiva Parvati, with the two figures at the upper window.
  - Jagannath, Gopinath, and Kageshwor with its white shikhara.
  - The Kal Bhairab image.
  - The Taleju bell.
  - The Laxmi Narayan sattal.
  - The small white shikhara beside Maju Dega.
  - Two stone platforms.

## Layout and terrain

The anchor (`lat`/`lon` in `hero.json`) is the hero point of the square, 27.7043 N 85.3070 E, inside the palace west of Nasal Chowk. Every building is laid out in its own frame, with its centre and turn read from its OSM outline. The palace frame is turned 10° clockwise from north, and the wings are rectangles taken from the outlines of the palace buildings. The model is built in Blender's frame (X east, Y north, Z up, metres), and the glTF export turns it into the world frame, so `rotationDeg` is 0.

The square is not flat: the rendered ground varies by about ±4 m around the anchor. `build.py` carries the 12.5 m heightmap of `x14_y17` around the anchor (`HM`) and samples it under each building. Every floor sits on the highest ground under its outline, and walls and plinths run 1 m below the lowest ground.

## Footprint

The footprint follows the edge of the square and the palace. The next tile build removes the 33 OSM buildings whose centroids fall inside it, and the model rebuilds every one of them: the five landmarks, the palace outlines, the temples listed above and two platforms. The houses round the square stay, and the ring is drawn round them. The houses kept that way include the ones between Kal Bhairab and Gopinath, the buildings by Kumari Ghar, and the Krishna and Saraswati temples east of the Taleju bell.

## Build

```
bun run heroes build ktm-durbar-square
# or directly
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P world/heroes/ktm-durbar-square/build.py -- --out dist/heroes/ktm-durbar-square/model.glb
```

The output is byte-for-byte reproducible. Every mesh is triangulated in the script, and the round parts are built vertex by vertex. The model is about 48,000 triangles and 2.9 MB, with 18 palette materials and one mesh per material. Windows are single faces set off the walls.
