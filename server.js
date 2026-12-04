const fs = require("fs");
const https = require("https");
const path = require("path");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");

function loadEnvFile() {
  const envFile = path.join(__dirname, ".env");
  if (!fs.existsSync(envFile)) return;
  fs.readFileSync(envFile, "utf8").split(/\r?\n/).forEach(function (line) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match || Object.prototype.hasOwnProperty.call(process.env, match[1])) return;
    let value = match[2];
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    process.env[match[1]] = value;
  });
}

loadEnvFile();

const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const PUBLIC_DIR = path.join(__dirname, "public");
const db = new Database(path.join(__dirname, "chat.db"));

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )
`);

const app = express();
app.use(express.json({ limit: "64kb" }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "change-this-session-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 24 * 60 * 60 * 1000,
    },
  })
);

function requireLogin(req, res, next) {
  if (!req.session.user) {
    return res.redirect("/login");
  }
  next();
}

function requireApiLogin(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ error: "Please login first." });
  }
  next();
}

app.get("/login", function (req, res) {
  if (req.session.user) return res.redirect("/");
  res.sendFile(path.join(PUBLIC_DIR, "login.html"));
});

app.get("/signup", function (req, res) {
  if (req.session.user) return res.redirect("/");
  res.sendFile(path.join(PUBLIC_DIR, "signup.html"));
});

app.post("/api/signup", function (req, res) {
  const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
  const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body.password === "string" ? req.body.password : "";
  const confirmPassword =
    typeof req.body.confirmPassword === "string" ? req.body.confirmPassword : "";

  if (name.length < 2) {
    return res.status(400).json({ error: "Name must be at least 2 characters." });
  }
  if (!email.includes("@") || !email.includes(".")) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: "Passwords do not match." });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    return res.status(409).json({ error: "An account with this email already exists." });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const result = db
    .prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)")
    .run(name, email, passwordHash);

  req.session.user = { id: result.lastInsertRowid, name: name, email: email };
  res.status(201).json({ message: "Account created successfully.", redirect: "/" });
});

app.post("/api/login", function (req, res) {
  const email =
    typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const password = typeof req.body.password === "string" ? req.body.password : "";

  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }

  const user = db
    .prepare("SELECT id, name, email, password_hash FROM users WHERE email = ?")
    .get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }

  req.session.user = { id: user.id, name: user.name, email: user.email };
  res.json({ message: "Login successful.", redirect: "/" });
});

app.post("/api/logout", function (req, res) {
  req.session.destroy(function () {
    res.clearCookie("connect.sid");
    res.json({ message: "Logged out." });
  });
});

app.get("/api/me", requireApiLogin, function (req, res) {
  res.json({ user: req.session.user });
});

app.get(["/", "/chat"], requireLogin, function (req, res) {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.use(express.static(PUBLIC_DIR));

function getGeminiAnswer(messages, callback) {
  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: "You are a helpful and accurate assistant. If you are unsure, say so." }],
    },
    contents: messages.map(function (message) {
      return {
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      };
    }),
    generationConfig: { maxOutputTokens: 1000 },
  });
  let completed = false;

  function finish(error, answer) {
    if (completed) return;
    completed = true;
    callback(error, answer);
  }

  function execute(attempt) {
    const apiRequest = https.request(
      {
        hostname: "generativelanguage.googleapis.com",
        path: "/v1beta/models/" + encodeURIComponent(MODEL) + ":generateContent",
        method: "POST",
        headers: {
          "x-goog-api-key": process.env.GEMINI_API_KEY,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
        },
        timeout: 60000,
      },
      function (response) {
        let responseBody = "";
        response.setEncoding("utf8");
        response.on("data", function (chunk) {
          responseBody += chunk;
        });
        response.on("end", function () {
          let result;
          try {
            result = JSON.parse(responseBody);
          } catch (error) {
            finish(new Error("Gemini returned an unreadable response."));
            return;
          }

          if (response.statusCode < 200 || response.statusCode >= 300) {
            if (attempt < 2 && (response.statusCode === 429 || response.statusCode === 503)) {
              setTimeout(function () {
                execute(attempt + 1);
              }, attempt === 0 ? 1000 : 2500);
              return;
            }

            const error = new Error(
              response.statusCode === 401 || response.statusCode === 403
                ? "Gemini rejected the API key. Check GEMINI_API_KEY in .env."
                : response.statusCode === 429
                  ? "Gemini's usage limit was reached. Please try again later."
                  : response.statusCode === 503
                    ? "This model is temporarily experiencing high demand. Please try again shortly."
                    : result.error && result.error.message
                      ? result.error.message
                      : "Gemini could not complete the request."
            );
            error.statusCode =
              response.statusCode === 429 || response.statusCode === 503
                ? response.statusCode
                : 502;
            finish(error);
          } else {
            const parts =
              result.candidates &&
              result.candidates[0] &&
              result.candidates[0].content &&
              result.candidates[0].content.parts;
            const answer = Array.isArray(parts)
              ? parts
                  .filter(function (part) {
                    return typeof part.text === "string";
                  })
                  .map(function (part) {
                    return part.text;
                  })
                  .join("")
              : "";
            if (!answer.trim()) {
              finish(new Error("Gemini returned an empty answer. Please try again."));
            } else {
              finish(null, answer);
            }
          }
        });
      }
    );
    apiRequest.on("timeout", function () {
      apiRequest.destroy(new Error("Gemini took too long to respond."));
    });
    apiRequest.on("error", function (error) {
      finish(error);
    });
    apiRequest.end(body);
  }

  execute(0);
}

app.post("/api/chat", requireApiLogin, function (req, res) {
  const messages = req.body.messages;
  if (!Array.isArray(messages) || messages.length < 1 || messages.length > 20) {
    return res.status(400).json({ error: "Send between 1 and 20 messages." });
  }
  for (const message of messages) {
    if (
      !message ||
      (message.role !== "user" && message.role !== "assistant") ||
      typeof message.content !== "string" ||
      !message.content.trim() ||
      message.content.length > 4000
    ) {
      return res.status(400).json({ error: "A message is invalid or too long." });
    }
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ error: "Add your Gemini API key to .env, then restart the app." });
  }

  getGeminiAnswer(messages, function (error, answer) {
    if (error) {
      return res.status(error.statusCode || 502).json({ error: error.message });
    }
    res.json({ answer: answer });
  });
});

app.use(function (req, res) {
  res.status(404).json({ error: "Not found." });
});

app.listen(PORT, "127.0.0.1", function () {
  console.log("Chat app running at http://127.0.0.1:" + PORT);
});
