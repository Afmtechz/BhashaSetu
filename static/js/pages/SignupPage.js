import { brand } from "../components/Brand.js";

export function signupPage() {
  const mode = "signup";
  const signup = true;
  return `<main class="auth-shell"><a class="auth-brand" href="#/">${brand()}</a>
    <section class="auth-panel">
      <p class="eyebrow">${signup ? "A seat in the classroom" : "Welcome back"}</p>
      <h1>${signup ? "Create your local account." : "Sign in to your workspace."}</h1>
      <p class="auth-intro">${signup ? "Your account stays in this browser. Choose your classroom role." : "Use the account you created in this browser."}</p>
      <div class="local-notice"><span aria-hidden="true">i</span><p>Accounts are stored only in this browser and are not secure production authentication. Use a unique password you do not use elsewhere.</p></div>
      <form data-form="${mode}" novalidate>
        ${signup ? `<label class="field-label" for="name">Your name</label><input id="name" name="name" type="text" autocomplete="name" maxlength="60" placeholder="How should we address you?" required>` : ""}
        <label class="field-label" for="email">Email address</label><input id="email" name="email" type="email" autocomplete="email" placeholder="you@school.edu" required>
        <label class="field-label" for="password">Password</label><input id="password" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" minlength="8" maxlength="128" placeholder="At least 8 characters" required>
        ${signup ? `<fieldset class="role-picker"><legend>I’m joining as a</legend>
          <label class="role-option"><input type="radio" name="role" value="teacher" checked required><span><strong>Teacher</strong><small>Create classrooms</small></span></label>
          <label class="role-option"><input type="radio" name="role" value="student"><span><strong>Student</strong><small>Join a classroom</small></span></label>
        </fieldset>` : ""}
        <p class="form-error" data-error aria-live="polite"></p>
        <button class="button button-primary button-wide" type="submit">${signup ? "Create account" : "Sign in"} <span aria-hidden="true">→</span></button>
      </form>
      <p class="auth-switch">${signup ? "Already have a local account?" : "Need an account?"} <a href="#/${signup ? "login" : "signup"}">${signup ? "Sign in" : "Create one"}</a></p>
      <a class="back-home" href="#/">← Back to BhashaSetu</a>
    </section><p class="auth-foot mono">LOCAL ACCOUNT · THIS BROWSER ONLY</p></main>`;
}
