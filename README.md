# @hijuno/botkit

Minimal Discord slash command framework for TypeScript. Featuring filesystem-based command loading, routing, and registration.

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

## Command groups

Directories with an `index.ts` become command groups. All files in the same directory become subcommands.

```
commands/
  chat/
    settings/
      index.ts      # CommandGroup (data only, no execute)
      theme.ts      # Subcommand
      language.ts   # Subcommand
    ping.ts         # Command
```

```ts
// commands/chat/settings/index.ts
import { SlashCommandBuilder } from "discord.js"
import type { CommandGroup } from "@hijuno/botkit"

export default {
  data: new SlashCommandBuilder().setName("settings").setDescription("Bot settings"),
} satisfies CommandGroup
```

## Bring your own client

If you already have a discord.js Client, use `createInteractionHandler` directly:

```ts
import { createInteractionHandler, loadCommands, registerCommands } from "@hijuno/botkit"

const { commandMap, builders } = await loadCommands("./commands")
await registerCommands(token, clientId, builders)

client.on("interactionCreate", createInteractionHandler(commandMap, client))
```

## License

[MIT](LICENSE)
