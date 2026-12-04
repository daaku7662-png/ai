const loginForm = document.getElementById("login-form");
const signupForm = document.getElementById("signup-form");
const message = document.getElementById("auth-message");

async function submitAuth(url, body) {
  message.textContent = "";
  message.className = "auth-message";
  const button = document.querySelector(".auth-submit");
  button.disabled = true;

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) {
      message.textContent = result.error || "Something went wrong.";
      message.classList.add("error");
      return;
    }
    message.textContent = result.message || "Success!";
    message.classList.add("success");
    if (result.redirect) {
      window.location.href = result.redirect;
    }
  } catch (error) {
    message.textContent = "Could not connect to the server.";
    message.classList.add("error");
  } finally {
    button.disabled = false;
  }
}

if (loginForm) {
  loginForm.addEventListener("submit", function (event) {
    event.preventDefault();
    submitAuth("/api/login", {
      email: loginForm.elements.email.value,
      password: loginForm.elements.password.value,
    });
  });
}

if (signupForm) {
  signupForm.addEventListener("submit", function (event) {
    event.preventDefault();
    submitAuth("/api/signup", {
      name: signupForm.elements.name.value,
      email: signupForm.elements.email.value,
      password: signupForm.elements.password.value,
      confirmPassword: signupForm.elements.confirmPassword.value,
    });
  });
}
