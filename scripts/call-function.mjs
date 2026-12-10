const name = process.argv[2];
if (!name || !/^[a-z0-9-]+$/.test(name)) {
    console.log("Usage: node --env-file=.env.local scripts/call-function.mjs <function-name>");
    process.exit(1);
}

const { default: handler } = await import(`../api/${name}.js`);
const response = await handler.fetch(new Request(`http://localhost/api/${name}`));

console.log("Status:", response.status);
console.log(await response.text());