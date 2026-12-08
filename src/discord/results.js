// Publication des resultats d'un tournoi dans le salon dedie : un seul message
// avec les podiums et un graph de top 8 par bracket.

const { AttachmentBuilder } = require('discord.js');
const { loadConfig } = require('../config-store');
const { buildResults } = require('../results/build');
const { hasPostedResults, markResultsPosted } = require('../state');

const inFlight = new Set();

/**
 * Ne leve jamais : tout probleme est decrit dans `report`, a destination des TOs.
 * @param {import('discord.js').Client} client
 * @param {string} slug  "tournament/xxx"
 * @param {{ force?: boolean }} [opts]  `force` republie des resultats deja postes.
 * @returns {Promise<{ report: string, notify: boolean }>}  `notify` : a signaler
 *   dans le salon de controle quand personne n'a lance la demande.
 */
async function publishResults(client, slug, { force = false } = {}) {
  if (inFlight.has(slug)) return { report: 'Publication déjà en cours pour ce tournoi.', notify: false };
  if (!force && hasPostedResults(slug)) {
    return { report: 'Résultats déjà publiés (`/top8 republier:true` pour les reposter).', notify: false };
  }

  inFlight.add(slug);
  try {
    const { resultsChannel } = loadConfig();
    if (!resultsChannel) {
      return { report: '⚠️ Résultats non publiés : aucun salon configuré (`/set-results-channel`).', notify: true };
    }

    const results = await buildResults(slug);
    const header = `⚠️ **Résultats de ${results.name} non publiés**`;

    if (results.status === 'unfinished') {
      return {
        report: `${header} : bracket(s) pas terminé(s) : ${results.detail}.\nTerminez-les sur start.gg puis lancez \`/top8\`.`,
        notify: true,
      };
    }
    if (results.status === 'unconfigured') {
      return { report: `${header} : pas de visuel pour "${results.detail}" dans config/top8.json.`, notify: true };
    }
    if (results.status === 'empty') {
      return { report: `${header} : ${results.detail}.`, notify: true };
    }

    const channel = await client.channels.fetch(resultsChannel);
    await channel.send({
      content: results.content,
      files: results.files.map((f) => new AttachmentBuilder(f.data, { name: f.name })),
      allowedMentions: { parse: [] },
    });
    markResultsPosted(slug);

    const done = `✅ Résultats de ${results.name} publiés dans <#${resultsChannel}>.`;
    return {
      report: [done, ...results.warnings.map((w) => `• ${w}`)].join('\n'),
      notify: results.warnings.length > 0,
    };
  } catch (err) {
    console.error(`Publication des resultats echouee pour "${slug}":`, err.message);
    return {
      report: `⚠️ **Résultats non publiés** pour ${slug} : ${err.message}\nRelancez avec \`/top8\`.`,
      notify: true,
    };
  } finally {
    inFlight.delete(slug);
  }
}

module.exports = { publishResults };
