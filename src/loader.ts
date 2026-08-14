import type { Dirent } from "node:fs"
import { readdir } from "node:fs/promises"
import { join } from "node:path"
import { type Client, Events, REST } from "discord.js"
import { ApplicationCommandType, type RESTPostAPIApplicationCommandsJSONBody, Routes } from "discord-api-types/v10"
import type { Command, CommandGroup, CommandMapEntry, ContextMenuCommand, EventMapEntry, Logger, Subcommand, SubcommandGroup } from "./types"

/** Returned by {@link loadCommands}. */
export interface LoadResult {
  commandMap: Map<string, CommandMapEntry>
  builders: RESTPostAPIApplicationCommandsJSONBody[]
}

type Entries = [string, CommandMapEntry][]

/** Handles both ESM default exports and CJS module.exports shapes */
function resolveDefault(mod: Record<string, unknown>): unknown {
  return "default" in mod ? mod.default : mod
}

function isExecutable(mod: unknown): mod is Command {
  return typeof mod === "object" && mod !== null && "data" in mod && "execute" in mod && typeof (mod as Command).execute === "function"
}

function isContainer(mod: unknown): mod is { data: unknown } {
  return typeof mod === "object" && mod !== null && "data" in mod && !("execute" in mod)
}

function isCommandFile(name: string): boolean {
  return /\.(ts|js)$/.test(name) && !name.endsWith(".d.ts")
}

function isIndexFile(name: string): boolean {
  return name === "index.ts" || name === "index.js"
}

async function importIndex(dir: string, dirEntries: Dirent[]): Promise<unknown> {
  const indexEntry = dirEntries.find((entry) => entry.isFile() && isIndexFile(entry.name))
  if (!indexEntry) return null
  return resolveDefault((await import(join(dir, indexEntry.name))) as Record<string, unknown>)
}

async function importCommand(path: string): Promise<Command> {
  const cmd = resolveDefault((await import(path)) as Record<string, unknown>)
  if (!isExecutable(cmd)) throw new Error(`[botkit] "${path}" does not export { data, execute }`)
  return cmd
}

/** Loads a subcommand group (nested folder): its `index.ts` is the group builder, its files are subcommands. */
async function loadGroupDir(dir: string, commandName: string, label: string): Promise<[SubcommandGroup["data"], Entries]> {
  const dirEntries = await readdir(dir, { withFileTypes: true })
  const index = await importIndex(dir, dirEntries)
  if (!isContainer(index)) throw new Error(`[botkit] Subcommand group "${label}/" has no valid index.{ts,js} exporting a SubcommandGroup`)

  const group = (index as SubcommandGroup).data
  const entries: Entries = []

  for (const entry of dirEntries) {
    if (isIndexFile(entry.name)) continue
    if (entry.isDirectory()) throw new Error(`[botkit] "${label}/${entry.name}/" nests too deep — Discord supports only command → group → subcommand`)
    if (!isCommandFile(entry.name)) continue

    const sub = (await importCommand(join(dir, entry.name))) as unknown as Subcommand
    group.addSubcommand(sub.data as unknown as Parameters<typeof group.addSubcommand>[0])
    entries.push([`${commandName}.${group.name}.${sub.data.name}`, sub])
  }

  if (entries.length === 0) throw new Error(`[botkit] Subcommand group "${label}/" has no subcommands`)
  return [group, entries]
}

/** Loads a command folder: its `index.ts` is the base command, files are subcommands, subfolders are subcommand groups. */
async function loadCommandDir(dir: string, folder: string): Promise<{ builder: RESTPostAPIApplicationCommandsJSONBody; entries: Entries }> {
  const dirEntries = await readdir(dir, { withFileTypes: true })
  const index = await importIndex(dir, dirEntries)
  if (!isContainer(index)) throw new Error(`[botkit] "${folder}/" has no valid index.{ts,js} exporting a CommandGroup`)

  const command = (index as CommandGroup).data
  const entries: Entries = []
  let leaves = 0

  for (const entry of dirEntries) {
    if (isIndexFile(entry.name)) continue

    if (entry.isDirectory()) {
      const [group, groupEntries] = await loadGroupDir(join(dir, entry.name), command.name, `${folder}/${entry.name}`)
      command.addSubcommandGroup(group as unknown as Parameters<typeof command.addSubcommandGroup>[0])
      entries.push(...groupEntries)
      leaves += groupEntries.length
    } else if (isCommandFile(entry.name)) {
      const sub = (await importCommand(join(dir, entry.name))) as unknown as Subcommand
      command.addSubcommand(sub.data as unknown as Parameters<typeof command.addSubcommand>[0])
      entries.push([`${command.name}.${sub.data.name}`, sub])
      leaves++
    }
  }

  if (leaves === 0) throw new Error(`[botkit] Command "${folder}" has no subcommands`)
  return { builder: command.toJSON(), entries }
}

async function loadChatCommands(dir: string): Promise<{ entries: Entries; builders: RESTPostAPIApplicationCommandsJSONBody[] }> {
  const entries: Entries = []
  const builders: RESTPostAPIApplicationCommandsJSONBody[] = []

  let dirEntries: Dirent[]
  try {
    dirEntries = await readdir(dir, { withFileTypes: true })
  } catch {
    return { entries, builders }
  }

  for (const entry of dirEntries) {
    if (entry.isDirectory()) {
      const { builder, entries: dirEntriesResult } = await loadCommandDir(join(dir, entry.name), entry.name)
      builders.push(builder)
      entries.push(...dirEntriesResult)
    } else if (isCommandFile(entry.name)) {
      const cmd = await importCommand(join(dir, entry.name))
      entries.push([cmd.data.name, cmd])
      builders.push(cmd.data.toJSON())
    }
  }

  return { entries, builders }
}

async function loadContextCommands(dir: string, type: ApplicationCommandType, prefix: string): Promise<{ entries: Entries; builders: RESTPostAPIApplicationCommandsJSONBody[] }> {
  const entries: Entries = []
  const builders: RESTPostAPIApplicationCommandsJSONBody[] = []

  let dirEntries: Dirent[]
  try {
    dirEntries = await readdir(dir, { withFileTypes: true })
  } catch {
    return { entries, builders }
  }

  for (const entry of dirEntries) {
    if (!entry.isFile() || !isCommandFile(entry.name)) continue

    const cmd = (await importCommand(join(dir, entry.name))) as unknown as ContextMenuCommand
    const data = cmd.data
    if ("type" in data && data.type !== type) throw new Error(`[botkit] "${prefix}/${entry.name}" builder type does not match the ${prefix}/ folder`)
    builders.push(data.toJSON() as RESTPostAPIApplicationCommandsJSONBody)
    entries.push([`${prefix}:${data.name}`, cmd])
  }

  return { entries, builders }
}

/** Discovers and loads commands from `{commandsPath}/chat/`, `/user/`, and `/message/`. */
export async function loadCommands(commandsPath: string): Promise<LoadResult> {
  const parts = [
    await loadChatCommands(join(commandsPath, "chat")),
    await loadContextCommands(join(commandsPath, "user"), ApplicationCommandType.User, "user"),
    await loadContextCommands(join(commandsPath, "message"), ApplicationCommandType.Message, "message")
  ]

  const commandMap = new Map<string, CommandMapEntry>()
  const builders: RESTPostAPIApplicationCommandsJSONBody[] = []

  for (const part of parts) {
    builders.push(...part.builders)
    for (const [key, cmd] of part.entries) {
      if (commandMap.has(key)) throw new Error(`[botkit] Duplicate command key "${key}"`)
      commandMap.set(key, cmd)
    }
  }

  return { commandMap, builders }
}

const knownEvents = new Set<string>(Object.values(Events))

/** Discovers and loads event handlers from `eventsPath`. Each filename is a ClientEvents key; the file default-exports the handler and may `export const once = true`. */
export async function loadEvents(eventsPath: string, logger?: Logger): Promise<Map<string, EventMapEntry>> {
  const eventMap = new Map<string, EventMapEntry>()

  for (const entry of await readdir(eventsPath, { withFileTypes: true })) {
    if (!entry.isFile() || !isCommandFile(entry.name)) continue

    const eventName = entry.name.replace(/\.(ts|js)$/, "")
    if (!knownEvents.has(eventName)) throw new Error(`[botkit] "${entry.name}" is not a discord.js client event name`)
    if (eventMap.has(eventName)) throw new Error(`[botkit] Duplicate event "${eventName}"`)

    const mod = (await import(join(eventsPath, entry.name))) as Record<string, unknown>
    const handler = resolveDefault(mod)
    if (typeof handler !== "function") throw new Error(`[botkit] "${entry.name}" does not default-export an event handler`)

    eventMap.set(eventName, { handler: handler as EventMapEntry["handler"], once: mod.once === true })
    logger?.info(`[botkit] Loaded event "${eventName}"`)
  }

  return eventMap
}

/** Attaches loaded event handlers to a client. Handlers receive the client as their first argument; a handler that throws is logged, not crashed on. */
export function registerEvents(client: Client<true>, eventMap: Map<string, EventMapEntry>, logger?: Logger): void {
  for (const [eventName, { handler, once }] of eventMap) {
    const listener = (...args: unknown[]) => {
      handler(client, ...args).catch((err: unknown) => (logger ?? console).error({ err, event: eventName }, `[botkit] Event "${eventName}" handler threw an error`))
    }
    if (once) client.once(eventName, listener)
    else client.on(eventName, listener)
  }
}

/** Registers slash commands with the Discord API. Replaces all existing commands, globally or for one guild. */
export async function registerCommands(token: string, clientId: string, commands: RESTPostAPIApplicationCommandsJSONBody[], guildId?: string) {
  const rest = new REST({ version: "10" }).setToken(token)
  const route = guildId ? Routes.applicationGuildCommands(clientId, guildId) : Routes.applicationCommands(clientId)
  await rest.put(route, { body: commands })
}
