const { GoogleGenerativeAI } = require("@google/generative-ai");
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
exports.handler = async (event) => {
  if (!GEMINI_API_KEY) return { statusCode: 500, body: JSON.stringify({ error: "GEMINI_API_KEY missing" }) };
  try {
    const { prompt } = JSON.parse(event.body);
    const genAI = new GoogleGenerativeAI(GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    const result = await model.generateContent(prompt);
    return { statusCode: 200, body: JSON.stringify({ text: result.response.text() }) };
  } catch (error) { return { statusCode: 500, body: JSON.stringify({ error: error.message }) }; }
};
