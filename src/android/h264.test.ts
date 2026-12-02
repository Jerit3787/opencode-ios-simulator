import { describe, expect, it } from "vitest"
import { AnnexBSplitter, H264AccessUnits } from "./h264"

const start = Buffer.from([0, 0, 0, 1])
const nal = (header: number, payload: number[]) =>
  Buffer.concat([start, Buffer.from([header, ...payload])])

describe("AnnexBSplitter", () => {
  it("splits NALs across chunk boundaries", () => {
    const splitter = new AnnexBSplitter()
    const first = nal(0x67, [1, 2])
    const second = nal(0x68, [3])
    const bytes = Buffer.concat([first, second])
    expect(splitter.push(bytes.subarray(0, 5))).toEqual([])
    expect(splitter.push(bytes.subarray(5))).toEqual([first])
    expect(splitter.flush()).toEqual([second])
  })

  it("flushes a trailing NAL", () => {
    const splitter = new AnnexBSplitter()
    const one = nal(0x67, [1])
    expect(splitter.push(one)).toEqual([])
    expect(splitter.flush()).toEqual([one])
  })
})

describe("H264AccessUnits", () => {
  it("keeps SPS/PPS with the next slice until flushed", () => {
    const units = new H264AccessUnits()
    const sps = nal(0x67, [1])
    const pps = nal(0x68, [1])
    const idr = nal(0x65, [1])
    expect(units.push(Buffer.concat([sps, pps]))).toEqual([])
    expect(units.push(idr)).toEqual([])
    expect(units.flush()).toEqual([Buffer.concat([sps, pps, idr])])
  })

  it("joins multi-slice frames", () => {
    const units = new H264AccessUnits()
    const first = nal(0x41, [0x80]) // first_mb_in_slice = 0
    const second = nal(0x41, [0x40]) // first_mb_in_slice = 1
    expect(units.push(first)).toEqual([])
    expect(units.push(second)).toEqual([])
    expect(units.flush()).toEqual([Buffer.concat([first, second])])
  })

  it("starts a new unit when first_mb_in_slice is zero", () => {
    const units = new H264AccessUnits()
    const first = nal(0x41, [0x80])
    const second = nal(0x41, [0x80])
    expect(units.push(first)).toEqual([])
    expect(units.push(second)).toEqual([])
    expect(units.flush()).toEqual([first, second])
  })

  it("flushes a pending unit", () => {
    const units = new H264AccessUnits()
    const idr = nal(0x65, [1])
    expect(units.push(idr)).toEqual([])
    expect(units.flush()).toEqual([idr])
    expect(units.flush()).toEqual([])
  })

  it("keeps parameter sets across an empty flush", () => {
    const units = new H264AccessUnits()
    const sps = nal(0x67, [1])
    const pps = nal(0x68, [1])
    const idr = nal(0x65, [1])
    expect(units.push(Buffer.concat([sps, pps]))).toEqual([])
    expect(units.flush()).toEqual([])
    expect(units.push(idr)).toEqual([])
    expect(units.flush()).toEqual([Buffer.concat([sps, pps, idr])])
  })
})
