import { InteractionType, MessageFlags } from "discord-api-types/v10"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { createInteractionHandler } from "../handler"
import type { Command } from "../types"

function fakeInteraction(overrides: { commandName?: string; group?: string | null; sub?: string | null; replied?: boolean; deferred?: boolean } = {}) {
  const { commandName = "ping", group = null, sub = null, replied = false, deferred = false } = overrides
  return {
    type: InteractionType.ApplicationCommand,
    commandName,
    replied,
    deferred,
    isChatInputCommand: () => true,
    isUserContextMenuCommand: () => false,
    isMessageContextMenuCommand: () => false,
    isAutocomplete: () => false,
    options: {
      getSubcommandGroup: () => group,
      getSubcommand: () => sub
    },
    reply: vi.fn().mockResolvedValue(undefined),
    followUp: vi.fn().mockResolvedValue(undefined)
  }
}

function fakeContextInteraction(kind: "user" | "message", commandName: string) {
  return {
    commandName,
    replied: false,
    deferred: false,
    isChatInputCommand: () => false,
    isUserContextMenuCommand: () => kind === "user",
    isMessageContextMenuCommand: () => kind === "message",
    isAutocomplete: () => false,
    reply: vi.fn().mockResolvedValue(undefined),
    followUp: vi.fn().mockResolvedValue(undefined)
  }
}

function fakeAutocomplete(overrides: { commandName?: string; group?: string | null; sub?: string | null; responded?: boolean } = {}) {
  const { commandName = "ping", group = null, sub = null, responded = false } = overrides
  return {
    commandName,
    responded,
    isChatInputCommand: () => false,
    isUserContextMenuCommand: () => false,
    isMessageContextMenuCommand: () => false,
    isAutocomplete: () => true,
    options: {
      getSubcommandGroup: () => group,
      getSubcommand: () => sub
    },
    respond: vi.fn().mockResolvedValue(undefined)
  }
}

const fakeClient = {} as Parameters<typeof createInteractionHandler>[1]

function fakeCommand(executeFn?: () => Promise<void>): Command {
  return { data: {} as Command["data"], execute: executeFn ?? vi.fn().mockResolvedValue(undefined) }
}

describe("createInteractionHandler", () => {
  let commands: Map<string, Command>

  beforeEach(() => {
    commands = new Map()
  })

  it("dispatches a top-level command by name", async () => {
    const cmd = fakeCommand()
    commands.set("ping", cmd)
    const interaction = fakeInteraction()

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(cmd.execute).toHaveBeenCalledWith(interaction, fakeClient)
  })

  it("dispatches a subcommand using dot key", async () => {
    const cmd = fakeCommand()
    commands.set("juno.ignore", cmd)
    const interaction = fakeInteraction({ commandName: "juno", sub: "ignore" })

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(cmd.execute).toHaveBeenCalledWith(interaction, fakeClient)
  })

  it("replies ephemeral with default error message when execute throws", async () => {
    commands.set(
      "ping",
      fakeCommand(async () => {
        throw new Error("boom")
      })
    )
    const interaction = fakeInteraction()

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(interaction.reply).toHaveBeenCalledWith({ content: "Something went wrong. Please try again.", flags: MessageFlags.Ephemeral })
  })

  it("uses custom error message from options", async () => {
    commands.set(
      "ping",
      fakeCommand(async () => {
        throw new Error("boom")
      })
    )
    const interaction = fakeInteraction()

    await createInteractionHandler(commands, fakeClient, { errorMessage: "Oops!" })(interaction as any)

    expect(interaction.reply).toHaveBeenCalledWith({ content: "Oops!", flags: MessageFlags.Ephemeral })
  })

  it("uses followUp when interaction is already deferred", async () => {
    commands.set(
      "ping",
      fakeCommand(async () => {
        throw new Error("boom")
      })
    )
    const interaction = fakeInteraction({ deferred: true })

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(interaction.followUp).toHaveBeenCalled()
    expect(interaction.reply).not.toHaveBeenCalled()
  })

  it("uses followUp when interaction is already replied", async () => {
    commands.set(
      "ping",
      fakeCommand(async () => {
        throw new Error("boom")
      })
    )
    const interaction = fakeInteraction({ replied: true })

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(interaction.followUp).toHaveBeenCalled()
    expect(interaction.reply).not.toHaveBeenCalled()
  })

  it("replies unknown for unregistered commands", async () => {
    const interaction = fakeInteraction({ commandName: "nonexistent" })

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(interaction.reply).toHaveBeenCalledWith({ content: "Unknown command.", flags: MessageFlags.Ephemeral })
  })

  it("ignores non-chat-input interactions", async () => {
    const cmd = fakeCommand()
    commands.set("ping", cmd)
    const interaction = { ...fakeInteraction(), isChatInputCommand: () => false }

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(cmd.execute).not.toHaveBeenCalled()
  })

  it("routes a user context menu command by its user: key", async () => {
    const cmd = fakeCommand()
    commands.set("user:report", cmd)
    const interaction = fakeContextInteraction("user", "report")

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(cmd.execute).toHaveBeenCalledWith(interaction, fakeClient)
  })

  it("routes a message context menu command by its message: key", async () => {
    const cmd = fakeCommand()
    commands.set("message:translate", cmd)
    const interaction = fakeContextInteraction("message", "translate")

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(cmd.execute).toHaveBeenCalledWith(interaction, fakeClient)
  })

  it("routes autocomplete to the command's autocomplete handler", async () => {
    const autocomplete = vi.fn().mockResolvedValue(undefined)
    commands.set("ping", { ...fakeCommand(), autocomplete })
    const interaction = fakeAutocomplete()

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(autocomplete).toHaveBeenCalledWith(interaction, fakeClient)
  })

  it("responds with empty choices when a command has no autocomplete handler", async () => {
    commands.set("ping", fakeCommand())
    const interaction = fakeAutocomplete()

    await createInteractionHandler(commands, fakeClient)(interaction as any)

    expect(interaction.respond).toHaveBeenCalledWith([])
  })
})
