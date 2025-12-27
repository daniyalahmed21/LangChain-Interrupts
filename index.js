import readline from "node:readline/promises";
import { createAgent, humanInTheLoopMiddleware } from "langchain";
import { ChatGroq } from "@langchain/groq";
import { MemorySaver, Command } from "@langchain/langgraph";
import { getEmails, refund } from "./tool.js";
import { configDotenv } from "dotenv";

configDotenv();
const llm = new ChatGroq({
  model: "openai/gpt-oss-120b",
  temperature: 0,
  maxTokens: undefined,
  maxRetries: 2,
});

const config = { configurable: { thread_id: "some_id" } };

const agent = createAgent({
  model: llm,
  tools: [getEmails, refund],
  middleware: [
    humanInTheLoopMiddleware({
      interruptOn: {
        refund: {
          descriptionPrefix: "Process refunds for the following emails",
          allowedDecisions: ["approve", "reject"],
        },
      },
      descriptionPrefix: "You are about to process refunds for some emails.",
    }),
  ],
  checkpointer: new MemorySaver(),
});

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  let interrupts = [];

  while (true) {
    const userQuery = await rl.question("Enter your query: ");
    if (userQuery.toLowerCase() === "exit") {
      break;
    }
    const response = await agent.invoke(
      interrupts.length > 0
        ? new Command({
            resume: {
              decisions: [{ type: userQuery === "1" ? "approve" : "reject" }],
            },
          })
        : {
            messages: [{ role: "user", content: userQuery }],
          },
      config
    );

    interrupts = [];
    let output = "";

    if (response?.__interrupt__?.length) {
      interrupts.push(response.__interrupt__[0]);

      output +=
        response.__interrupt__[0].value.actionRequests[0].description + "\n\n";
      output += "Choose:\n";

      output +=
        response.__interrupt__[0].value.reviewConfigs[0].allowedDecisions
          .filter((decision) => decision !== "edit")
          .map((decision, idx) => `${idx + 1}. ${decision}`)
          .join("\n");
    } else {
      output += response.messages[response.messages.length - 1].content;
    }

    console.log(output);
  }

  rl.close();
}

main().catch(console.error);
