# @hijuno/botkit

[![JSR](https://jsr.io/badges/@hijuno/botkit)](https://jsr.io/@hijuno/botkit)
[![JSR Score](https://jsr.io/badges/@hijuno/botkit/score)](https://jsr.io/@hijuno/botkit)
[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Minimal, filesystem-based bot framework for Discord — a thin wrapper around discord.js. Drop a file in a folder, get a command; same for gateway events. Slash commands, subcommand groups, context menus, and autocomplete all route to the right file, and won't allow you to shape your tree incorrectly.

## Install

```sh
npx jsr add @hijuno/botkit
```

## Quick start

Define a command as a file:

```ts
// commands/chat/ping.ts
import { SlashCommandBuilder } from "discord.js"
import type { Command } from "@hijuno/botkit"

export default {
  data: new SlashCommandBuilder().setName("ping").setDescription("Pong!"),
  async execute(interaction) {
    await interaction.reply("Pong!")
  },
} satisfies Command
```

Boot the bot:

```ts
import { GatewayIntentBits } from "discord.js"
import { FrameworkClient, loadCommands, registerCommands } from "@hijuno/botkit"

const { commandMap, builders } = await loadCommands("./commands")
await registerCommands(process.env.TOKEN, process.env.CLIENT_ID, builders)

const client = new FrameworkClient({
  clientOptions: { intents: [GatewayIntentBits.Guilds] },
  commands: commandMap,
})

await client.login(process.env.TOKEN)
```

## Commands

`loadCommands` reads three folders under the path you give it — `chat/` (slash commands), `user/` and `message/` (context menus), all optional. Within `chat/`, files are commands and subfolders are groups:

```
commands/
  chat/
    ping.ts               ->  /ping
    permissions/
      index.ts            ->  base command
      sync.ts             ->  /permissions sync
      user/
        index.ts          ->  subcommand group
        get.ts            ->  /permissions user get
  user/
    report.ts             ->  "Report User" on a user
  message/
    translate.ts          ->  "Translate" on a message
```

`loadCommands` enforces Discord's shape at load — nesting stops at command, group, subcommand, and base commands and groups aren't runnable on their own, so their `index.ts` has no `execute`. Anything off-pattern throws: a folder without a valid `index.ts`, a command or group with no subcommands, nesting past a single group, a duplicate key, or a file missing `{ data, execute }`.

### Subcommands

Give the folder an `index.ts` for the base command; the files beside it become its subcommands.

```ts
// commands/chat/permissions/index.ts
import { SlashCommandBuilder } from "discord.js"
import type { CommandGroup } from "@hijuno/botkit"

export default {
  data: new SlashCommandBuilder().setName("permissions").setDescription("Manage permissions"),
} satisfies CommandGroup
```

```ts
// commands/chat/permissions/sync.ts
import { SlashCommandSubcommandBuilder } from "discord.js"
import type { Subcommand } from "@hijuno/botkit"

export default {
  data: new SlashCommandSubcommandBuilder().setName("sync").setDescription("Resync permissions"),
  async execute(interaction) {
    await interaction.reply("Synced.")
  },
} satisfies Subcommand
```

A nested subfolder is a subcommand group: same pattern, except its `index.ts` builds a `SlashCommandSubcommandGroupBuilder` (`satisfies SubcommandGroup`) and its files become `/permissions user get`-style subcommands.

### Context menus

Right-click commands live in `user/` (target a member) or `message/` (target a message). Set the matching type on the builder.

```ts
// commands/user/report.ts
import { ApplicationCommandType, ContextMenuCommandBuilder } from "discord.js"
import type { ContextMenuCommand } from "@hijuno/botkit"

export default {
  data: new ContextMenuCommandBuilder().setName("Report User").setType(ApplicationCommandType.User),
  async execute(interaction) {
    await interaction.reply(`Reported ${interaction.targetUser.username}`)
  },
} satisfies ContextMenuCommand
```

### Autocomplete

Add an `autocomplete` handler next to `execute` on any command or subcommand whose options use `.setAutocomplete(true)`. It routes to the same file.

```ts
// commands/chat/search.ts
import { SlashCommandBuilder } from "discord.js"
import type { Command } from "@hijuno/botkit"

const fruits = ["apple", "banana", "cherry"]

export default {
  data: new SlashCommandBuilder()
    .setName("search")
    .setDescription("Search fruit")
    .addStringOption((o) => o.setName("q").setDescription("query").setAutocomplete(true)),
  async execute(interaction) {
    await interaction.reply(`You picked ${interaction.options.getString("q")}`)
  },
  async autocomplete(interaction) {
    const focused = interaction.options.getFocused()
    const matches = fruits.filter((fruit) => fruit.startsWith(focused))
    await interaction.respond(matches.map((fruit) => ({ name: fruit, value: fruit })))
  },
} satisfies Command
```

## Registering commands

`registerCommands` is a bulk overwrite — it **replaces all** existing commands in the target scope. Global commands can take up to an hour to propagate; guild commands are instant.

```ts
// instant, for one guild
await registerCommands(token, clientId, builders, process.env.DEV_GUILD_ID)

// global (prod)
await registerCommands(token, clientId, builders)
```

## Events

`loadEvents` reads a folder of gateway event handlers. Each filename is a discord.js `ClientEvents` key, and each file default-exports the handler — called with the client first, then the event's own arguments. Export `once = true` to register with `client.once` (one-shot events like `clientReady`).

```ts
// events/messageCreate.ts
import type { EventHandler } from "@hijuno/botkit"

export default (async (client, message) => {
  if (message.author.bot) return
  await message.reply("hi")
}) satisfies EventHandler<"messageCreate">
```

```ts
// events/clientReady.ts
import type { EventHandler } from "@hijuno/botkit"

export const once = true
export default (async (client) => {
  console.log(`Logged in as ${client.user.tag}`)
}) satisfies EventHandler<"clientReady">
```

Load with `const eventMap = await loadEvents("./events")`, then pass it as `events` to `FrameworkClient` — or attach it to any client with `registerEvents(client, eventMap, logger)`.

`loadEvents` throws if a filename is not a known client event or a file does not default-export a function. A handler that throws at runtime is caught and logged, not crashed on.

## Bring your own client

If you already have a discord.js `Client`, skip `FrameworkClient` and wire the handler yourself:

```ts
client.on("interactionCreate", createInteractionHandler(commandMap, client))
```

## Options

`FrameworkClient` and `createInteractionHandler` both accept:

- `logger` — a pino-compatible `{ info, warn, error }`, used to log routing and errors. `loadEvents` and `registerEvents` take one too.
- `errorMessage` — the ephemeral reply sent when a command throws. Defaults to `"Something went wrong. Please try again."`
