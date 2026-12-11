import { readFileSync } from "node:fs";

// Usage:
//   node --env-file=.env.local scripts/call-function.mjs <name>
//   node --env-file=.env.local scripts/call-function.mjs <name> --query "a=1&b=2"
//   node --env-file=.env.local scripts/call-function.mjs <name> --body file.json
const args = process.argv.slice(2);
const name = args[0];
const option = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
};

if (!name || !/^[a-z0-9-]+$/.test(name)) {
    console.log('Usage: node --env-file=.env.local scripts/call-function.mjs <function-name> [--query "a=1&b=2"] [--body file.json]');
    process.exit(1);
}

const query = option("--query");
const bodyFile = option("--body");
const url = `http://localhost/api/${name}${query ? `?${query}` : ""}`;
const init = bodyFile
    ? { method: "POST", headers: { "content-type": "application/json" }, body: readFileSync(bodyFile, "utf8") }
    : {};

const { default: handler } = await import(`../api/${name}.js`);
const response = await handler.fetch(new Request(url, init));

console.log("Status:", response.status);
console.log(await response.text());