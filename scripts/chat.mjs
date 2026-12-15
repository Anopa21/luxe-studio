import readline from "node:readline/promises";
import { handleChat } from "../server/chat.js";

// A chat with Luxe AI in the terminal. It uses the real AI, but nothing is saved anywhere.
// Run:  node --env-file=.env.local scripts/chat.mjs
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
console.log("Luxe AI test chat. Type 'quit' to stop.\n");

const history = [];
rl.setPrompt("You: ");
rl.prompt();

for await (const raw of rl) {
    const line = raw.trim();
    if (line.toLowerCase() === "quit") break;

    if (line) {
        history.push({ role: "user", text: line });
        const result = await handleChat({ body: { messages: history } });

        if (result.log) console.log(`[private note] ${result.log}`);
        if (!result.body.ok) {
            console.log(`Luxe AI could not answer (${result.body.error}).\n`);
            history.pop();
            if (result.body.error === "conversation_too_long") break;
        } else {
            if (result.body.redacted) console.log("[personal details were removed before sending]");
            console.log(`Luxe AI: ${result.body.reply}\n`);
            history.push({ role: "assistant", text: result.body.reply });
        }
    }
    rl.prompt();
}
rl.close();