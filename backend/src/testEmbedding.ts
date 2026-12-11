import "dotenv/config";
import { generateEmbedding } from "./utils/embedding";

async function testEmbedding() {
  try {
    const sampleText =
      "A student is learning Java programming and database management.";

    console.log("Generating embedding...");

    const embedding = await generateEmbedding(sampleText);

    console.log("Embedding generated successfully!");
    console.log("Embedding dimensions:", embedding.length);
    console.log("First 5 values:", embedding.slice(0, 5));
  } catch (error) {
    console.error("Embedding test failed:", error);
  }
}

testEmbedding();