import { header } from "../components/Brand.js";

export function appLayout(user, content) {
  return `${header({ app: true, user })}<main class="page-width app-content">${content}</main>
    <footer class="app-footer page-width"><span>Browser-local workspace</span><span>No backend, database, or translation service is connected.</span></footer>`;
}
