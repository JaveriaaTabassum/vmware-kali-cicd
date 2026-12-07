const test = require("node:test");
const assert = require("node:assert/strict");
const { getMessage } = require("../app");

test("application returns the expected deployment message", () => {
  assert.equal(
    getMessage(),
    "Hello Students! CI/CD deployment is working on my Kali Linux VMware machine."
  );
});
