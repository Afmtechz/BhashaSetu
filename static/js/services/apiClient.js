export class ApiError extends Error {
  constructor(message, { status = 0, code = "NETWORK_ERROR", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function createApiClient({ baseUrl, fetchImpl = globalThis.fetch } = {}) {
  if (!baseUrl || typeof baseUrl !== "string") {
    throw new TypeError("An API base URL must be supplied when an HTTP adapter is configured.");
  }
  if (typeof fetchImpl !== "function") {
    throw new TypeError("This browser does not provide the Fetch API.");
  }

  return Object.freeze({
    async request(path, { method = "GET", headers = {}, body, signal } = {}) {
      let response;
      try {
        response = await fetchImpl(new URL(path, baseUrl), {
          method,
          headers: {
            Accept: "application/json",
            ...(body === undefined ? {} : { "Content-Type": "application/json" }),
            ...headers,
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal,
        });
      } catch (error) {
        if (error.name === "AbortError") throw error;
        throw new ApiError("The service could not be reached. Check your connection and try again.", {
          code: "NETWORK_ERROR",
          details: error,
        });
      }

      const contentType = response.headers.get("content-type") || "";
      let payload = null;
      if (contentType.includes("application/json")) {
        try {
          payload = await response.json();
        } catch (error) {
          throw new ApiError("The service returned an unreadable response.", {
            status: response.status,
            code: "INVALID_RESPONSE",
            details: error,
          });
        }
      } else if (response.status !== 204) {
        payload = await response.text();
      }

      if (!response.ok) {
        throw new ApiError(payload?.message || `The service returned an error (${response.status}).`, {
          status: response.status,
          code: payload?.code || "HTTP_ERROR",
          details: payload,
        });
      }
      return payload;
    },
  });
}
