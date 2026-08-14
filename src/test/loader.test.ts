import { mkdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// Fixture files use plain objects that satisfy Command/CommandGroup/Subcommand
// interfaces WITHOUT importing discord.js — which is ESM-only and breaks in
// Vitest's isolated file-import context.

const TMP = join(tmpdir(), `botkit-test-${process.pid}`)

async function setupFixtures() {
  await mkdir(join(TMP, "chat", "juno"), { recursive: true })

  await writeFile(
    join(TMP, "chat", "ping.ts"),
    `
const data = {
  name: "ping",
  toJSON: () => ({ name: "ping", type: 1 }),
  addSubcommand: (fn) => data,
}
export default { data, async execute(interaction) {} }
`
  )

  await writeFile(
    join(TMP, "chat", "juno", "index.ts"),
    `
const subcommands = []
const data = {
  name: "juno",
  toJSON: () => ({ name: "juno", type: 1, options: subcommands }),
  addSubcommand: (sub) => { subcommands.push(sub); return data },
}
export default { data }
`
  )

  await writeFile(
    join(TMP, "chat", "juno", "ignore.ts"),
    `
const data = { name: "ignore", toJSON: () => ({ name: "ignore", type: 1 }) }
export default { data, async execute(interaction) {} }
`
  )

  await writeFile(
    join(TMP, "chat", "juno", "persona.ts"),
    `
const data = { name: "persona", toJSON: () => ({ name: "persona", type: 1 }) }
export default { data, async execute(interaction) {} }
`
  )
}

describe("loadCommands", () => {
  beforeEach(async () => {
    await setupFixtures()
  })

  afterEach(async () => {
    await rm(TMP, { recursive: true, force: true })
    vi.resetModules()
  })

  it("loads a top-level command and sets the correct map key", async () => {
    const { loadCommands } = await import("../loader")
    const { commandMap } = await loadCommands(TMP)
    expect(commandMap.has("ping")).toBe(true)
    expect(typeof commandMap.get("ping")!.execute).toBe("function")
  })

  it("loads subcommand group and sets dot-separated keys", async () => {
    const { loadCommands } = await import("../loader")
    const { commandMap } = await loadCommands(TMP)
    expect(commandMap.has("juno.ignore")).toBe(true)
    expect(commandMap.has("juno.persona")).toBe(true)
  })

  it("builds a builders array with correct names", async () => {
    const { loadCommands } = await import("../loader")
    const { builders } = await loadCommands(TMP)
    const names = builders.map((b) => b.name)
    expect(names).toContain("ping")
    expect(names).toContain("juno")
  })

  it("throws when a command folder has no index.ts", async () => {
    await mkdir(join(TMP, "chat", "orphan"), { recursive: true })
    await writeFile(join(TMP, "chat", "orphan", "something.ts"), `export default {}`)

    const { loadCommands } = await import("../loader")
    await expect(loadCommands(TMP)).rejects.toThrow(/orphan/)
  })

  it("loads nested subcommand groups with three-part keys", async () => {
    await mkdir(join(TMP, "chat", "permissions", "user"), { recursive: true })
    await writeFile(
      join(TMP, "chat", "permissions", "index.ts"),
      `
const options = []
const data = {
  name: "permissions",
  toJSON: () => ({ name: "permissions", type: 1, options }),
  addSubcommand: (s) => { options.push(s); return data },
  addSubcommandGroup: (g) => { options.push(g); return data },
}
export default { data }
`
    )
    await writeFile(
      join(TMP, "chat", "permissions", "sync.ts"),
      `
const data = { name: "sync", toJSON: () => ({ name: "sync", type: 1 }) }
export default { data, async execute() {} }
`
    )
    await writeFile(
      join(TMP, "chat", "permissions", "user", "index.ts"),
      `
const options = []
const data = {
  name: "user",
  toJSON: () => ({ name: "user", type: 2, options }),
  addSubcommand: (s) => { options.push(s); return data },
}
export default { data }
`
    )
    await writeFile(
      join(TMP, "chat", "permissions", "user", "get.ts"),
      `
const data = { name: "get", toJSON: () => ({ name: "get", type: 1 }) }
export default { data, async execute() {} }
`
    )

    const { loadCommands } = await import("../loader")
    const { commandMap } = await loadCommands(TMP)
    expect(commandMap.has("permissions.sync")).toBe(true)
    expect(commandMap.has("permissions.user.get")).toBe(true)
  })

  it("throws when nesting is deeper than command, group, subcommand", async () => {
    await mkdir(join(TMP, "chat", "deep", "grp", "toodeep"), { recursive: true })
    await writeFile(
      join(TMP, "chat", "deep", "index.ts"),
      `const data = { name: "deep", toJSON: () => ({ name: "deep", type: 1 }), addSubcommand: () => data, addSubcommandGroup: () => data }
export default { data }`
    )
    await writeFile(
      join(TMP, "chat", "deep", "grp", "index.ts"),
      `const data = { name: "grp", toJSON: () => ({ name: "grp", type: 2 }), addSubcommand: () => data }
export default { data }`
    )
    await writeFile(join(TMP, "chat", "deep", "grp", "toodeep", "index.ts"), `export default {}`)

    const { loadCommands } = await import("../loader")
    await expect(loadCommands(TMP)).rejects.toThrow(/too deep/)
  })

  it("loads user and message context menu commands with prefixed keys", async () => {
    await mkdir(join(TMP, "user"), { recursive: true })
    await mkdir(join(TMP, "message"), { recursive: true })
    await writeFile(
      join(TMP, "user", "report.ts"),
      `
const data = { name: "report", type: 2, toJSON: () => ({ name: "report", type: 2 }) }
export default { data, async execute() {} }
`
    )
    await writeFile(
      join(TMP, "message", "translate.ts"),
      `
const data = { name: "translate", type: 3, toJSON: () => ({ name: "translate", type: 3 }) }
export default { data, async execute() {} }
`
    )

    const { loadCommands } = await import("../loader")
    const { commandMap } = await loadCommands(TMP)
    expect(commandMap.has("user:report")).toBe(true)
    expect(commandMap.has("message:translate")).toBe(true)
  })

  it("throws when a command file is missing execute", async () => {
    await writeFile(
      join(TMP, "chat", "bad.ts"),
      `
const data = { name: "bad", toJSON: () => ({ name: "bad", type: 1 }) }
export default { data }
`
    )
    const { loadCommands } = await import("../loader")
    await expect(loadCommands(TMP)).rejects.toThrow(/does not export/)
  })
})

const TMP_EVENTS = join(tmpdir(), `botkit-events-test-${process.pid}`)

describe("loadEvents", () => {
  beforeEach(async () => {
    await mkdir(TMP_EVENTS, { recursive: true })
    await writeFile(join(TMP_EVENTS, "messageCreate.ts"), `export default async (client, message) => {}`)
    await writeFile(join(TMP_EVENTS, "clientReady.ts"), `export const once = true\nexport default async (client) => {}`)
  })

  afterEach(async () => {
    await rm(TMP_EVENTS, { recursive: true, force: true })
    vi.resetModules()
  })

  it("loads handlers keyed by filename with once flags", async () => {
    const { loadEvents } = await import("../loader")
    const eventMap = await loadEvents(TMP_EVENTS)
    expect(typeof eventMap.get("messageCreate")!.handler).toBe("function")
    expect(eventMap.get("messageCreate")!.once).toBe(false)
    expect(eventMap.get("clientReady")!.once).toBe(true)
  })

  it("throws when a filename is not a client event name", async () => {
    await writeFile(join(TMP_EVENTS, "notAnEvent.ts"), `export default async () => {}`)
    const { loadEvents } = await import("../loader")
    await expect(loadEvents(TMP_EVENTS)).rejects.toThrow(/notAnEvent/)
  })

  it("throws when a file does not default-export a function", async () => {
    await writeFile(join(TMP_EVENTS, "messageDelete.ts"), `export default { nope: true }`)
    const { loadEvents } = await import("../loader")
    await expect(loadEvents(TMP_EVENTS)).rejects.toThrow(/messageDelete/)
  })
})

describe("registerEvents", () => {
  it("wires on or once by flag and passes the client first", async () => {
    const { registerEvents } = await import("../loader")
    const handler = vi.fn().mockResolvedValue(undefined)
    const eventMap = new Map([
      ["messageCreate", { handler, once: false }],
      ["clientReady", { handler, once: true }]
    ])
    const client = { on: vi.fn(), once: vi.fn() }
    registerEvents(client as never, eventMap)
    expect(client.once).toHaveBeenCalledWith("clientReady", expect.any(Function))
    expect(client.on).toHaveBeenCalledWith("messageCreate", expect.any(Function))

    const listener = client.on.mock.calls[0][1]
    listener("msg")
    expect(handler).toHaveBeenCalledWith(client, "msg")
  })
})
