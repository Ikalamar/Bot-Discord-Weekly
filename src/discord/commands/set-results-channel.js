const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } = require('discord.js');
const { loadConfig, saveConfig } = require('../../config-store');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('set-results-channel')
    .setDescription('Configure le salon ou sont publies les graphs de resultats')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((opt) =>
      opt
        .setName('salon')
        .setDescription('Salon des resultats')
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
        .setRequired(true),
    )
    .addBooleanOption((opt) =>
      opt.setName('retirer').setDescription('Retirer le salon des resultats').setRequired(false),
    ),

  async execute(interaction) {
    const channel = interaction.options.getChannel('salon');
    const remove = interaction.options.getBoolean('retirer') || false;

    const config = loadConfig();
    config.resultsChannel = remove ? null : channel.id;
    saveConfig(config);

    await interaction.reply({
      content: remove ? 'Salon des resultats retire.' : `Salon des resultats : ${channel}.`,
      flags: MessageFlags.Ephemeral,
    });
  },
};
