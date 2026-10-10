import * as fs from 'fs';

const envText = fs.readFileSync('.env', 'utf-8');
const apiKeyMatch = envText.match(/VITE_GEMINI_API_KEY=(.*)/);
const apiKey = apiKeyMatch ? apiKeyMatch[1].trim() : '';

async function listModels() {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
  const data = await res.json();
  if (data.models) {
    console.log('Available models:', data.models.map(m => m.name));
  } else {
    console.log('Response:', data);
  }
}

listModels().catch(console.error);
