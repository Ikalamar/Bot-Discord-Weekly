const { SlashCommandBuilder, PermissionFlagsBits } = require('discord.js');
const sheets = require('../../sheets');
const tournament = require('../../startgg/tournament');
const { findExistingMatch } = require('../../startgg/duplicate-check');
const { loadConfig } = require('../../config-store');
const { askConfirmation, askCreateConfirmation } = require('../confirm');
const { notifyAdmin, searchFailedMessage } = require('../announce');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('next-tournament')
    .setDescription('Verifie le prochain tournoi Weekly du calendrier et propose de le creer')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),

  async execute(interaction) {
    await interaction.deferReply();

    let row;
    try {
      row = await sheets.getNextRow();
    } catch (err) {
      await interaction.editReply(`Impossible de lire le sheet : ${err.message}`);
      return;
    }

    if (!row) {
      await interaction.editReply('Aucun tournoi Weekly a venir trouve dans le sheet.');
      return;
    }

    // Meme verification que celle faite automatiquement chaque jour, pour ne jamais proposer de
    // creer un tournoi qui existe deja.
    let match;
    try {
      match = await findExistingMatch(row.name);
    } catch (err) {
      console.error(`Recherche impossible pour "${row.name}":`, err.message);
      await notifyAdmin(interaction.client, searchFailedMessage(row, err)).catch(() => {});
      await interaction.editReply(
        `⚠️ Impossible de vérifier si **${row.name}** existe déjà sur start.gg : rien n'est proposé. Réessayez dans quelques minutes.`,
      );
      return;
    }

    if (match) {
      const asked = await askConfirmation(interaction.client, row, match);

      const { controlChannel } = loadConfig();
      const controlRef = controlChannel ? `<#${controlChannel}>` : 'le salon de contrôle';
      const status = asked ? 'confirmation demandée' : 'validation de publication toujours en attente';
      await interaction.editReply(`🔎 **${row.name}** existe déjà — ${status} dans ${controlRef}.`);
      return;
    }

    let source;
    try {
      source = tournament.previewSource(row);
    } catch (err) {
      await interaction.editReply(`Impossible de choisir un modèle pour **${row.name}** : ${err.message}`);
      return;
    }
    await askCreateConfirmation(interaction, row, source);
  },
};
