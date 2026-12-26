/* ============================================================================
   Bhasha-Setu AI — Auth Pages Controller (auth.js)
   Handles Login, Registration, Forgot Password, Role Selection & Strength Meter
   ============================================================================ */

import {
  auth, googleProvider, ready,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, signInWithPopup, signOut, updateProfile,
} from "./firebase.js";

const MESSAGES = {
  "auth/invalid-credential": "Wrong email or password.",
  "auth/email-already-in-use": "An account with that email already exists. Sign in instead.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/weak-password": "That password is too weak.",
  "auth/password-does-not-meet-requirements": "Use at least 12 characters with letters and numbers.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes and try again.",
  "auth/network-request-failed": "No internet connection. Check it and try again.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow popups and try again.",
  "auth/popup-closed-by-user": "The Google window was closed before sign-in finished.",
  "auth/cancelled-popup-request": "Another Google window is already open.",
  "auth/unauthorized-domain": "This web address is not in Firebase's Authorized domains list.",
  "auth/operation-not-allowed": "This sign-in method is not enabled in Firebase.",
  "auth/user-disabled": "This account is disabled.",
};

function init() {
  const UI = window.BhashaSetuUI;
  const Services = window.BhashaSetuServices;
  const Auth = window.BhashaSetuAuth;
  const Globe = window.BhashaSetuGlobe;
  const Anim = window.BhashaSetuAnim;

  // Already logged-in users go straight to their assigned role dashboard
  if (Auth && Auth.redirectIfAuthenticated()) return;

  if (Globe) Globe.initAmbientOcean("authAmbient");
  if (Anim) Anim.initAuthAnimations();
  UI.initPasswordToggles();
  UI.initModals();

  // Show redirect reason banner if sent from a protected route or logout
  const authRedirectNotice = document.getElementById("authRedirectNotice");
  if (Auth && authRedirectNotice) {
    const notice = Auth.getRedirectNotice();
    if (notice) UI.renderNotice(authRedirectNotice, notice);
  }

  let busy = false;

  const showError = (box, title, message) => {
    UI.renderNotice(box, { type: "error", title, message });
    UI.toast({ type: "error", title, body: message });
  };

  /* Runs one sign-in action at a time and never leaves a button stuck. */
  const run = async (button, box, title, action) => {
    if (busy) return;
    busy = true;
    if (box) box.textContent = "";
    UI.setButtonLoading(button, true);
    try {
      await action();
    } catch (error) {
      console.error(error);
      showError(box, title, MESSAGES[error.code] || "Something went wrong. Please try again.");
    } finally {
      UI.setButtonLoading(button, false);
      busy = false;
    }
  };

  const openSession = async (user, { role, fullName, rememberMe = false, box, title }) => {
    const idToken = await user.getIdToken();
    const res = await Services.auth.firebaseSession({ idToken, role, fullName, rememberMe });
    if (res?.ok && res.user && Auth) {
      const saved = Auth.saveSession({ ...res.user, rememberMe });
      Auth.redirectToRoleHome(saved.role);
      return res;
    }
    if (res?.code !== "EMAIL_NOT_VERIFIED") showError(box, title, res?.message || "Please try again.");
    return res;
  };

  /* "Check your email" message with a resend button and a 60 second wait. */
  const showVerifyPanel = (box, user, sent = true) => {
    UI.renderNotice(box, {
      type: sent ? "info" : "pending",
      title: sent ? "Check your email" : "Verify your email",
      message: `${sent ? "We sent a verification link to" : "Use the button below to send a link to"} ${user.email}. Open it, then sign in. Don't see it? Check your Spam or Promotions folder.`,
    });

    const resend = document.createElement("button");
    resend.type = "button";
    resend.className = "btn btn-ghost btn-sm btn-block";
    resend.style.marginTop = "8px";
    const note = document.createElement("p");
    note.setAttribute("role", "status");
    note.style.cssText = "margin-top:6px;font-size:12px;text-align:center;";
    box.append(resend, note);

    const wait = (seconds) => {
      resend.disabled = seconds > 0;
      resend.textContent = seconds > 0 ? `Resend email in ${seconds}s` : "Didn't receive it? Resend email";
      if (seconds > 0 && resend.isConnected) setTimeout(() => wait(seconds - 1), 1000);
    };
    wait(sent ? 60 : 0);

    resend.addEventListener("click", async () => {
      resend.disabled = true;
      note.textContent = "Sending...";
      try {
        await sendEmailVerification(user);
        note.textContent = "Sent again. Check your inbox and Spam folder.";
        wait(60);
      } catch (error) {
        console.error(error);
        note.textContent = MESSAGES[error.code] || "Could not send the email. Please try again.";
        wait(30);
      }
    });
  };

  const sendVerification = async (box, user) => {
    let sent = true;
    try {
      await sendEmailVerification(user);
    } catch (error) {
      console.error(error);
      sent = false;
    }
    showVerifyPanel(box, user, sent);
  };

  /* ---------------- LOGIN FORM ---------------- */
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    const emailInput = document.getElementById("loginEmail");
    const passwordInput = document.getElementById("loginPassword");
    const rememberInput = document.getElementById("rememberMe");
    const submitBtn = document.getElementById("loginSubmitBtn");
    const statusBox = document.getElementById("loginStatus");

    const emailField = emailInput.closest(".field");
    const passwordField = passwordInput.closest(".field");

    emailInput.addEventListener("input", () => UI.setFieldError(emailField, ""));
    passwordInput.addEventListener("input", () => UI.setFieldError(passwordField, ""));

    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (statusBox) statusBox.textContent = "";

      const email = emailInput.value.trim();
      const password = passwordInput.value;
      let valid = true;

      if (!email) {
        UI.setFieldError(emailField, "Please enter your email address.");
        valid = false;
      } else if (!UI.isValidEmail(email)) {
        UI.setFieldError(emailField, "Enter a valid email address (e.g. name@college.edu).");
        valid = false;
      } else {
        UI.setFieldError(emailField, "");
      }

      if (!password) {
        UI.setFieldError(passwordField, "Please enter your password.");
        valid = false;
      } else {
        UI.setFieldError(passwordField, "");
      }

      if (!valid) return;

      run(submitBtn, statusBox, "Could not sign in", async () => {
        await ready;
        const { user } = await signInWithEmailAndPassword(auth, email, password);
        const res = await openSession(user, {
          rememberMe: Boolean(rememberInput?.checked), box: statusBox, title: "Could not sign in",
        });
        // Stay signed in to Firebase while unverified, so Resend works.
        if (res?.code === "EMAIL_NOT_VERIFIED") await sendVerification(statusBox, user);
        else await signOut(auth);
      });
    });

    const googleBtn = document.getElementById("googleBtn");
    googleBtn?.addEventListener("click", () => {
      run(googleBtn, statusBox, "Google sign-in failed", async () => {
        const { user } = await signInWithPopup(auth, googleProvider);
        await openSession(user, {
          rememberMe: Boolean(rememberInput?.checked), box: statusBox, title: "Google sign-in failed",
        });
        await signOut(auth);
      });
    });
  }

  /* ---------------- FORGOT PASSWORD MODAL FORM ---------------- */
  const forgotForm = document.getElementById("forgotForm");
  if (forgotForm) {
    const forgotEmail = document.getElementById("forgotEmail");
    const forgotField = forgotEmail.closest(".field");
    const forgotBtn = document.getElementById("forgotSubmitBtn");
    const forgotStatus = document.getElementById("forgotStatus");

    forgotEmail.addEventListener("input", () => UI.setFieldError(forgotField, ""));

    forgotForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      forgotStatus.textContent = "";
      const email = forgotEmail.value.trim();

      if (!UI.isValidEmail(email)) {
        UI.setFieldError(forgotField, "Enter the valid email address linked to your account.");
        return;
      }
      UI.setFieldError(forgotField, "");

      run(forgotBtn, forgotStatus, "Could not request reset", async () => {
        try {
          await sendPasswordResetEmail(auth, email);
        } catch (error) {
          if (error.code !== "auth/user-not-found") throw error;
        }
        UI.renderNotice(forgotStatus, {
          type: "info",
          title: "Check your email",
          message: "If that email has an account, a reset link is on its way. Don't see it? Check your Spam folder. To resend, press Send Reset Request again.",
        });
      });
    });
  }

  /* ---------------- REGISTRATION FORM ---------------- */
  const registerForm = document.getElementById("registerForm");
  if (registerForm) {
    const nameInput = document.getElementById("regName");
    const emailInput = document.getElementById("regEmail");
    const passwordInput = document.getElementById("regPassword");
    const confirmInput = document.getElementById("regConfirm");
    const termsInput = document.getElementById("regTerms");
    const submitBtn = document.getElementById("regSubmitBtn");
    const statusBox = document.getElementById("regStatus");

    const nameField = nameInput.closest(".field");
    const emailField = emailInput.closest(".field");
    const passwordField = passwordInput.closest(".field");
    const confirmField = confirmInput.closest(".field");
    const roleError = document.getElementById("roleError");

    // Preselect role from URL query (?role=teacher|student)
    const urlRole = new URLSearchParams(window.location.search).get("role");
    const roleCards = Array.from(document.querySelectorAll(".role-option"));
    const selectRole = (value) => {
      roleCards.forEach((card) => {
        const input = card.querySelector("input");
        const active = input.value === value;
        input.checked = active;
        card.classList.toggle("is-selected", active);
      });
      if (roleError) roleError.textContent = "";
    };
    roleCards.forEach((card) => {
      card.addEventListener("click", () => selectRole(card.querySelector("input").value));
    });
    if (urlRole === "teacher" || urlRole === "student") selectRole(urlRole);

    // Password strength meter
    const bars = Array.from(document.querySelectorAll(".strength-bar"));
    const strengthLabel = document.getElementById("strengthLabel");
    const scorePassword = (pwd) => {
      let score = 0;
      if (pwd.length >= 12) score++;
      if (/[A-Z]/.test(pwd) && /[a-z]/.test(pwd)) score++;
      if (/\d/.test(pwd)) score++;
      if (/[^A-Za-z0-9]/.test(pwd)) score++;
      return score;
    };

    passwordInput.addEventListener("input", () => {
      UI.setFieldError(passwordField, "");
      const pwd = passwordInput.value;
      const score = pwd ? scorePassword(pwd) : 0;
      const clsMap = ["", "is-weak", "is-fair", "is-good", "is-strong"];
      const labels = ["Use 12+ chars with letters and numbers", "Weak password", "Fair password", "Good password", "Strong password"];
      bars.forEach((bar, idx) => {
        bar.className = "strength-bar";
        if (idx < score) bar.classList.add(clsMap[score]);
      });
      if (strengthLabel) strengthLabel.textContent = labels[score];
    });

    nameInput.addEventListener("input", () => UI.setFieldError(nameField, ""));
    emailInput.addEventListener("input", () => UI.setFieldError(emailField, ""));
    confirmInput.addEventListener("input", () => UI.setFieldError(confirmField, ""));

    registerForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (statusBox) statusBox.textContent = "";

      const fullName = nameInput.value.trim();
      const email = emailInput.value.trim();
      const password = passwordInput.value;
      const confirm = confirmInput.value;
      const selectedRole = registerForm.querySelector('input[name="role"]:checked')?.value || "";

      let valid = true;

      if (fullName.length < 2) {
        UI.setFieldError(nameField, "Please enter your full name (at least 2 characters).");
        valid = false;
      } else {
        UI.setFieldError(nameField, "");
      }

      if (!UI.isValidEmail(email)) {
        UI.setFieldError(emailField, "Enter a valid email address.");
        valid = false;
      } else {
        UI.setFieldError(emailField, "");
      }

      if (password.length < 12 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
        UI.setFieldError(passwordField, "Use at least 12 characters with letters and numbers.");
        valid = false;
      } else {
        UI.setFieldError(passwordField, "");
      }

      if (confirm !== password || !confirm) {
        UI.setFieldError(confirmField, "Passwords do not match.");
        valid = false;
      } else {
        UI.setFieldError(confirmField, "");
      }

      if (!selectedRole) {
        if (roleError) roleError.textContent = "Please choose Teacher or Student role.";
        valid = false;
      } else if (roleError) {
        roleError.textContent = "";
      }

      if (termsInput && !termsInput.checked) {
        UI.toast({
          type: "error",
          title: "Accept terms to continue",
          body: "Please confirm the prototype usage notice before registering.",
        });
        valid = false;
      }

      if (!valid) return;

      run(submitBtn, statusBox, "Could not create account", async () => {
        await ready;
        const { user } = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(user, { displayName: fullName });
        const res = await openSession(user, {
          role: selectedRole, fullName, box: statusBox, title: "Could not create account",
        });
        if (res?.code === "EMAIL_NOT_VERIFIED") {
          registerForm.reset();
          await sendVerification(statusBox, user);
        } else {
          await signOut(auth);
        }
      });
    });

    const googleBtn = document.getElementById("googleBtn");
    googleBtn?.addEventListener("click", () => {
      const role = registerForm.querySelector('input[name="role"]:checked')?.value;
      if (!role) {
        if (roleError) roleError.textContent = "Please choose Teacher or Student role first.";
        return;
      }
      if (termsInput && !termsInput.checked) {
        UI.toast({ type: "error", title: "Accept terms to continue", body: "Tick the box before registering." });
        return;
      }
      run(googleBtn, statusBox, "Google sign-up failed", async () => {
        const { user } = await signInWithPopup(auth, googleProvider);
        await openSession(user, { role, box: statusBox, title: "Google sign-up failed" });
        await signOut(auth);
      });
    });
  }
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
else init();
