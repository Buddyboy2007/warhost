// Per-soldier face choices from an empire's `face` table (src/data/civs.js).
// The mask bits match the shader in unitMaterial.js: 1 moustache, 2 beard,
// 4 face paint.

export const FACE_BITS = { moustache: 1, beard: 2, paint: 4 };

// r1..r3 are independent random numbers in [0, 1).
export function faceLook(civ, r1, r2, r3) {
  const F = civ.face || {};
  const hairs = F.hair && F.hair.length ? F.hair : ['#2b2018'];
  const hair = hairs[Math.min(hairs.length - 1, Math.floor(r1 * hairs.length))];
  let mask = 0;
  const beard = r2 < (F.beardP ?? 0);
  // a full beard nearly always comes with a moustache
  if (beard) mask |= FACE_BITS.beard | FACE_BITS.moustache;
  else if (r3 < (F.moustacheP ?? 0)) mask |= FACE_BITS.moustache;
  if (F.paint && ((r1 * 7.31 + r3 * 3.17) % 1) < (F.paintP ?? 0)) mask |= FACE_BITS.paint;
  return { hair, mask };
}
