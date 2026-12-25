/* ============================================================================
   Bhasha-Setu AI — Auth Pages Controller (auth.js)
   Handles Login, Registration, Forgot Password, Role Selection & Strength Meter
   ============================================================================ */

document.addEventListener("DOMContentLoaded", () => {
  const UI = window.BhashaSetuUI;
  const Services = window.BhashaSetuServices;
  const Auth = window.BhashaSetuAuth;
  const Globe = window.BhashaSetuGlobe;
  const Anim = window.BhashaSetuAnim;
  const pageUrl = new URL(window.location.href);
  const hasResetToken = pageUrl.searchParams.has("token");
  const resetToken = pageUrl.searchParams.get("token");

  // Already logged-in users go straight to their assigned role dashboard
  if (!hasResetToken && Auth && Auth.redirectIfAuthenticated()) return;

  if (Globe) Globe.initAmbientOcean("authAmbient");
  if (Anim) Anim.initAuthAnimations();
  UI.initPasswordToggles();
  UI.initModals();

  const loginContent = document.getElementById("loginContent");
  const resetPasswordContent = document.getElementById("resetPasswordContent");
  if (hasResetToken && loginContent && resetPasswordContent) {
    loginContent.classList.add("hidden");
    resetPasswordContent.classList.remove("hidden");
    document.querySelector(".auth-card")?.setAttribute("aria-labelledby", "resetPasswordHeading");
    pageUrl.searchParams.delete("token");
    window.history.replaceState(window.history.state, "", `${pageUrl.pathname}${pageUrl.search}${pageUrl.hash}`);
  }

  const resetPasswordForm = document.getElementById("resetPasswordForm");
  if (hasResetToken && resetPasswordForm) {
    const passwordInput = document.getElementById("resetPassword");
    const confirmInput = document.getElementById("confirmResetPassword");
    const passwordField = passwordInput.closest(".field");
    const confirmField = confirmInput.closest(".field");
    const submitBtn = document.getElementById("resetPasswordSubmitBtn");
    const statusBox = document.getElementById("resetPasswordStatus");

    if (!resetToken) {
      resetPasswordForm.classList.add("hidden");
      UI.renderNotice(statusBox, {
        type: "error",
        title: "Invalid reset link",
        message: "This password reset link is missing its token. Request a new link and try again.",
      });
    } else {
      passwordInput.addEventListener("input", () => UI.setFieldError(passwordField, ""));
      confirmInput.addEventListener("input", () => UI.setFieldError(confirmField, ""));

      resetPasswordForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        statusBox.textContent = "";

        const password = passwordInput.value;
        const confirmPassword = confirmInput.value;
        const characters = Array.from(password);
        const hasLetter = characters.some((character) => /\p{L}/u.test(character));
        const hasNumber = characters.some((character) => /\p{N}/u.test(character));
        let valid = true;

        if (characters.length < 12 || characters.length > 128 || !hasLetter || !hasNumber) {
          UI.setFieldError(passwordField, "Use 12-128 characters, including at least one letter and one number.");
          valid = false;
        } else {
          UI.setFieldError(passwordField, "");
        }

        if (confirmPassword !== password) {
          UI.setFieldError(confirmField, "Passwords do not match.");
          valid = false;
        } else {
          UI.setFieldError(confirmField, "");
        }

        if (!valid) return;

        UI.setButtonLoading(submitBtn, true);
        try {
          const res = await Services.auth.resetPassword({ token: resetToken, password });
          if (res?.ok) {
            resetPasswordForm.classList.add("hidden");
            UI.renderNotice(statusBox, {
              type: "info",
              title: "Password updated",
              message: "Your password has been changed. You can now sign in with your new password.",
            });
          } else {
            UI.renderNotice(statusBox, {
              type: "error",
              title: "Could not reset password",
              message: res?.message || "The reset link may have expired. Request a new link and try again.",
            });
          }
        } catch (error) {
          UI.renderNotice(statusBox, {
            type: "error",
            title: "Could not reset password",
            message: error instanceof Error ? error.message : "Please try again.",
          });
        } finally {
          UI.setButtonLoading(submitBtn, false);
        }
      });
    }
  }

  // Show redirect reason banner if sent from a protected route or logout
  const authRedirectNotice = document.getElementById("authRedirectNotice");
  if (Auth && authRedirectNotice) {
    const notice = Auth.getRedirectNotice();
    if (notice) UI.renderNotice(authRedirectNotice, notice);
  }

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
      } else if (password.length < 6) {
        UI.setFieldError(passwordField, "Password must be at least 6 characters.");
        valid = false;
      } else {
        UI.setFieldError(passwordField, "");
      }

      if (!valid) return;

      UI.setButtonLoading(submitBtn, true);
      const res = await Services.auth.login({
        email,
        password,
        rememberMe: rememberInput ? rememberInput.checked : false,
      });
      UI.setButtonLoading(submitBtn, false);

      // Redirect ONLY after a real backend-verified login response
      if (res && res.ok && res.user && Auth) {
        try {
          const saved = Auth.saveSession({
            ...res.user,
            rememberMe: rememberInput ? rememberInput.checked : false,
          });
          Auth.redirectToRoleHome(saved.role);
          return;
        } catch (err) {
          UI.renderNotice(statusBox, {
            type: "error",
            title: "Invalid login response",
            message: err.message,
          });
          return;
        }
      }

      const message = res?.message || "Please check your details and try again.";
      UI.renderNotice(statusBox, {
        type: "error",
        title: "Could not sign in",
        message,
      });
      UI.toast({
        type: "error",
        title: "Sign-in failed",
        body: message,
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

      UI.setButtonLoading(forgotBtn, true);
      const res = await Services.auth.requestPasswordReset({ email });
      UI.setButtonLoading(forgotBtn, false);

      if (res?.ok) {
        UI.renderNotice(forgotStatus, {
          type: res.emailDelivery ? "info" : "pending",
          title: "Password reset requested",
          message: res.emailDelivery
            ? "If the account exists, a password reset link has been sent."
            : "If the account exists, reset instructions will be available when email delivery is configured.",
        });
      } else {
        UI.renderNotice(forgotStatus, {
          type: "error",
          title: "Could not request reset",
          message: res?.message || "Please try again.",
        });
      }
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
      if (pwd.length >= 8) score++;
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
      const labels = ["Use 8+ chars with letters, numbers & symbols", "Weak password", "Fair password", "Good password", "Strong password"];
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

      if (password.length < 8) {
        UI.setFieldError(passwordField, "Password must be at least 8 characters long.");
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

      UI.setButtonLoading(submitBtn, true);
      const res = await Services.auth.register({
        fullName,
        email,
        password,
        role: selectedRole,
      });
      UI.setButtonLoading(submitBtn, false);

      // Save selected role & redirect ONLY after a real backend registration response
      if (res && res.ok && res.user && Auth) {
        try {
          const saved = Auth.saveSession({
            ...res.user,
            rememberMe: false,
          });
          Auth.redirectToRoleHome(saved.role);
          return;
        } catch (err) {
          UI.renderNotice(statusBox, {
            type: "error",
            title: "Invalid registration response",
            message: err.message,
          });
          return;
        }
      }

      const message = res?.message || "Please check your details and try again.";
      UI.renderNotice(statusBox, {
        type: "error",
        title: "Could not create account",
        message,
      });
      UI.toast({
        type: "error",
        title: "Registration failed",
        body: message,
      });
    });
  }
});
