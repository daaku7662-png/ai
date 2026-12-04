const form = document.getElementById("chat-form");
const input = document.getElementById("message-input");
const messages = document.getElementById("messages");
const welcome = document.getElementById("welcome");
const clearButton = document.getElementById("clear-chat");
const sendButton = form.querySelector(".send-button");
const conversation = [];
let requestController = null;
let requestId = 0;

async function loadCurrentUser() {
  try {
    const response = await fetch("/api/me");
    if (response.status === 401) {
      window.location.href = "/login";
      return;
    }
    const result = await response.json();
    document.getElementById("user-name").textContent = result.user.name;
  } catch (error) {
    window.location.href = "/login";
  }
}
loadCurrentUser();

document.getElementById("logout-button").addEventListener("click", async function () {
  await fetch("/api/logout", { method: "POST" });
  window.location.href = "/login";
});

function addMessage(role, text, className) {
  const message = document.createElement("div");
  message.className = "message " + role;
  if (className) message.classList.add(className);
  message.textContent = text;
  messages.appendChild(message);
  message.scrollIntoView({ behavior: "smooth", block: "nearest" });
  return message;
}

function resizeInput() {
  input.style.height = "auto";
  input.style.height = Math.min(input.scrollHeight, 140) + "px";
}

form.addEventListener("submit", async function (event) {
  event.preventDefault();
  const message = input.value.trim();
  if (!message || requestController) return;

  welcome.hidden = true;
  addMessage("user", message);
  input.value = "";
  resizeInput();

  conversation.push({ role: "user", content: message });
  const controller = new AbortController();
  requestController = controller;
  const thisRequest = ++requestId;
  sendButton.disabled = true;
  const thinking = addMessage("assistant", "Thinking...", "typing");

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: conversation.slice(-20) }),
      signal: controller.signal,
    });
    const responseText = await response.text();
    let result;
    try {
      result = JSON.parse(responseText);
    } catch (parseError) {
      throw new Error(
        "The chat server returned an invalid response. Start it with `node server.js` and open http://localhost:3000."
      );
    }
    if (!response.ok) throw new Error(result.error || "Could not get a reply. Please try again.");
    if (typeof result.answer !== "string" || !result.answer.trim()) {
      throw new Error("The AI returned an empty reply. Please try again.");
    }

    thinking.remove();
    conversation.push({ role: "assistant", content: result.answer });
    addMessage("assistant", result.answer);
  } catch (error) {
    thinking.remove();
    if (thisRequest === requestId && error.name !== "AbortError") {
      const message =
        error instanceof TypeError
          ? "Could not connect to the chat server. Start it with `node server.js` and open http://localhost:3000."
          : error.message || "Something went wrong. Please try again.";
      addMessage("assistant", message, "error");
    }
    if (thisRequest === requestId) conversation.pop();
  } finally {
    if (thisRequest === requestId) {
      requestController = null;
      sendButton.disabled = false;
      input.focus();
    }
  }
});

input.addEventListener("input", resizeInput);
input.addEventListener("keydown", function (event) {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

clearButton.addEventListener("click", function () {
  requestId += 1;
  if (requestController) {
    requestController.abort();
    requestController = null;
  }
  conversation.length = 0;
  messages.textContent = "";
  welcome.hidden = false;
  sendButton.disabled = false;
  input.value = "";
  resizeInput();
  input.focus();
});
