#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, realpathSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const axe = process.env.AXE_BIN || "/opt/homebrew/bin/axe"
const privateFrameworks = "/Library/Developer/PrivateFrameworks"
const headers = join(root, "native", "PrivateHeaders")
const helpers = [
  { source: join(root, "native", "hid-helper.swift"), output: join(root, "bin", "ios-sim-hid") },
  {
    source: join(root, "native", "stream-helper.swift"),
    output: join(root, "bin", "ios-sim-stream"),
  },
]

if (!existsSync(axe)) {
  console.error(`AXe is required to build the native helpers. Run: brew install cameroncooke/axe/axe`)
  process.exit(1)
}
if (!existsSync(headers)) {
  console.error("The native helper headers are missing.")
  process.exit(1)
}

const axePath = realpathSync(axe)
const candidates = [
  join(dirname(axePath), "Frameworks"),
  join(dirname(dirname(axePath)), "libexec", "Frameworks"),
  join(dirname(dirname(axePath)), "Frameworks"),
]
const frameworks = candidates.find((candidate) => existsSync(candidate))
if (!frameworks) {
  console.error(
    `Couldn't find AXe's FBSimulatorControl frameworks. Looked in:\n${candidates.join("\n")}`,
  )
  process.exit(1)
}

mkdirSync(join(root, "bin"), { recursive: true })

for (const helper of helpers) {
  if (!existsSync(helper.source)) {
    console.error(`Missing native helper source: ${helper.source}`)
    process.exit(1)
  }

  execFileSync(
    "xcrun",
    [
      "swiftc",
      "-O",
      "-parse-as-library",
      helper.source,
      "-I",
      headers,
      "-F",
      frameworks,
      "-F",
      privateFrameworks,
      "-framework",
      "FBSimulatorControl",
      "-framework",
      "FBControlCore",
      "-Xlinker",
      "-rpath",
      "-Xlinker",
      frameworks,
      "-Xlinker",
      "-rpath",
      "-Xlinker",
      privateFrameworks,
      "-o",
      helper.output,
    ],
    { stdio: "inherit" },
  )

  console.log(`Built ${helper.output}`)
}

const duoSource = join(root, "native", "duo-touch-helper.m")
const duoOutput = join(root, "bin", "duo-touch-helper")
if (!existsSync(duoSource)) {
  console.error(`Missing native helper source: ${duoSource}`)
  process.exit(1)
}
execFileSync(
  "xcrun",
  [
    "--sdk",
    "iphonesimulator",
    "clang",
    "-O2",
    "-arch",
    "arm64",
    "-mios-simulator-version-min=17.0",
    "-fobjc-arc",
    "-framework",
    "Foundation",
    "-framework",
    "IOKit",
    "-framework",
    "CoreMotion",
    duoSource,
    "-o",
    duoOutput,
  ],
  { stdio: "inherit" },
)
execFileSync("codesign", ["-f", "-s", "-", duoOutput], { stdio: "inherit" })
console.log(`Built ${duoOutput}`)

const duoScreenSource = join(root, "native", "duo-screen-helper.swift")
const duoScreenOutput = join(root, "bin", "duo-screen-helper")
if (!existsSync(duoScreenSource)) {
  console.error(`Missing native helper source: ${duoScreenSource}`)
  process.exit(1)
}
execFileSync(
  "xcrun",
  [
    "swiftc",
    "-O",
    "-parse-as-library",
    duoScreenSource,
    "-I",
    headers,
    "-F",
    frameworks,
    "-F",
    privateFrameworks,
    "-framework",
    "FBSimulatorControl",
    "-framework",
    "FBControlCore",
    "-Xlinker",
    "-rpath",
    "-Xlinker",
    frameworks,
    "-Xlinker",
    "-rpath",
    "-Xlinker",
    privateFrameworks,
    "-o",
    duoScreenOutput,
  ],
  { stdio: "inherit" },
)
console.log(`Built ${duoScreenOutput}`)
