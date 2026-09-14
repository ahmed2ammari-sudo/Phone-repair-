const { GoogleGenAI } = require('@google/genai');
const fs = require('fs');

async function download() {
  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    // The File API is part of the Gemini API.
    // However, @google/genai SDK exposes ai.files.get({ name: 'files/...' })
    // Let's list files to see if we can find it.
    const files = await ai.files.list();
    for await (const file of files) {
      console.log('Found file:', file.name, file.displayName);
      if (file.name.includes('file_000000001cd08243912b2326cdaf321f') || file.displayName.includes('file_000000001cd08243912b2326cdaf321f')) {
        console.log('Match!', file.uri);
        // GenAI SDK for JS doesn't have a direct download method for the bytes yet, 
        // but we can try fetching the URI with the API key in the headers.
        const res = await fetch(file.uri, {
          headers: {
            'x-goog-api-key': process.env.GEMINI_API_KEY
          }
        });
        const buffer = await res.arrayBuffer();
        fs.writeFileSync('public/logo.png', Buffer.from(buffer));
        console.log('Saved to public/logo.png');
      }
    }
  } catch (err) {
    console.error(err);
  }
}
download();
