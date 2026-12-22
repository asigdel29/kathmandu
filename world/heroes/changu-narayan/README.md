# Changu Narayan

Tier B landmark on tile `x29_y18`, built from the recipe `paper.json` (kit: `ensemble`, with no model file). Sources are in `hero.json` `references`.

## What the recipe builds

- **Temple**: a `pagoda` of 2 tiers with brick walls and kraft tile roofs, on a stepped stone podium. The front faces west-north-west, to the main door.
- **Lions**: a pair of `lion` cards, one each side of the front steps.
- **Pillar**: a `column` with a kneeling gilt figure, for the pillar with the kneeling statues of the king and queen in front of the temple.
- **Court**: a `terrace` site, a paved apron on the hilltop under the temple and in front of it.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Tiers | 2 roofs, square plan | Wikipedia ("pagoda-style roof design with two levels"); Commons photo 3566057331 |
| Plinth | About 4 ft (1.2 m) high, a wide platform | Wikipedia |
| Front | West: steps up to the main door, a stone lion on a pedestal each side | Commons photo Garuda Narayana 64 west |
| Plan and axis | Roof outline 15 m by 14.8 m, sides at 14.7 deg and 104.7 deg | OpenStreetMap way 186264410 |
| Statues | Kneeling statues of the king and queen | OpenStreetMap node 6502174565 |
| Roofs | Clay tile lower roof with deep eaves on carved struts, a gilt finial | Commons photo 3566057331 |

The sources do not give the height. The recipe uses an estimate from the photos, with a 2 m door as the scale: about 16 m to the tip of the finial.

- `pagoda`: walls 9.6 m square, `storeyHeight` 5.2 m, `taper` 0.75, `shrink` 0.6, `overhang` 2.6 m. The lower eaves are 14.8 m square, the roof outline in OpenStreetMap. The upper storey is 7.2 m square and 3.1 m high. `finial` 3 m.
- `podium`: 4 levels of 0.24 m (0.3 m with the lid card), each 0.5 m out from the one above: 1.2 m high, 13.6 m square at the foot.
- Lions: 1.4 m high, 1.8 m each side of the axis, 0.6 m in front of the podium.
- Pillar: 6 m, 10 m in front of the temple centre and 3 m north of the axis.

## Terrace and ground

The temple stands on the top of the Changu hill. The page prints the hill as card layers every 8 m, and the whole court is on one layer. The ground model under the temple is up to 2.7 m above that layer top. A part stands on the terrace lid, and the lid cannot be lower than the anchor ground. So the anchor is a point of the court where the ground model is level with the layer top: 15 m west and 10 m south of the temple centre. The lid is at 0.23 m, 0.12 m over the layer top (0.11 m over the anchor), and its walls reach 0.6 m under the anchor. The apron, the podium, the lions and the pillar stand on the visible court.

The footprint is a rectangle on the temple axis: 13 m in front of the temple centre, 8.5 m behind it and 8.5 m to each side. It holds the podium, the lions and the pillar. The terrace walls stand on the footprint: no card corner is more than 0.04 m outside the ring, from any start corner and both windings.

The tile build removes two OpenStreetMap buildings inside the footprint: the temple (way 186264410) and a 5 m shrine on the axis in front of it (way 697671025). The other shrines of the court stay.

## Anchor

The anchor is 27.7162565, 85.4277447. The temple centre (OpenStreetMap way 186264410) is 27.7163470, 85.4278969. The point in `world/heroes/heroes.json` (27.7161, 85.4278) is about 29 m south-south-west of the temple centre. The tile does not change. That file is outside the paths of this card.

## Walk

The hero walks across the court to the foot of the podium. The game sets his feet on the printed layer top (the foot lift), and his walk height follows the ground model, which is higher than the podium here. So on the podium he is drawn at the level of the court, not on its steps. This is in the game code, not in the recipe.

## Limits of the kit

- The roof profile is fixed in the kit (0.42 of the storey height). The real roofs are steeper, with deep eaves on carved struts.
- The repousse gilt doors and windows, and the carved struts, are not printed.
- The podium steps on all four sides. The real plinth is a wall with steps on the front.
- The kneeling stone Garuda in front of the door and the Manadeva pillar are not built. The kit has one kneeling gilt figure, used for the king and queen.
- The shrines and the rest houses round the court are tile buildings.

## Check

```
bun run pipeline validate x29_y18
bun run pipeline validate --heroes changu-narayan
```
