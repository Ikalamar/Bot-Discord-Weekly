const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const sheets = require('../../sheets');
const { slugFromUrl } = require('../../startgg/public-api');
const { findResultsSlug } = require('../../results/build');
const { publishResults } = require('../results');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('top8')
    .setDescription('Publie les resultats et graphs de top 8 sans attendre le lendemain')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption((opt) =>
      opt.setName('lien').setDescription('Lien start.gg du tournoi (par defaut : la derniere weekly)').setRequired(false),
    )
    .addBooleanOption((opt) =>
      opt.setName('republier').setDescription('Reposter des resultats deja publies').setRequired(false),
    ),

  async execute(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const url = interaction.options.getString('lien');
    let slug;
    if (url) {
      slug = slugFromUrl(url);
      if (!slug) {
        await interaction.editReply('Lien non reconnu : il faut un lien du type https://www.start.gg/tournament/...');
        return;
      }
    } else {
      const row = await sheets.getLastPlayedRow();
      if (!row) {
        await interaction.editReply('Aucune weekly passée trouvée dans le sheet.');
        return;
      }
      try {
        slug = await findResultsSlug(row.name);
      } catch (err) {
        console.error(`/top8 : recherche impossible pour "${row.name}":`, err.message);
        await interaction.editReply(`Recherche impossible sur start.gg : réessaie, ou précise l'option \`lien\`.`);
        return;
      }
      if (!slug) {
        await interaction.editReply(`**${row.name}** introuvable sur start.gg : précise l'option \`lien\`.`);
        return;
      }
    }

    const { report } = await publishResults(interaction.client, slug, {
      force: interaction.options.getBoolean('republier') || false,
    });
    await interaction.editReply(report.slice(0, 2000));
  },
};
