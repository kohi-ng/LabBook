// Dán config của project Firebase MỚI của LabBook. KHÔNG dùng config của dự án khác.
export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

export const isConfigured = Object.values(firebaseConfig).every(
  value => typeof value === "string" && !value.startsWith("YOUR_")
);
