import type { AutocompleteInteraction, ChatInputCommandInteraction, Client, Interaction, MessageContextMenuCommandInteraction, UserContextMenuCommandInteraction } from "discord.js"
import { MessageFlags } from "discord-api-types/v10"
import type { Command, CommandMapEntry, ContextMenuCommand, Logger, Subcommand } from "./types"

/** Options for {@link createInteractionHandler}. */
export interface HandlerOptions {
  /** Reply content when a command throws. Defaults to "Something went wrong. Please try again." */
  errorMessage?: string
  logger?: Logger
}

type RepliableInteraction = ChatInputCommandInteraction | UserContextMenuCommandInteraction | MessageContextMenuCommandInteraction

function commandKey(interaction: ChatInputCommandInteraction | AutocompleteInteraction): string {
  const parts = [interaction.commandName]
  const group = interaction.options.getSubcommandGroup(false)
  const sub = interaction.options.getSubcommand(false)
  if (group) parts.push(group)
  if (sub) parts.push(sub)
  return parts.join(".")
}

/** Returns an `interactionCreate` handler that routes slash commands, context menu commands, and autocomplete to registered commands. */
export function createInteractionHandler(commandMap: Map<string, CommandMapEntry>, client: Client<true>, options?: HandlerOptions): (interaction: Interaction) => Promise<void> {
  const errorMessage = options?.errorMessage ?? "Something went wrong. Please try again."
  const logger = options?.logger

  async function run(interaction: RepliableInteraction, key: string, exec: (entry: CommandMapEntry) => Promise<void>): Promise<void> {
    const command = commandMap.get(key)
    if (!command) {
      logger?.error({ key }, `[botkit] No handler registered for command "${key}"`)
      await interaction.reply({ content: "Unknown command.", flags: MessageFlags.Ephemeral })
      return
    }

    logger?.info(`[botkit] Running command "${key}"`)

    try {
      await exec(command)
    } catch (err) {
      logger?.error({ err, key }, `[botkit] Command "${key}" threw an error`)
      const respond = interaction.replied || interaction.deferred ? interaction.followUp.bind(interaction) : interaction.reply.bind(interaction)
      await respond({ content: errorMessage, flags: MessageFlags.Ephemeral })
    }
  }

  return async (interaction: Interaction) => {
    if (interaction.isChatInputCommand()) {
      const key = commandKey(interaction)
      await run(interaction, key, (entry) => (entry as Command | Subcommand).execute(interaction, client))
      return
    }

    if (interaction.isUserContextMenuCommand() || interaction.isMessageContextMenuCommand()) {
      const key = `${interaction.isUserContextMenuCommand() ? "user" : "message"}:${interaction.commandName}`
      await run(interaction, key, (entry) => (entry as ContextMenuCommand).execute(interaction, client))
      return
    }

    if (interaction.isAutocomplete()) {
      const entry = commandMap.get(commandKey(interaction)) as Command | Subcommand | undefined
      try {
        if (entry?.autocomplete) await entry.autocomplete(interaction, client)
        else await interaction.respond([])
      } catch (err) {
        logger?.error({ err, command: interaction.commandName }, `[botkit] Autocomplete for "${interaction.commandName}" threw an error`)
        if (!interaction.responded) await interaction.respond([])
      }
    }
  }
}
