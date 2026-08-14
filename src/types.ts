import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  Client,
  ClientEvents,
  ContextMenuCommandBuilder,
  MessageContextMenuCommandInteraction,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandBuilder,
  SlashCommandSubcommandGroupBuilder,
  SlashCommandSubcommandsOnlyBuilder,
  UserContextMenuCommandInteraction
} from "discord.js"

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
  autocomplete?(interaction: AutocompleteInteraction, client?: Client<true>): Promise<void>
}

/** A subcommand within a command group. */
export interface Subcommand {
  data: SlashCommandSubcommandBuilder
  execute(interaction: ChatInputCommandInteraction, client?: Client<true>): Promise<void>
  autocomplete?(interaction: AutocompleteInteraction, client?: Client<true>): Promise<void>
}

/** A base command (folder `index.ts`) that owns subcommands. Discord makes the base itself unusable, so no execute. */
export interface CommandGroup {
  data: SlashCommandBuilder
}

/** A subcommand group (nested folder `index.ts`) that owns subcommands. Not itself executable. */
export interface SubcommandGroup {
  data: SlashCommandSubcommandGroupBuilder
}

/** A user- or message-context menu command with data and an execute handler. */
export interface ContextMenuCommand {
  data: ContextMenuCommandBuilder
  execute(interaction: UserContextMenuCommandInteraction | MessageContextMenuCommandInteraction, client?: Client<true>): Promise<void>
}

export type CommandMapEntry = Command | Subcommand | ContextMenuCommand

/** An event file's default export. `K` is the ClientEvents key matching the filename. */
export type EventHandler<K extends keyof ClientEvents> = (client: Client<true>, ...args: ClientEvents[K]) => Promise<void>

/** A loaded event file: its handler plus whether it registers via `client.once`. */
export interface EventMapEntry {
  handler: (client: Client<true>, ...args: any[]) => Promise<void>
  once: boolean
}
