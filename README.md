# Simple Gemini Chat with Login

The chat page uses plain HTML, CSS, and JavaScript. A small Node.js server sends chat messages to Gemini and keeps your API key out of the browser.

## Set up

1. Get a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey).
2. Open the root `.env` file and set:

   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.5-flash-lite
   PORT=3000
   SESSION_SECRET=replace_with_a_long_random_secret
   ```

3. Install a current Node.js LTS release (Node 18 or newer), then install packages and run:

   ```sh
   npm install
   node server.js
   ```

4. Open [http://localhost:3000](http://localhost:3000). Create an account, log in, and use the chatbot.

Do not put your API key or session secret in `public/` or share the `.env` file. Gemini API usage may have quotas or charges depending on your Google account.
