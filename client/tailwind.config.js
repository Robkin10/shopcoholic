/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      boxShadow: {
        soft: '0 12px 32px rgba(88, 105, 148, 0.08)',
        lift: '0 20px 45px rgba(45, 57, 80, 0.16)'
      },
      colors: {
        ink: '#2d3950',
        canvas: '#f4f6ef',
        brand: '#586994',
        lavender: '#7d869c',
        steel: '#a2abab',
        ash: '#b4c4ae',
        cream: '#e5e8b6',
        slate: {
          50: '#f4f6ef',
          100: '#e9eee7',
          200: '#d7e0d4',
          300: '#b4c4ae',
          400: '#62718b',
          500: '#586778',
          600: '#49576a',
          700: '#3b4960',
          900: '#2d3950',
          950: '#202a3b'
        },
        blue: {
          50: '#f0f2df',
          100: '#dce4d7',
          200: '#c8d1d0',
          700: '#40527d'
        },
        emerald: {
          50: '#eff4ed',
          100: '#dce8d7',
          200: '#b4c4ae',
          700: '#405e4f'
        }
      }
    }
  },
  plugins: []
};
