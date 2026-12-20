# Model credits

The rigged near-camera soldier is built from these CC0 1.0 (public domain)
packs by Quaternius (quaternius.com). No attribution is required; we credit
them anyway.

| Pack | Used for |
| --- | --- |
| Universal Base Characters (Standard) | head, hands and skin of the body |
| Modular Character Outfits - Fantasy (Standard), Peasant outfit | tunic, sleeves, trousers, boots and the skeleton |
| Universal Animation Library (Standard) | idle, guard, walk, jog, sprint, sword attack, jab, bow and crossbow aims and shots, death |

Shipped files, both written by `scripts/bake-models.mjs`:

- `soldier.json`: manifest (vertex, bone and clip tables, binary layout)
- `soldier.bin`: decimated mesh with vertex colours sampled from the pack
  textures, skin weights, bind matrices and the baked animation frames

Helmets, weapons and shields are Warhost's own procedural props
(`src/render/models.js`), pinned to the head and hand bones.

To rebuild after changing the bake, download the three packs and run:

```bash
node scripts/bake-models.mjs <folder holding the unzipped packs>
```
