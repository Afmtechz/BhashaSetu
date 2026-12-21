export const transcriptLanguages = Object.freeze([
  Object.freeze({ code: "en", name: "English", speechRecognition: "en-IN" }),
  Object.freeze({ code: "hi", name: "Hindi", speechRecognition: "hi-IN" }),
  Object.freeze({ code: "te", name: "Telugu", speechRecognition: "te-IN" }),
]);

export function languageName(code) {
  return transcriptLanguages.find((language) => language.code === code)?.name || "Unspecified";
}
