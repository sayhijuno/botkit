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

function makeLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() }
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

  it("warns via the provided logger when a group folder has no index.ts", async () => {
    await mkdir(join(TMP, "chat", "orphan"), { recursive: true })
    await writeFile(join(TMP, "chat", "orphan", "something.ts"), `export default {}`)

    const logger = makeLogger()
    const { loadCommands } = await import("../loader")
    const { commandMap } = await loadCommands(TMP, logger)

    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("orphan"))
    expect([...commandMap.keys()].some((k) => k.startsWith("orphan"))).toBe(false)
  })

  it("falls back to console.warn when no logger is provided", async () => {
    await mkdir(join(TMP, "chat", "orphan"), { recursive: true })
    await writeFile(join(TMP, "chat", "orphan", "something.ts"), `export default {}`)

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {})
    const { loadCommands } = await import("../loader")
    await loadCommands(TMP)

    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining("orphan"))
    warnSpy.mockRestore()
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
