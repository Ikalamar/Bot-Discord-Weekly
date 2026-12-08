// Client de l'API de top8er.com (celle qu'utilise leur propre site). Non
// documentee : un changement de leur cote peut casser la generation.

const fs = require('fs');
const path = require('path');
const { ROOT } = require('../paths');

const BASE_URL = 'https://www.top8er.com/api';
const PLAYER_SLOTS = 8;
// Leur moteur plante (HTTP 500) si un joueur n'a pas exactement 3 cases
// personnage, meme vides.
const CHARACTER_SLOTS = 3;

async function request(url, init) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) });
  const text = await res.text();
  if (!res.ok) throw new Error(`top8er HTTP ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

/** Liste des personnages et variantes de couleur d'un jeu. */
function getGameData(game) {
  return request(`${BASE_URL}/game_data/${game}/?format=json`);
}

const imageOption = (relativePath) => ({
  name: path.basename(relativePath),
  base64: fs.readFileSync(path.join(ROOT, relativePath)).toString('base64'),
});

/**
 * @param {{ template: string, game: string,
 *           players: { name: string, character: string|null, skin: number, handle?: string }[],
 *           options: object }} params  `options.logo` et `options.background` sont des chemins de fichiers.
 * @returns {Promise<Buffer>} image PNG
 */
async function generate({ template, game, players, options }) {
  // Moins de 8 joueurs : le template en impose 8, les cases restantes sont vides.
  const slots = Array.from({ length: PLAYER_SLOTS }, (_, i) => {
    const player = players[i];
    const character = Array(CHARACTER_SLOTS).fill(null);
    if (player?.character) character[0] = [player.character, player.skin];
    return { name: player?.name ?? '', character, social_handle: player?.handle ?? '' };
  });

  const payload = { ...options };
  for (const key of ['logo', 'background']) {
    if (payload[key]) payload[key] = imageOption(payload[key]);
  }

  const data = await request(`${BASE_URL}/generate/${template}/${game}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ players: slots, options: payload }),
  });
  return Buffer.from(data.base64_img, 'base64');
}

module.exports = { getGameData, generate };
