import { Client, type ClientOptions } from "discord.js"
import { createInteractionHandler } from "./handler"
import { registerEvents } from "./loader"
import type { CommandMapEntry, EventMapEntry, Logger } from "./types"

/** Options used by {@link FrameworkClient}. */
export interface FrameworkClientOptions {
  /** Passed directly to the discord.js `Client` constructor. */
  clientOptions: ClientOptions
  logger?: Logger
  /** Reply content when a command throws. Defaults to "Something went wrong. Please try again." */
  errorMessage?: string
  /** Command map to register on construction. Can also be set later via {@link FrameworkClient.setCommandMap}. */
  commands?: Map<string, CommandMapEntry>
  /** Event map to register on construction. Can also be set later via {@link FrameworkClient.setEventMap}. */
  events?: Map<string, EventMapEntry>
}

/** discord.js Client with built in routing. */
export class FrameworkClient extends Client<true> {
  readonly logger: Logger | undefined
  private readonly errorMessage: string | undefined

  constructor(options: FrameworkClientOptions) {
    super(options.clientOptions)
    this.logger = options.logger
    this.errorMessage = options.errorMessage
    if (options.commands) this.setCommandMap(options.commands)
    if (options.events) this.setEventMap(options.events)
  }

  setCommandMap(map: Map<string, CommandMapEntry>): void {
    this.on("interactionCreate", createInteractionHandler(map, this, { logger: this.logger, errorMessage: this.errorMessage }))
  }

  setEventMap(map: Map<string, EventMapEntry>): void {
    registerEvents(this, map, this.logger)
  }
}
