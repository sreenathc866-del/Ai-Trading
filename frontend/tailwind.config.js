/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: {
          dark: '#0B0E14',
          card: '#151922',
          border: '#232936',
          accent: '#3B82F6',
          bullish: '#10B981',
          bearish: '#EF4444',
          muted: '#8E9BAE'
        }
      }
    },
  },
  plugins: [],
}
