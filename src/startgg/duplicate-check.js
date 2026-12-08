// Verification "ce tournoi existe-t-il deja ?", partagee par le cron
// automatique et la commande /next-tournament.
//
// Trois strategies successives : le slug devine via la session du bot (fiable
// meme si le nom reel differe legerement, et voit les tournois non publies), le
// meme slug via l'API publique (tournois publies, sans dependre de la session),
// puis la recherche publique par nom en secours pour les noms atypiques.
//
// "Introuvable" (null) et "recherche en echec" (exception) sont distincts : null
// n'est renvoye que si les trois ont repondu, sans quoi un tournoi existant
// serait recree en double.

const { queryStartgg, findTournamentByExactName } = require('./public-api');
const { findBySlugGuess, slugify } = require('./admin-api');

const TOURNAMENT_BY_SLUG_QUERY = `
  query TournamentBySlug($slug: String!) {
    tournament(slug: $slug) {
      slug
      startAt
      timezone
    }
  }
`;

async function findPublishedBySlug(name) {
  const data = await queryStartgg(TOURNAMENT_BY_SLUG_QUERY, { slug: `tournament/${slugify(name)}` });
  const t = data.tournament;
  // `null` = pas de tournoi a ce slug ; champ absent = reponse inexploitable.
  if (t === undefined) throw new Error('Reponse start.gg sans champ "tournament".');
  if (!t) return null;
  return { url: `https://www.start.gg/${t.slug}`, published: true, startAt: t.startAt ?? null, timezone: t.timezone ?? null };
}

async function findPublishedByName(name) {
  const byName = await findTournamentByExactName(name);
  return byName && { ...byName, published: true };
}

const STRATEGIES = [
  ['slug (session)', findBySlugGuess],
  ['slug (API publique)', findPublishedBySlug],
  ['nom exact', findPublishedByName],
];

async function searchOnce(name) {
  const failures = [];
  for (const [label, search] of STRATEGIES) {
    try {
      const match = await search(name);
      if (match) return match;
    } catch (err) {
      console.warn(`Recherche par ${label} echouee pour "${name}":`, err.message);
      failures.push(`${label} : ${err.message}`);
    }
  }
  if (failures.length) throw new Error(failures.join(' ; '));
  return null;
}

/**
 * @param {string} name
 * @returns {Promise<{ url: string, published: boolean, startAt: number|null, timezone: string|null }|null>}
 *   null = le tournoi n'existe pas.
 * @throws si l'existence n'a pas pu etre verifiee, meme apres un second essai :
 *   l'appelant ne doit alors rien creer.
 */
async function findExistingMatch(name) {
  try {
    return await searchOnce(name);
  } catch {
    console.warn(`Recherche en echec pour "${name}", nouvel essai.`);
    return searchOnce(name);
  }
}

module.exports = { findExistingMatch };
