const test = require("node:test");
const assert = require("node:assert/strict");
const { getMessage } = require("../app");

test("application returns the expected message", () => {
  assert.equal(
    getMessage(),
    "Hello Students! CI/CD is working on my VMware Ubuntu VM."
  );
});
