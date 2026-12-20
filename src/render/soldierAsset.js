// Loads the baked rigged-soldier asset. The binary is inlined by Vite as a
// data URL so it loads the same from the dev server and from file:// in the
// packaged Electron app; this module is imported dynamically so it lands in
// its own chunk.
import meta from '../assets/models/soldier.json';
import binUrl from '../assets/models/soldier.bin?inline';
import { parseSoldier } from './soldierRig.js';

export async function loadSoldier() {
  const b64 = binUrl.slice(binUrl.indexOf(',') + 1);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return parseSoldier(meta, bytes);
}
