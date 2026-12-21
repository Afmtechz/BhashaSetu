export const storageKeys = Object.freeze({
  accounts: "bhashasetu-local-accounts",
  classrooms: "bhashasetu-local-classrooms",
  authSessions: "bhashasetu-local-auth-sessions",
  tabId: "bhashasetu-tab-id",
  preferences: "bhashasetu-local-preferences",
});

export function createLocalStorageRepository({
  storage = null,
  sessionStorage = null,
  eventTarget = globalThis.window,
} = {}) {
  function getStorage() {
    try {
      return storage || globalThis.localStorage;
    } catch (error) {
      throw new Error(`Browser storage is unavailable. Check this site's storage permissions and try again. (${error.message})`);
    }
  }

  function read(key, fallback) {
    let stored;
    try {
      stored = getStorage().getItem(key);
    } catch (error) {
      throw new Error(`Browser storage is unavailable. Check this site's storage permissions and try again. (${error.message})`);
    }
    if (stored === null) return fallback;
    try {
      return JSON.parse(stored);
    } catch (error) {
      throw new Error(`Saved BhashaSetu data is unreadable (${key}). Clear this site's saved data or restore a valid backup. (${error.message})`);
    }
  }

  function write(key, value) {
    try {
      getStorage().setItem(key, JSON.stringify(value));
    } catch (error) {
      throw new Error(`Your browser could not save this change. Check available site storage and try again. (${error.message})`);
    }
    eventTarget?.dispatchEvent(new CustomEvent("bhashasetu:change", { detail: { key } }));
  }

  return Object.freeze({
    readAccounts: () => read(storageKeys.accounts, []),
    writeAccounts: (accounts) => write(storageKeys.accounts, accounts),
    readClassrooms: () => read(storageKeys.classrooms, []),
    writeClassrooms: (classrooms) => write(storageKeys.classrooms, classrooms),
    readAuthSessions: () => read(storageKeys.authSessions, {}),
    writeAuthSessions: (sessions) => write(storageKeys.authSessions, sessions),
    readPreferences: () => read(storageKeys.preferences, {}),
    writePreferences: (preferences) => write(storageKeys.preferences, preferences),
    getTabId() {
      try {
        const currentSessionStorage = sessionStorage || globalThis.sessionStorage;
        let id = currentSessionStorage.getItem(storageKeys.tabId);
        if (!id) {
          id = globalThis.crypto.randomUUID();
          currentSessionStorage.setItem(storageKeys.tabId, id);
        }
        return id;
      } catch (error) {
        throw new Error(`This browser could not create a local sign-in session. Check session storage permissions and try again. (${error.message})`);
      }
    },
  });
}

export const localStorageRepository = createLocalStorageRepository();
