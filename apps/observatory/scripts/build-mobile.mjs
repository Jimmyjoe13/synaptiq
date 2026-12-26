import { copyFile, mkdir, rename, rmdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { deflateSync } from 'node:zlib'
import { build } from 'vite'

const root = new URL('../', import.meta.url)
const out = new URL('dist-mobile/', root)
await build({ base: '/mobile/', build: {
  outDir: 'dist-mobile', emptyOutDir: true, copyPublicDir: false,
  rollupOptions: { input: resolve('mobile/index.html') },
} })
await rename(new URL('mobile/index.html', out), new URL('index.html', out))
await rmdir(new URL('mobile/', out))
await copyFile(new URL('mobile/sw.js', root), new URL('sw.js', out))
await mkdir(new URL('sylve/', out), { recursive: true })
for (const nom of ['animations.glb', 'armes.glb', 'combat.glb', 'gardien.glb', 'mage.glb', 'nomade.glb', 'rodeur.glb', 'LICENCE-personnages-KayKit.txt']) {
  await copyFile(new URL('public/sylve/' + nom, root), new URL('sylve/' + nom, out))
}
function morceau(nom, donnees) {
  const bloc = Buffer.concat([Buffer.from(nom), donnees])
  let crc = ~0
  for (const x of bloc) { crc ^= x; for (let b = 0; b < 8; b++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0) }
  const entete = Buffer.alloc(4), fin = Buffer.alloc(4)
  entete.writeUInt32BE(donnees.length); fin.writeUInt32BE((~crc) >>> 0)
  return Buffer.concat([entete, bloc, fin])
}
for (const taille of [192, 512]) {
  const donnees = Buffer.alloc(taille * (1 + taille * 3))
  const ion = Buffer.alloc(13)
  ion.writeUInt32BE(taille); ion.writeUInt32BE(taille, 4); ion[8] = 8; ion[9] = 2
  for (let y = 0; y < taille; y++) for (let x = 0; x < taille; x++) {
    const u = x / taille - .5, v = y / taille - .5
    const rayon = Math.hypot(u, v)
    const branche = Math.abs(Math.abs(u) + v * .55 - .075)
    const clair = rayon < .055 || Math.abs(rayon - .247) < .013 || (rayon < .225 && branche < .014)
    const i = y * (1 + taille * 3) + 1 + x * 3
    donnees[i] = clair ? 137 : 8; donnees[i+1] = clair ? 237 : 19; donnees[i+2] = clair ? 246 : 34
  }
  await writeFile(new URL('icon-' + taille + '.png', out), Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]), morceau('IHDR', ion), morceau('IDAT', deflateSync(donnees)), morceau('IEND', Buffer.alloc(0)),
  ]))
}
