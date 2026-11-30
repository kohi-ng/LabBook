// Dan config cua project Firebase MOI cua LabBook. KHONG dung config cua du an khac.
export const firebaseConfig = {
  apiKey: "AIzaSyB8eS8QCChic01Ipopdy1y8X6sgSgvCHDU",
  authDomain: "labbook-b2241.firebaseapp.com",
  projectId: "labbook-b2241",
  messagingSenderId: "837058261734",
  appId: "1:837058261734:web:c0ceec4219de9cd6e08127"
};

export const isConfigured = Object.values(firebaseConfig).every(
  value => typeof value === "string" && !value.startsWith("YOUR_")
);
