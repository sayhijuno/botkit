import { readdir, stat } from "node:fs/promises"
import { join } from "node:path"
import { REST, Routes } from "discord.js"
import type { RESTPostAPIApplicationCommandsJSONBody } from "discord-api-types/v10"
import type { Command, CommandGroup, CommandMapEntry, Logger, Subcommand } from "./types"

/** Returned by {@link loadCommands}. */
export interface LoadResult {
  commandMap: Map<string, CommandMapEntry>
  builders: RESTPostAPIApplicationCommandsJSONBody[]
}

function warn(logger: Logger | undefined, msg: string) {
  logger ? logger.warn(msg) : console.warn(msg)
}

function isCommand(mod: unknown): mod is Command {
  return typeof mod === "object" && mod !== null && "data" in mod && "execute" in mod && typeof (mod as Command).execute === "function"
}

function isCommandGroup(mod: unknown): mod is CommandGroup {
  return typeof mod === "object" && mod !== null && "data" in mod && !("execute" in mod)
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

/** Handles both ESM default exports and CJS module.exports shapes */
function resolveDefault(mod: Record<string, unknown>): unknown {
  return "default" in mod ? mod.default : mod
}

async function loadChatCommands(chatPath: string, logger?: Logger): Promise<LoadResult> {
  const commandMap = new Map<string, CommandMapEntry>()
  const builders: RESTPostAPIApplicationCommandsJSONBody[] = []

  let entries: string[]
  try {
    entries = await readdir(chatPath)
  } catch {
    warn(logger, `[botkit] Could not read chat commands directory: ${chatPath}`)
    return { commandMap, builders }
  }

  for (const entry of entries) {
    const fullPath = join(chatPath, entry)
    const isDir = await isDirectory(fullPath)

    if (isDir) {
      const indexPath = join(fullPath, "index.ts")
      let indexMod: Record<string, unknown>
      try {
        indexMod = await import(indexPath)
      } catch {
        warn(logger, `[botkit] Skipping "${entry}/" — no index.ts found (or failed to import)`)
        continue
      }

      const group = resolveDefault(indexMod)
      if (!isCommandGroup(group)) {
        warn(logger, `[botkit] Skipping "${entry}/" — index.ts does not export a valid CommandGroup`)
        continue
      }

      const groupName = group.data.name
      const groupBuilder = group.data

      const subEntries = (await readdir(fullPath)).filter((f) => f !== "index.ts" && f !== "index.js" && /\.(ts|js)$/.test(f))

      for (const subFile of subEntries) {
        const subPath = join(fullPath, subFile)
        const subMod = (await import(subPath)) as Record<string, unknown>
        const sub = resolveDefault(subMod)

        if (!isCommand(sub)) {
          throw new Error(`[botkit] Subcommand file "${subFile}" in group "${groupName}" does not export { data, execute }`)
        }

        const subcommand = sub as unknown as Subcommand
        groupBuilder.addSubcommand(subcommand.data as unknown as Parameters<typeof groupBuilder.addSubcommand>[0])
        commandMap.set(`${groupName}.${subcommand.data.name}`, subcommand)
      }

      builders.push(groupBuilder.toJSON())
    } else if (/\.(ts|js)$/.test(entry)) {
      const mod = (await import(fullPath)) as Record<string, unknown>
      const cmd = resolveDefault(mod)

      if (!isCommand(cmd)) {
        throw new Error(`[botkit] Command file "${entry}" does not export { data, execute }`)
      }

      commandMap.set((cmd as Command).data.name, cmd as Command)
      builders.push((cmd as Command).data.toJSON())
    }
  }

  return { commandMap, builders }
}

/** Discovers and loads commands from `{commandsPath}/chat/`. */
export async function loadCommands(commandsPath: string, logger?: Logger): Promise<LoadResult> {
  const commandMap = new Map<string, CommandMapEntry>()
  const builders: RESTPostAPIApplicationCommandsJSONBody[] = []

  const chatResult = await loadChatCommands(join(commandsPath, "chat"), logger)

  for (const [key, cmd] of chatResult.commandMap) commandMap.set(key, cmd)
  builders.push(...chatResult.builders)

  return { commandMap, builders }
}

/** Registers slash commands with the Discord API. Replaces all existing global commands. */
export async function registerCommands(token: string, clientId: string, commands: RESTPostAPIApplicationCommandsJSONBody[]) {
  const rest = new REST({ version: "10" }).setToken(token)
  await rest.put(Routes.applicationCommands(clientId), { body: commands })
}
