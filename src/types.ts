import type { ChatInputCommandInteraction, Client, SlashCommandBuilder, SlashCommandOptionsOnlyBuilder, SlashCommandSubcommandBuilder, SlashCommandSubcommandsOnlyBuilder } from "discord.js"

/** pino-compatible log function. */
export type LogFn = (obj: object | string, msg?: string) => void

/** pino-compatible logger interface. */
export interface Logger {
  info: LogFn
  warn: LogFn
  error: LogFn
}

/** Use this as the `data` type when you've chained options onto a `SlashCommandBuilder`. */
export type AnySlashCommandBuilder = SlashCommandBuilder | SlashCommandOptionsOnlyBuilder | SlashCommandSubcommandsOnlyBuilder

/** A top-level slash command with data and an execute handler. */
export interface Command {
  data: AnySlashCommandBuilder
  execute(interaction: ChatInputCommandInteraction, client?: Client<true>): Promise<void>
}

/** A subcommand within a command group. */
export interface Subcommand {
  data: SlashCommandSubcommandBuilder
  execute(interaction: ChatInputCommandInteraction, client?: Client<true>): Promise<void>
}

/** A command group containing subcommands. */
export interface CommandGroup {
  data: SlashCommandBuilder
}

export type CommandMapEntry = Command | Subcommand
