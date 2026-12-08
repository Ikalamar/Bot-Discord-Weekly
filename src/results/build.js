// Prepare la publication des resultats d'un tournoi : lecture des brackets sur
// start.gg, choix des personnages, generation d'un graph par bracket et du
// message qui les accompagne. N'envoie rien sur Discord.

const fs = require('fs');
const { escapeMarkdown } = require('discord.js');
const { TOP8_FILE } = require('../paths');
const { queryStartgg, slugFromUrl } = require('../startgg/public-api');
const { findExistingMatch } = require('../startgg/duplicate-check');
const { detectType } = require('../startgg/tournament');
const sheets = require('../sheets');
const top8er = require('./top8er');

const MEDALS = ['🥇', '🥈', '🥉'];

// Comparaison tolerante : casse, espaces, ponctuation, "&" / "and".
const normalize = (value) =>
  String(value ?? '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\p{N}]/gu, '');

// Pseudo affichable sur Discord sans mise en forme ni mention involontaire.
const safe = (name) => escapeMarkdown(name).replace(/@/g, '@​');

/**
 * Slug du tournoi d'une ligne du sheet.
 * @returns {Promise<string|null>}  null = introuvable.
 * @throws si la recherche a echoue (voir duplicate-check.js).
 */
async function findResultsSlug(name) {
  const match = await findExistingMatch(name);
  return match ? slugFromUrl(match.url) : null;
}

async function fetchTournament(slug) {
  const data = await queryStartgg(
    `query($slug:String!){tournament(slug:$slug){name slug city startAt timezone
       events{id name state numEntrants videogame{id}}}}`,
    { slug },
  );
  if (!data.tournament) throw new Error(`Tournoi introuvable sur start.gg : ${slug}`);
  return data.tournament;
}

async function fetchStandings(eventId) {
  const data = await queryStartgg(
    `query($id:ID!){event(id:$id){standings(query:{page:1,perPage:8}){
       nodes{placement entrant{id name participants{gamerTag
         user{authorizations(types:[TWITTER]){externalUsername}}}}}}}}`,
    { id: eventId },
  );
  return [...(data.event?.standings?.nodes || [])].sort((a, b) => a.placement - b.placement);
}

/** Personnage le plus joue par entrant d'apres les games reportes dans le bracket. */
async function fetchReportedCharacters(eventId, videogameId) {
  const counts = new Map();
  for (let page = 1, totalPages = 1; page <= totalPages; page++) {
    const data = await queryStartgg(
      `query($id:ID!,$page:Int){event(id:$id){sets(page:$page,perPage:25){
         pageInfo{totalPages} nodes{games{selections{entrant{id} selectionValue}}}}}}`,
      { id: eventId, page },
    );
    const sets = data.event?.sets;
    totalPages = sets?.pageInfo?.totalPages || 0;
    for (const set of sets?.nodes || []) {
      for (const game of set.games || []) {
        for (const selection of game.selections || []) {
          const entrantId = selection.entrant?.id;
          if (!entrantId) continue;
          const perEntrant = counts.get(entrantId) || new Map();
          perEntrant.set(selection.selectionValue, (perEntrant.get(selection.selectionValue) || 0) + 1);
          counts.set(entrantId, perEntrant);
        }
      }
    }
  }
  if (counts.size === 0) return new Map();

  const data = await queryStartgg(`query($id:ID!){videogame(id:$id){characters{id name}}}`, { id: videogameId });
  const names = new Map((data.videogame?.characters || []).map((c) => [Number(c.id), c.name]));
  return new Map(
    [...counts].map(([entrantId, perEntrant]) => {
      const [value] = [...perEntrant].sort((a, b) => b[1] - a[1])[0];
      return [entrantId, names.get(Number(value))];
    }),
  );
}

/**
 * Personnage de chaque joueur du top 8 : l'onglet Mains d'abord, sinon ce qui a
 * ete reporte dans le bracket, sinon case vide.
 */
async function buildPlayers({ event, gameKey, standings, mains, gameData, warnings }) {
  const findCharacter = (name) => gameData.characters.find((c) => normalize(c) === normalize(name)) || null;
  let reported = null; // charge seulement si l'onglet Mains ne suffit pas
  const missing = [];
  const players = [];

  for (const { entrant } of standings) {
    const tags = entrant.participants.map((p) => p.gamerTag.trim());
    const name = tags.join(' / ');
    const twitter = tags.length === 1 ? entrant.participants[0].user?.authorizations?.[0]?.externalUsername : null;
    const player = {
      name,
      teamName: entrant.name?.trim() || name, // "TEAM | Pseudo"
      handle: twitter ? `@${twitter}` : '',
      character: null,
      skin: 0,
    };
    players.push(player);
    if (tags.length > 1) continue; // equipe : pas de personnage unique

    const row = mains.find((m) => normalize(m.game) === normalize(gameKey) && normalize(m.name) === normalize(name));
    if (row?.character) {
      player.character = findCharacter(row.character);
      if (!player.character) {
        warnings.push(`Onglet Mains : personnage inconnu "${row.character}" pour ${safe(name)} (${gameKey}).`);
      }
    }

    if (player.character) {
      const variants = gameData.colors?.[player.character]?.length || 1;
      const skin = Number(row.skin || 0);
      if (Number.isInteger(skin) && skin >= 0 && skin < variants) player.skin = skin;
      else warnings.push(`Onglet Mains : skin "${row.skin}" invalide pour ${safe(name)} (${gameKey}), 0 utilisé.`);
      continue;
    }

    reported ??= await fetchReportedCharacters(event.id, event.videogame.id);
    player.character = findCharacter(reported.get(entrant.id));
    if (!player.character) missing.push(safe(name));
  }

  if (missing.length) warnings.push(`${gameKey} : pas de personnage pour ${missing.join(', ')}.`);
  return players;
}

function title(type, tournamentName) {
  const number = tournamentName.match(/#\s*(\d+)/)?.[1];
  return number ? `${type} #${number}` : tournamentName;
}

/**
 * @param {string} slug  "tournament/xxx"
 * @returns {Promise<
 *   { status: 'ready', name: string, content: string, files: { name: string, data: Buffer }[], warnings: string[] } |
 *   { status: 'unfinished'|'unconfigured'|'empty', name: string, detail: string }
 * >}
 */
async function buildResults(slug) {
  const config = JSON.parse(fs.readFileSync(TOP8_FILE, 'utf8'));
  const tournament = await fetchTournament(slug);
  const type = detectType(tournament.name);
  const name = title(type, tournament.name);

  // Un bracket par jeu configure, dans l'ordre de la config. Un event a moins de
  // 2 inscrits n'a pas de bracket et ne doit pas bloquer les autres.
  const brackets = Object.entries(config.games).flatMap(([gameKey, game]) => {
    const events = (tournament.events || []).filter(
      (e) => e.videogame?.id === game.videogameId && (e.numEntrants || 0) >= 2,
    );
    return events.map((event) => ({
      gameKey,
      game,
      event,
      label: events.length > 1 ? `${gameKey} (${event.name})` : gameKey,
    }));
  });
  if (brackets.length === 0) {
    return { status: 'empty', name, detail: `aucun bracket ${Object.keys(config.games).join(' / ')} avec au moins 2 inscrits` };
  }

  const unfinished = brackets.filter((b) => b.event.state !== 'COMPLETED');
  if (unfinished.length) {
    return { status: 'unfinished', name, detail: unfinished.map((b) => b.label).join(', ') };
  }

  const series = config.series[type];
  if (!series) return { status: 'unconfigured', name, detail: type };
  // Reglages propres au bot ; le reste est passe tel quel a top8er.
  const { teamTags, socials, ...style } = series;

  const warnings = [];
  let mains = [];
  try {
    mains = await sheets.getMains();
  } catch (err) {
    warnings.push(`Onglet Mains illisible (${err.message}).`);
  }

  const date = new Date(tournament.startAt * 1000).toLocaleDateString('fr-FR', {
    timeZone: tournament.timezone || 'Europe/Paris',
  });

  const blocks = [];
  const files = [];
  for (const { gameKey, game, event, label } of brackets) {
    const standings = await fetchStandings(event.id);
    const gameData = await top8er.getGameData(game.top8er);
    const players = await buildPlayers({ event, gameKey, standings, mains, gameData, warnings });

    const data = await top8er.generate({
      template: config.template,
      game: game.top8er,
      players: players.map((p) => ({
        ...p,
        name: teamTags ? p.teamName : p.name,
        handle: socials ? p.handle : '',
      })),
      options: {
        ...style,
        topright: `start.gg/${tournament.slug}`,
        bottomleft: [date, tournament.city, `${event.numEntrants} participants`].filter(Boolean).join(' - '),
      },
    });

    files.push({ name: `top8-${normalize(label)}.png`, data });
    blocks.push([`${label} :`, ...players.slice(0, 3).map((p, i) => `${MEDALS[i]}${safe(p.name)}`)].join('\n'));
  }

  return {
    status: 'ready',
    name,
    content: `Résultat de la weekly ${name}\n${blocks.join('\n\n')}`,
    files,
    warnings,
  };
}

module.exports = { buildResults, findResultsSlug };
