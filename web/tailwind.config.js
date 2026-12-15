/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eff8ff',
          100: '#dbeefe',
          200: '#bfe2fe',
          300: '#93d1fd',
          400: '#60b8fa',
          500: '#3b9df6',
          600: '#1f7fe0',
          700: '#1a68b8',
          800: '#1b5794',
          900: '#1c4a7a',
        },
        navy: {
          50: '#f1f5f9',
          600: '#2b4a68',
          700: '#1b3550',
          800: '#0f2740',
          900: '#081c31',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(15, 39, 64, 0.04), 0 8px 24px -12px rgba(15, 39, 64, 0.12)',
        pop: '0 20px 45px -20px rgba(8, 28, 49, 0.35)',
      },
    },
  },
  plugins: [],
};
