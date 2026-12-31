/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: "class",
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
    "./public/index.html"
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          blue: "#1877F2",
          green: "#10B981",
          orange: "#F97316"
        }
      }
    }
  },
  plugins: []
};
