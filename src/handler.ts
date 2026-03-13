import { type Client, type Interaction, MessageFlags } from "discord.js"
import type { CommandMapEntry, Logger } from "./types"

/** Options for {@link createInteractionHandler}. */
export interface HandlerOptions {
  /** Reply content when a command throws. Defaults to "Something went wrong. Please try again." */
  errorMessage?: string
  logger?: Logger
}

/** Returns an `interactionCreate` handler that routes slash commands to registered commands. */
export function createInteractionHandler(commandMap: Map<string, CommandMapEntry>, client: Client<true>, options?: HandlerOptions): (interaction: Interaction) => Promise<void> {
  const errorMessage = options?.errorMessage ?? "Something went wrong. Please try again."
  const logger = options?.logger

  return async (interaction: Interaction) => {
    if (!interaction.isChatInputCommand()) return

    const parts = [interaction.commandName]
    const group = interaction.options.getSubcommandGroup(false)
    const sub = interaction.options.getSubcommand(false)
    if (group) parts.push(group)
    if (sub) parts.push(sub)
    const key = parts.join(".")

    const command = commandMap.get(key)

    if (!command) {
      logger?.error({ key }, `[botkit] No handler registered for command "${key}"`)
      await interaction.reply({ content: "Unknown command.", flags: MessageFlags.Ephemeral })
      return
    }

    logger?.info(`[botkit] Running command "${key}"`)

    try {
      await command.execute(interaction, client)
    } catch (err) {
      logger?.error({ err, key }, `[botkit] Command "${key}" threw an error`)
      const respond = interaction.replied || interaction.deferred ? interaction.followUp.bind(interaction) : interaction.reply.bind(interaction)
      await respond({ content: errorMessage, flags: MessageFlags.Ephemeral })
    }
  }
}
