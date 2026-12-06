#!/usr/bin/env node
import { execFileSync } from "node:child_process"
import { chmodSync, existsSync, mkdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const manifest = join(root, "native", "rust", "Cargo.toml")
const targetRoot = join(root, "native", "rust", "target")
const products = [
  "ios-sim-hid",
  "ios-sim-stream",
  "sim-android-scrcpy",
  "opencode-sim-native",
  "ios-sim-ax",
]
const packages = [
  "sim-hid",
  "sim-stream",
  "sim-android",
  "opencode-sim-native",
  "sim-accessibility",
]

const args = new Set(process.argv.slice(2))
const universal = args.has("--universal")
const install = args.has("--install")

if (process.platform !== "darwin") {
  console.error("The native simulator helpers must be built on macOS.")
  process.exit(1)
}

function hostTarget() {
  if (process.arch === "arm64") return "aarch64-apple-darwin"
  if (process.arch === "x64") return "x86_64-apple-darwin"
  console.error(`Unsupported host architecture: ${process.arch}`)
  process.exit(1)
}

function run(command, args) {
  execFileSync(command, args, { stdio: "inherit", cwd: root })
}

function build(target) {
  const buildArgs = [
    "build",
    "--release",
    "--locked",
    "--manifest-path",
    manifest,
    "--target",
    target,
  ]
  for (const pkg of packages) buildArgs.push("-p", pkg)
  console.log(`\n==> cargo build (${target})`)
  run("cargo", buildArgs)
  return products.map((product) => join(targetRoot, target, "release", product))
}

function lipo(inputs, output) {
  run("lipo", ["-create", ...inputs, "-output", output])
}

function finalize(output) {
  chmodSync(output, 0o755)
  run("codesign", ["-f", "-s", "-", output])
}

function ensureOutputDir() {
  const directory = install
    ? join(root, "bin", "rust")
    : join(targetRoot, universal ? "universal" : hostTarget(), "release")
  if (install) mkdirSync(directory, { recursive: true })
  if (!existsSync(directory)) mkdirSync(directory, { recursive: true })
  return directory
}

const target = hostTarget()
let built
if (!universal) {
  built = build(target)
} else {
  const arm = build("aarch64-apple-darwin")
  const intel = build("x86_64-apple-darwin")
  built = arm.map((path, index) => {
    const output = join(targetRoot, "universal", "release", products[index])
    mkdirSync(dirname(output), { recursive: true })
    lipo([path, intel[index]], output)
    return output
  })
}

const outputDir = ensureOutputDir()
const outputs = []
for (let index = 0; index < products.length; index += 1) {
  const product = products[index]
  const source = built[index]
  const output = install ? join(outputDir, product) : source
  if (install) run("cp", [source, output])
  finalize(output)
  outputs.push(output)
}

console.log("\nBuilt:")
for (const output of outputs) console.log(`  ${output}`)
console.log("\nOpt in:")
console.log(`  IOS_SIM_HID_BIN="${outputs[0]}"`)
console.log(`  or IOS_SIM_HID_BIN="${outputs[3]}" IOS_SIM_HID_ARGS=hid`)
console.log(`  IOS_SIM_STREAM_BIN="${outputs[1]}"`)
console.log(`  or IOS_SIM_STREAM_BIN="${outputs[3]}" IOS_SIM_STREAM_ARGS=stream`)
console.log(`  IOS_SIM_SCRCPY_BIN="${outputs[2]}"`)
console.log(`  or IOS_SIM_SCRCPY_BIN="${outputs[3]}" IOS_SIM_SCRCPY_ARGS="android scrcpy"`)
console.log(`  IOS_SIM_AX_BIN="${outputs[4]}"`)
console.log(`  or IOS_SIM_AX_BIN="${outputs[3]}" IOS_SIM_AX_ARGS=accessibility`)
console.log(`  opencode-sim-native: ${outputs[3]}`)
