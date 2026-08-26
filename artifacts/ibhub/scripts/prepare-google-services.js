const fs = require("fs");
const path = require("path");

const source = process.env.GOOGLE_SERVICES_JSON;

if (!source) {
  console.log("GOOGLE_SERVICES_JSON not set; using the existing google-services.json.");
  process.exit(0);
}

const trimmed = source.trim();
let content;

if (trimmed.startsWith("{")) {
  content = trimmed;
} else if (fs.existsSync(source)) {
  content = fs.readFileSync(source, "utf8");
} else {
  throw new Error("GOOGLE_SERVICES_JSON is neither JSON content nor a readable file path.");
}

try {
  JSON.parse(content);
} catch {
  throw new Error("GOOGLE_SERVICES_JSON does not contain valid JSON.");
}

fs.writeFileSync(path.resolve(__dirname, "../google-services.json"), `${content.trim()}\n`);
console.log("Prepared google-services.json for the Android build.");