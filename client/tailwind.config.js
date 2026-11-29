/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        earth: {
          50: '#fdf8f3',
          100: '#faeee1',
          600: '#c2591a',
          700: '#9e4412',
          900: '#4a210a',
        },
      },
    },
  },
  plugins: [],
};
