import assert from "node:assert/strict"
import test from "node:test"
import {
  getBetaReleaseProjectAllowance,
  getBetaReleaseProjectLimitMessage,
  mapReleaseInsertError,
} from "../lib/releases.ts"

const now = new Date("2026-08-04T12:00:00.000Z")

test("beta testers see an available release project before using the UTC month allowance", () => {
  const allowance = getBetaReleaseProjectAllowance("beta_tester", [
    { created_at: "2026-07-31T23:59:59.999Z" },
  ], now)

  assert.equal(allowance?.statusText, "1 release project available this month")
  assert.equal(allowance?.usedThisMonth, false)
  assert.equal(allowance?.disabledReason, "")
})

test("beta testers see used allowance for releases created since UTC month start", () => {
  const allowance = getBetaReleaseProjectAllowance("beta_tester", [
    { created_at: "2026-08-01T00:00:00.000Z" },
  ], now)

  assert.equal(allowance?.statusText, "1 of 1 release project used this month")
  assert.equal(allowance?.usedThisMonth, true)
  assert.equal(
    allowance?.disabledReason,
    "Beta access currently includes one release project per month. Your next project opens on September 1.",
  )
})

test("admin and normal users do not receive beta allowance UI state", () => {
  assert.equal(getBetaReleaseProjectAllowance("admin", [{ created_at: now.toISOString() }], now), null)
  assert.equal(getBetaReleaseProjectAllowance("normal_user", [{ created_at: now.toISOString() }], now), null)
})

test("next project message uses the next UTC calendar month", () => {
  assert.equal(
    getBetaReleaseProjectLimitMessage(new Date("2026-12-31T23:59:59.000Z")),
    "Beta access currently includes one release project per month. Your next project opens on January 1.",
  )
})

test("release insert beta trigger errors map to the friendly quota message", () => {
  assert.equal(
    mapReleaseInsertError({
      code: "P0001",
      message: "beta_tester release project monthly limit exceeded",
    }, now),
    "Beta access currently includes one release project per month. Your next project opens on September 1.",
  )
})

test("unrelated release insert errors are not swallowed by beta quota mapping", () => {
  assert.equal(
    mapReleaseInsertError({
      code: "23505",
      message: "duplicate key value violates unique constraint",
    }, now),
    null,
  )
})
